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

// Standard fields describing who made the request and where it went
function requestContext(req) {
  const user = req.session && req.session.user;
  return {
    requestId: req.id,
    userId: user ? user.id : null,
    role: user ? user.role : null,
    ip: req.ip,
    method: req.method,
    path: clip(req.originalUrl, 200),
  };
}

// Writes one security event.
//   event:   dotted name, e.g. 'auth.login.failure'
//   outcome: 'success' | 'failure' | 'denied' | 'rejected' | 'error'
//   details: extra fields (never passwords, session IDs or whole records)
function securityEvent(req, event, outcome, details = {}, level = 'info') {
  const entry = { event, outcome, ...(req ? requestContext(req) : {}), ...details };
  logger[level](entry);
}

module.exports = { logger, securityEvent, clip, LOG_FILE };
