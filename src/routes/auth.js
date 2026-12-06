const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const argon2 = require('argon2');
const User = require('../models/User');
const { validate } = require('../security/validate');
const schemas = require('../security/schemas');
const { securityEvent, clip } = require('../security/logger');

const router = express.Router();

// Login page
router.get('/login', (req, res) => {
  if (req.session.user) {
    return res.redirect('/');
  }
  res.render('login', { title: 'Log in' });
});

// Handle login

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;

// SEC-01: Secure authentication
// SEC-05: email and password must both be plain strings (no objects such as {"$ne": null})
router.post('/login', validate({ body: schemas.login }), async (req, res, next) => {
  const loginFailed = () => {
    req.session.flash = {
      type: 'error',
      text: 'Invalid email or password.'
    };
    return res.redirect('/login');
  };

  try {
    const { email, password } = req.body;

    // Reject invalid input types
    if (
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      email.length > 254 ||
      password.length > 1024
    ) {
      return loginFailed();
    }

    const user = await User.findOne({
      email: email.trim().toLowerCase()
    });

    if (!user) {
      // SEC-06.4
      securityEvent(req, 'auth.login.failure', 'failure', { reason: 'unknown_email', attemptedEmail: clip(email) }, 'warn');
      return loginFailed();
    }

    // Reject login attempts while the account is locked
    if (user.lockUntil && user.lockUntil > new Date()) {
      // SEC-06.4
      securityEvent(req, 'auth.login.failure', 'failure', { reason: 'account_locked', targetUserId: user._id.toString() }, 'warn');
      return loginFailed();
    }

    // Reset the counter after a previous lock expires
    if (user.lockUntil) {
      user.failedLoginAttempts = 0;
      user.lockUntil = null;
    }

    let passwordMatches = false;
    let upgradeHash = false;

    if (user.password.startsWith('$argon2id$')) {
      // Verify an Argon2id password
      passwordMatches = await argon2.verify(
        user.password,
        password
      );
    } else if (/^\$2[aby]\$/.test(user.password)) {
      // Support existing bcrypt demo accounts
      passwordMatches = await bcrypt.compare(
        password,
        user.password
      );
      upgradeHash = passwordMatches;
    }

    if (!passwordMatches) {
      user.failedLoginAttempts =
        (user.failedLoginAttempts || 0) + 1;

      if (user.failedLoginAttempts >= MAX_FAILED_ATTEMPTS) {
        user.lockUntil = new Date(
          Date.now() + LOCK_DURATION_MS
        );
      }

      await user.save();

      // SEC-06.4
      securityEvent(req, 'auth.login.failure', 'failure', {
        reason: 'wrong_password',
        targetUserId: user._id.toString(),
        failedAttempts: user.failedLoginAttempts,
      }, 'warn');
      if (user.lockUntil) {
        securityEvent(req, 'auth.account_locked', 'denied', {
          targetUserId: user._id.toString(),
          lockedUntil: user.lockUntil.toISOString(),
        }, 'warn');
      }
      return loginFailed();
    }

    // Upgrade a valid bcrypt password to Argon2id
    if (upgradeHash) {
      user.password = await argon2.hash(password, {
        type: argon2.argon2id
      });
    }

    // Reset failed attempts following successful login
    user.failedLoginAttempts = 0;
    user.lockUntil = null;
    await user.save();


    // SEC-02: Regenerate session ID after successful login
    return req.session.regenerate((err) => {
      if (err) return next(err);

      req.session.user = {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        role: user.role
      };

      // Start tracking activity from the moment of login
      req.session.lastActivityAt = Date.now();

      // SEC-02 v2: Generate a CSRF token for secure logout
      req.session.logoutCsrfToken = crypto.randomBytes(32).toString('hex');

      // SEC-06.4
      securityEvent(req, 'auth.login.success', 'success', { passwordHashUpgraded: upgradeHash });


      req.session.save((saveErr) => {
        if (saveErr) return next(saveErr);
        return res.redirect('/');
      });
    });

  } catch (err) {
    return next(err);
  }
});



// SEC-02 v2: Secure POST logout with CSRF protection
router.post('/logout', (req, res, next) => {
  if (!req.session.user) {
    return res.redirect('/login');
  }

  const expectedToken = req.session.logoutCsrfToken;
  const submittedToken = req.body?._csrf;

  if (
    typeof expectedToken !== 'string' ||
    typeof submittedToken !== 'string' ||
    !/^[0-9a-f]{64}$/.test(expectedToken) ||
    !/^[0-9a-f]{64}$/.test(submittedToken) ||
    !crypto.timingSafeEqual(
      Buffer.from(expectedToken, 'hex'),
      Buffer.from(submittedToken, 'hex')
    )
  ) {
    return res.status(403).send('Forbidden');
  }  // SEC-06.4
  if (req.session.user) {
    securityEvent(req, 'auth.logout', 'success');
  }

  req.session.destroy((err) => {
    if (err) return next(err);

    // Remove the session cookie from the browser
    res.clearCookie('connect.sid', {
      path: '/',
      sameSite: 'lax',
      secure: process.env.SESSION_COOKIE_SECURE === 'true'
    });

    return res.redirect('/login');
  });
});


module.exports = router;
