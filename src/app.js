// SEC-06.2: run in production mode unless explicitly told otherwise.
// This must be set before Express is loaded, because Express reads it when the app is created.
process.env.NODE_ENV = process.env.NODE_ENV || 'production';

const crypto = require('crypto');
const express = require('express');
const path = require('path');
const mongoose = require('mongoose');
const session = require('express-session');
const { MongoStore } = require('connect-mongo');
const helmet = require('helmet');

const seedDatabase = require('./seed');
const User = require('./models/User');
const { logger, securityEvent } = require('./security/logger');

const PORT = process.env.PORT || 3000;
const MONGO_URL = process.env.MONGO_URL || 'mongodb://localhost:27017/student_portal';
const SESSION_SECRET = process.env.SESSION_SECRET;

if (!SESSION_SECRET) {
  throw new Error('SESSION_SECRET environment variable is required');
}

// SEC-05.2: second layer against NoSQL injection. Mongoose wraps any query filter value that
// looks like an operator object (e.g. { $ne: null }) in $eq, so it is matched as a plain value.
// The app's own operator queries are marked with mongoose.trusted() so they still work.
mongoose.set('sanitizeFilter', true);

const app = express();

// View engine
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// SEC-06.4: every request gets an ID, used in logs and as the reference shown on error pages
app.use((req, res, next) => {
  req.id = crypto.randomUUID();
  res.locals.requestId = req.id;
  next();
});

// SEC-05.4 and SEC-06.2: security headers.
// - Content-Security-Policy only allows scripts from this site (no inline scripts or handlers)
// - X-Powered-By is removed so the framework is not advertised
// - X-Content-Type-Options: nosniff stops browsers guessing a file's type
// upgrade-insecure-requests is turned off because the portal runs on plain http://localhost.
// SEC-05.4 (v2 fix): styles and fonts may only come from the portal itself. v1 kept helmet's
// defaults, which allow styles and fonts from any https: site plus inline styles (ZAP: "CSP:
// Wildcard Directive" and "style-src unsafe-inline"). The pages use one stylesheet
// (/style.css), no inline styles and no outside fonts, so nothing else is needed.
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        upgradeInsecureRequests: null,
        styleSrc: ["'self'"],
        fontSrc: ["'self'"],
      },
    },
  })
);

// SEC-05.1 / 05.2: body parsing with size limits. extended: false means form fields are always
// plain strings (or lists of strings) - "email[$ne]=x" cannot be turned into an object.
app.use(express.urlencoded({ extended: false, limit: '20kb', parameterLimit: 100 }));
app.use(express.json({ limit: '20kb' }));
app.use(express.static(path.join(__dirname, 'public')));

// SEC-02: Secure session configuration
app.use(
  session({
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    store: MongoStore.create({ mongoUrl: MONGO_URL }),
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.SESSION_COOKIE_SECURE === 'true',
      maxAge: 15 * 60 * 1000
    }
  })
);

const INACTIVITY_TIMEOUT_MS = 15 * 60 * 1000;

// SEC-02: Enforce inactivity timeout on the server
app.use((req, res, next) => {
  if (!req.session.user) {
    return next();
  }

  const now = Date.now();
  const lastActivity = req.session.lastActivityAt;

  if (
    typeof lastActivity === 'number' &&
    now - lastActivity >= INACTIVITY_TIMEOUT_MS
  ) {
    // SEC-06.4: log the expiry before the session (and the user's details) is destroyed
    securityEvent(req, 'auth.session_expired', 'failure', { idleMs: now - lastActivity });

    return req.session.destroy((err) => {
      if (err) return next(err);

      res.clearCookie('connect.sid', {
        path: '/',
        sameSite: 'lax',
        secure: process.env.SESSION_COOKIE_SECURE === 'true'
      });

      return res.redirect('/login');
    });
  }

  req.session.lastActivityAt = now;
  next();
});

