// SEC-06: structured security logging.
//
// Every security event is written as one JSON object per line to logs/security.log
// (and to the console, so it also shows in `docker compose logs`).
// JSON encoding means line breaks in user input are written as \n inside a string,
// so input cannot create fake log lines (log injection, CWE-117).

const fs = require('fs');
const path = require('path');
const pino = require('pino');

const LOG_DIR = process.env.LOG_DIR || path.join(__dirname, '..', '..', 'logs');
const LOG_FILE = path.join(LOG_DIR, 'security.log');

fs.mkdirSync(LOG_DIR, { recursive: true });

const logger = pino(
  {
    base: { app: 'student-portal' },
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: {
      level: (label) => ({ level: label }),
    },
    serializers: {
      err: pino.stdSerializers.err,
    },
    // Defence in depth: even if a secret is passed in by mistake, it is not written.
    redact: {
      paths: [
        'password',
        'currentPassword',
        'newPassword',
        'cookie',
        'sessionId',
        'headers.cookie',
        'headers.authorization',
        '*.password',
        '*.currentPassword',
        '*.newPassword',
      ],
      censor: '[REDACTED]',
    },
  },
  pino.multistream([
    { stream: pino.destination({ dest: LOG_FILE, sync: true }) },
    { stream: process.stdout },
  ])
);

// Shortens user-supplied text before it is logged
function clip(value, max = 100) {
  if (value === undefined || value === null) return undefined;
  const text = String(value);
  return text.length > max ? text.slice(0, max) + '...[truncated]' : text;
}

// SEC-05.6 (v2 fix): the logged path is the route pattern, never the raw URL.
// v1 logged req.originalUrl, so a rejected search text (/modules?q=...) or a bad ID
// (/modules/abc) was written to the log, which SEC-05.6 forbids. Now:
//   - a request that reached a route is logged as its pattern, e.g. /modules/:id
//   - anything else (before routing, or a guard before the route) is logged as the
//     path without its query string
// req.routeMount is set in app.js when a router is entered, because Express resets
// req.baseUrl before an error reaches the central error handler.
function routePath(req) {
  if (req.route && typeof req.route.path === 'string') {
    const mount = typeof req.routeMount === 'string' ? req.routeMount : req.baseUrl || '';
    if (req.route.path === '/' && mount) return mount; // "/modules", not "/modules/"
    return mount + req.route.path || '/';
  }
  return clip((req.baseUrl || '') + (req.path || ''), 200);
}

// Standard fields describing who made the request and where it went
function requestContext(req) {
  const user = req.session && req.session.user;
  return {
    requestId: req.id,
    userId: user ? user.id : null,
    role: user ? user.role : null,
    ip: req.ip,
    method: req.method,
    path: routePath(req),
  };
}

// SEC-06.5 (v2): failed-login emails are kept so brute-force attempts can be traced, but
// masked so the log holds less personal data: "sarah.byrne@portal.test" -> "s***@portal.test"
function maskEmail(value) {
  const text = clip(value);
  if (!text) return text;
  const at = text.lastIndexOf('@');
  if (at < 1) return '***';
  return text[0] + '***' + text.slice(at);
}

// Writes one security event.
//   event:   dotted name, e.g. 'auth.login.failure'
//   outcome: 'success' | 'failure' | 'denied' | 'rejected' | 'error'
//   details: extra fields (never passwords, session IDs or whole records)
function securityEvent(req, event, outcome, details = {}, level = 'info') {
  const entry = { event, outcome, ...(req ? requestContext(req) : {}), ...details };
  if (entry.attemptedEmail !== undefined) entry.attemptedEmail = maskEmail(entry.attemptedEmail);
  logger[level](entry);
}

module.exports = { logger, securityEvent, clip, maskEmail, routePath, LOG_FILE };
