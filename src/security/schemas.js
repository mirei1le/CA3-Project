// SEC-05: validation schemas for every route that accepts input.
//
// Rules used throughout:
// - Every value must be a string (HTML forms only ever send strings). Objects and arrays are
//   rejected, which blocks MongoDB operator injection such as email[$ne]=x or {"$gt": ""}.
// - Every string has a maximum length.
// - Record IDs must be 24-character hexadecimal MongoDB ObjectIds.
// - Fields with a fixed format (email, role, dates, numbers, codes) are checked against it.
// - Free text may not contain control characters (v2 fix, see noControlChars below).

const { z } = require('zod');

// ---------- Building blocks ----------

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, 'must be a valid record ID');

// SEC-05.1 (v2 fix): control characters are never valid in text. In v1, a search for "%00"
// (a NUL character) passed validation, MongoDB then refused the regular expression, and the
// user got a 500 error page instead of a 400 (found by the ZAP active scan, see D-03).
// Tabs and line breaks are still allowed, because descriptions and feedback are multi-line.
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const noControlChars = (value) => !CONTROL_CHARS.test(value);
const NO_CONTROL_CHARS = 'must not contain control characters';

const requiredText = (max) =>
  z
    .string()
    .trim()
    .min(1, 'is required')
    .max(max, `must be at most ${max} characters`)
    .refine(noControlChars, NO_CONTROL_CHARS);

const optionalText = (max) =>
  z
    .string()
    .trim()
    .max(max, `must be at most ${max} characters`)
    .refine(noControlChars, NO_CONTROL_CHARS)
    .optional()
    .default('');

const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'is too long')
  .pipe(z.email('must be a valid email address'));

const role = z.enum(['student', 'lecturer', 'admin'], { message: 'must be student, lecturer or admin' });

const phone = z
  .string()
  .trim()
  .regex(/^[0-9 +()-]{0,20}$/, 'may only contain digits, spaces and + ( ) -')
  .optional()
  .default('');

const studentNumber = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9]{0,20}$/, 'may only contain letters and digits (max 20)')
  .optional()
  .default('');

// '' or a real calendar date (YYYY-MM-DD) between 1900 and today
const dateOfBirth = z
  .string()
  .trim()
  .optional()
  .default('')
  .refine((value) => {
    if (value === '') return true;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value + 'T00:00:00Z');
    return !isNaN(date) && date.toISOString().startsWith(value) && date.getUTCFullYear() >= 1900 && date <= new Date();
  }, 'must be a valid date in the past (YYYY-MM-DD)');

// Date and time from <input type="datetime-local">, between 2000 and 2100
const dueDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?)?$/, 'must be a valid date and time')
  .refine((value) => !isNaN(Date.parse(value)), 'must be a valid date and time')
  .transform((value) => new Date(value))
  .refine((date) => date.getFullYear() >= 2000 && date.getFullYear() <= 2100, 'must be between 2000 and 2100');

// Whole number given as text, e.g. "100"
const wholeNumber = (min, max) =>
  z
    .string()
    .trim()
    .regex(/^\d{1,4}$/, 'must be a whole number')
    .transform(Number)
    .pipe(z.number().int().min(min, `must be at least ${min}`).max(max, `must be at most ${max}`));

// Checkbox lists send nothing (none ticked), one string (one ticked) or an array (several)
const idList = z.preprocess(
  (value) => (value === undefined ? [] : Array.isArray(value) ? value : [value]),
  z.array(objectId).max(500)
);

// ---------- Shared ----------

const idParams = z.object({ id: objectId });

const searchQuery = z.object({
  q: z
    .string()
    .trim()
    .max(50, 'search text must be at most 50 characters')
    .refine(noControlChars, NO_CONTROL_CHARS)
    .optional()
    .default(''),
});

const empty = z.object({});

// ---------- Auth and profile ----------

const login = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, 'is required')
    .max(254, 'is too long')
    .refine(noControlChars, NO_CONTROL_CHARS),
  password: z.string().min(1, 'is required').max(200, 'is too long'),
});

const profile = z.object({
  name: requiredText(100),
  phone,
  address: optionalText(200),
  dateOfBirth,
});

const changePassword = z.object({
  currentPassword: z.string().min(1, 'is required').max(200, 'is too long'),
  newPassword: z.string().min(1, 'is required').max(200, 'is too long'),
});

// ---------- Admin: users ----------

const userFields = {
  name: requiredText(100),
  email,
  role,
  studentNumber,
  phone,
  address: optionalText(200),
  dateOfBirth,
};

const createUser = z.object({
  ...userFields,
  password: z.string().min(1, 'is required').max(200, 'is too long'),
});

const updateUser = z.object({
  ...userFields,
  // Blank means "keep the current password"
  password: z.string().max(200, 'is too long').optional().default(''),
});

// ---------- Modules, announcements, assignments ----------

const moduleForm = z.object({
  code: z.string().trim().regex(/^[A-Za-z0-9-]{2,20}$/, 'must be 2-20 letters, digits or hyphens'),
  title: requiredText(100),
  description: optionalText(1000),
  lecturer: z.union([z.literal(''), objectId]).optional().default(''),
  students: idList,
});

const announcement = z.object({
  title: requiredText(150),
  body: requiredText(5000),
});

const assignment = z.object({
  title: requiredText(150),
  description: optionalText(5000),
  dueDate,
  maxMarks: wholeNumber(1, 1000),
});

// ---------- Submissions and grading ----------

const submissionComment = z.object({
  comment: optionalText(1000),
});

const grade = z.object({
  grade: z
    .string()
    .trim()
    .regex(/^\d{1,4}(\.\d{1,2})?$/, 'must be a number with at most 2 decimal places')
    .transform(Number),
  feedback: optionalText(2000),
});

module.exports = {
  objectId,
  idParams,
  searchQuery,
  empty,
  login,
  profile,
  changePassword,
  createUser,
  updateUser,
  moduleForm,
  announcement,
  assignment,
  submissionComment,
  grade,
};