// Values available in every view
function setViewLocals(req, res) {
  res.locals.currentUser = (req.session && req.session.user) || null;
  res.locals.logoutCsrfToken = (req.session && req.session.logoutCsrfToken) || '';
  res.locals.flash = null;
  res.locals.details = null;

  res.locals.formatDate = (date) => {
    if (!date) return '';
    return new Date(date).toLocaleString('en-IE', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  // Formats a date for <input type="datetime-local">
  res.locals.toInputDate = (date) => {
    if (!date) return '';
    const d = new Date(date);
    const pad = (n) => String(n).padStart(2, '0');
    return (
      d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      'T' + pad(d.getHours()) + ':' + pad(d.getMinutes())
    );
  };
}

app.use((req, res, next) => {
  setViewLocals(req, res);
  res.locals.flash = req.session.flash || null;
  delete req.session.flash;
  next();
});

// Routes
// SEC-05.6 (v2): each router is mounted through mount(), which records where the router
// lives (req.routeMount) so the logger can write the route pattern (/modules/:id) instead
// of the URL the user typed. Express resets req.baseUrl before errors reach the error handler.
function mount(prefix, router) {
  app.use(
    prefix,
    (req, res, next) => {
      req.routeMount = req.baseUrl;
      next();
    },
    router
  );
}

mount('/', require('./routes/auth'));
mount('/', require('./routes/dashboard'));
mount('/profile', require('./routes/profile'));
mount('/modules', require('./routes/modules'));
mount('/announcements', require('./routes/announcements'));
mount('/assignments', require('./routes/assignments'));
mount('/submissions', require('./routes/submissions'));
mount('/grades', require('./routes/grades'));
mount('/admin', require('./routes/admin'));

// 404 page
app.use((req, res) => {
  res.status(404).render('error', {
    title: 'Page not found',
    message: 'The page you are looking for does not exist.',
  });
});

// SEC-06.1: central error handler. Every error that a route does not handle ends up here.
// The user only ever sees a generic message and a reference; the details go to the log.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const reference = (req.id || crypto.randomUUID()).slice(0, 8);

  // Errors raised before the view locals were set (e.g. a malformed request body)
  if (res.locals.currentUser === undefined) setViewLocals(req, res);

  let status;
  let title;
  let message;

  if (err.type === 'entity.parse.failed' || err.type === 'entity.too.large' || err.type === 'parameters.too.many') {
    // Malformed or oversized request body (SEC-05 / SEC-06.2)
    status = err.type === 'entity.too.large' ? 413 : 400;
    title = 'Invalid request';
    message = 'The request could not be read, so nothing was saved.';
    securityEvent(req, 'input.validation_failed', 'rejected', { reason: err.type, reference }, 'warn');
  } else if (err.code === 11000) {
    // SEC-06.3 (v2): two requests saving the same unique value at the same moment (e.g. two
    // "create user" posts with one email) both pass the route's "already exists" check, and
    // the database's unique index stops the second. Found by ZAP (D-04). It already failed
    // closed, but showed a 500; now it is a clear 409. Only field names are logged, because
    // the duplicate value itself (e.g. an email) is personal data.
    status = 409;
    title = 'Already exists';
    message = 'A record with these details already exists, so nothing was saved.';
    securityEvent(req, 'data.duplicate_rejected', 'rejected', {
      fields: Object.keys(err.keyPattern || {}),
      reference,
    }, 'warn');
  } else {
    status = 500;
    title = 'Something went wrong';
    message = `Sorry, something went wrong and the request could not be completed. If it keeps happening, quote reference ${reference}.`;
    securityEvent(req, 'error.unhandled', 'error', { reference, err }, 'error');
  }

  if (res.headersSent) {
    // The response is already partly sent; just close the connection
    return req.socket.destroy();
  }

  res.status(status);
  res.render('error', { title, message, reference }, (renderErr, html) => {
    if (renderErr) {
      securityEvent(req, 'error.render_failed', 'error', { reference, err: renderErr }, 'error');
      return res.type('text').send(`${title}. Reference: ${reference}`);
    }
    res.send(html);
  });
});

// Errors outside a request (e.g. a lost database connection) are logged, not printed raw
process.on('unhandledRejection', (reason) => {
  logger.error({ event: 'error.unhandled_rejection', outcome: 'error', err: reason });
});

async function start() {
  await mongoose.connect(MONGO_URL);
  logger.info({ event: 'app.started', outcome: 'success', env: process.env.NODE_ENV });

  // First run: fill the database with demo data
  const userCount = await User.countDocuments();
  if (userCount === 0) {
    console.log('Database is empty - adding demo data');
    await seedDatabase();
  }

  app.listen(PORT, () => {
    console.log(`Student Portal running at http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  logger.fatal({ event: 'app.start_failed', outcome: 'error', err });
  process.exit(1);
});
