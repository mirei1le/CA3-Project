// SEC-05: server-side input validation middleware.
//
// Usage: router.post('/:id', validate({ params: idParams, body: someSchema }), handler)
//
// Each part of the request (params, query, body) is checked against a zod schema.
// - If anything is invalid the request is rejected with HTTP 400, nothing is saved,
//   and a validation failure is written to the security log (field names only, never values).
// - If everything is valid, the request's values are REPLACED by the parsed values, so the
//   route only ever sees the expected types (strings, numbers, dates, ID strings). Unknown
//   fields are dropped.

const { securityEvent } = require('./logger');

function validate(schemas) {
  return (req, res, next) => {
    const problems = [];
    const parsed = {};

    for (const location of ['params', 'query', 'body']) {
      const schema = schemas[location];
      if (!schema) continue;

      const result = schema.safeParse(req[location] === undefined ? {} : req[location]);
      if (result.success) {
        parsed[location] = result.data;
      } else {
        for (const issue of result.error.issues) {
          problems.push({
            location,
            field: issue.path.join('.') || '(request)',
            message: issue.message,
          });
        }
      }
    }

    if (problems.length > 0) {
      return rejectInput(req, res, problems);
    }

    if (parsed.params) req.params = parsed.params;
    if (parsed.body) req.body = parsed.body;
    if (parsed.query) {
      // In Express 5 req.query is a read-only getter, so it is redefined on this request
      Object.defineProperty(req, 'query', {
        value: parsed.query,
        writable: true,
        enumerable: true,
        configurable: true,
      });
    }
    next();
  };
}

// Sends a 400 page and logs the failure. Also used by routes for checks that need the
// database (for example a grade above the assignment's maximum marks).
function rejectInput(req, res, problems) {
  securityEvent(req, 'input.validation_failed', 'rejected', {
    fields: problems.map((p) => `${p.location}.${p.field}`),
    reasons: problems.map((p) => p.message),
  }, 'warn');

  return res.status(400).render('error', {
    title: 'Invalid input',
    message: 'Some of the information sent was not valid, so nothing was saved.',
    details: problems.map((p) => `${p.field}: ${p.message}`),
  });
}

module.exports = { validate, rejectInput };
