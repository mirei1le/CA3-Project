const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Module = require('../models/Module');
const Announcement = require('../models/Announcement');
const Assignment = require('../models/Assignment');
const Submission = require('../models/Submission');
const { requireRole } = require('../middleware/auth');
const { validate } = require('../security/validate');
const schemas = require('../security/schemas');
const { containsText } = require('../security/text');
const { securityEvent } = require('../security/logger');
const { readRecentEvents } = require('../security/logReader');
const { removeFile } = require('../security/upload');

const router = express.Router();

// Everything under /admin is for admins only
router.use(requireRole('admin'));

function userNotFound(res) {
  return res.status(404).render('error', { title: 'Not found', message: 'User not found.' });
}

function moduleNotFound(res) {
  return res.status(404).render('error', { title: 'Not found', message: 'Module not found.' });
}

// ---------- Users ----------

// List users, with optional search by name or email
router.get('/users', validate({ query: schemas.searchQuery }), async (req, res) => {
  const q = req.query.q;

  let filter = {};
  if (q) {
    // SEC-05.3: the search text is escaped, so it is matched literally
    filter = { $or: [{ name: containsText(q) }, { email: containsText(q) }] };
  }

  const users = await User.find(filter).sort('role name');
  res.render('admin/users', { title: 'Manage users', users, q });
});

// New user form
router.get('/users/new', (req, res) => {
  res.render('admin/user_form', { title: 'New user', user: null });
});

// Create a user
router.post('/users', validate({ body: schemas.createUser }), async (req, res) => {
  const { name, email, password, role, studentNumber, phone, address, dateOfBirth } = req.body;

  const existing = await User.findOne({ email });
  if (existing) {
    req.session.flash = { type: 'error', text: 'A user with that email already exists.' };
    return res.redirect('/admin/users/new');
  }

  const user = await User.create({
    name,
    email,
    password: await bcrypt.hash(password, 10),
    role,
    studentNumber,
    phone,
    address,
    dateOfBirth,
  });
  securityEvent(req, 'admin.user.created', 'success', { targetUserId: user._id.toString(), newRole: role });

  req.session.flash = { type: 'success', text: 'User created.' };
  res.redirect('/admin/users');
});

// Edit user form
router.get('/users/:id/edit', validate({ params: schemas.idParams }), async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) return userNotFound(res);
  res.render('admin/user_form', { title: 'Edit user', user });
});

// Update a user (including their role)
router.post('/users/:id', validate({ params: schemas.idParams, body: schemas.updateUser }), async (req, res) => {
  const { name, email, password, role, studentNumber, phone, address, dateOfBirth } = req.body;

  const user = await User.findById(req.params.id);
  if (!user) return userNotFound(res);

  // SEC-06.3: check for a duplicate email instead of letting the database error out
  const emailTaken = await User.findOne({ email, _id: mongoose.trusted({ $ne: user._id }) });
  if (emailTaken) {
    req.session.flash = { type: 'error', text: 'Another user already has that email.' };
    return res.redirect('/admin/users/' + user._id + '/edit');
  }

  const oldRole = user.role;
  const changedFields = ['name', 'email', 'role', 'studentNumber', 'phone', 'address', 'dateOfBirth'].filter(
    (field) => (user[field] || '') !== (req.body[field] || '')
  );

  Object.assign(user, { name, email, role, studentNumber, phone, address, dateOfBirth });
  if (password) {
    // Only change the password if a new one was typed in
    user.password = await bcrypt.hash(password, 10);
    changedFields.push('password');
  }
  await user.save();

  // SEC-06.4: log which fields changed (names only) and any role change
  securityEvent(req, 'admin.user.updated', 'success', {
    targetUserId: user._id.toString(),
    changedFields,
    ...(oldRole !== role ? { roleChange: { from: oldRole, to: role } } : {}),
  });

  req.session.flash = { type: 'success', text: 'User updated.' };
  res.redirect('/admin/users');
});

// Delete a user
router.post('/users/:id/delete', validate({ params: schemas.idParams, body: schemas.empty }), async (req, res) => {
  if (req.params.id === req.session.user.id) {
    req.session.flash = { type: 'error', text: 'You cannot delete your own account.' };
    return res.redirect('/admin/users');
  }

  const user = await User.findById(req.params.id);
  if (!user) return userNotFound(res);

  // SEC-06.3: remove everything that points at the user first, then the user
  const submissions = await Submission.find({ student: user._id });
  await Submission.deleteMany({ student: user._id });
  await Promise.all(submissions.map((s) => removeFile(s.filename)));
  await Module.updateMany({}, { $pull: { students: user._id } });
  await Module.updateMany({ lecturer: user._id }, { lecturer: null });
  await User.deleteOne({ _id: user._id });

  securityEvent(req, 'admin.user.deleted', 'success', { targetUserId: req.params.id, targetRole: user.role });

  req.session.flash = { type: 'success', text: 'User deleted.' };
  res.redirect('/admin/users');
});

// ---------- Modules ----------

// Checks that the chosen lecturer and students exist and have the right roles
async function checkModulePeople(lecturer, students) {
  if (lecturer) {
    const lecturerUser = await User.findOne({ _id: lecturer, role: 'lecturer' });
    if (!lecturerUser) return 'The chosen lecturer does not exist.';
  }
  if (students.length > 0) {
    const count = await User.countDocuments({ _id: mongoose.trusted({ $in: students }), role: 'student' });
    if (count !== new Set(students).size) return 'One or more of the chosen students do not exist.';
  }
  return null;
}

// New module form
router.get('/modules/new', async (req, res) => {
  const lecturers = await User.find({ role: 'lecturer' }).sort('name');
  const students = await User.find({ role: 'student' }).sort('name');
  res.render('modules/form', { title: 'New module', module: null, lecturers, students });
});

// Create a module
router.post('/modules', validate({ body: schemas.moduleForm }), async (req, res) => {
  const { code, title, description, lecturer, students } = req.body;

  const problem = await checkModulePeople(lecturer, students);
  if (problem) {
    req.session.flash = { type: 'error', text: problem };
    return res.redirect('/admin/modules/new');
  }

  const mod = await Module.create({
    code,
    title,
    description,
    lecturer: lecturer || undefined,
    students: [...new Set(students)],
  });
  securityEvent(req, 'admin.module.created', 'success', { moduleId: mod._id.toString() });

  req.session.flash = { type: 'success', text: 'Module created.' };
  res.redirect('/modules/' + mod._id);
});

// Edit module form (also used to enrol students)
router.get('/modules/:id/edit', validate({ params: schemas.idParams }), async (req, res) => {
  const mod = await Module.findById(req.params.id);
  if (!mod) return moduleNotFound(res);
  const lecturers = await User.find({ role: 'lecturer' }).sort('name');
  const students = await User.find({ role: 'student' }).sort('name');
  res.render('modules/form', { title: 'Edit module', module: mod, lecturers, students });
});

// Update a module
router.post('/modules/:id', validate({ params: schemas.idParams, body: schemas.moduleForm }), async (req, res) => {
  const { code, title, description, lecturer, students } = req.body;

  const problem = await checkModulePeople(lecturer, students);
  if (problem) {
    req.session.flash = { type: 'error', text: problem };
    return res.redirect('/admin/modules/' + req.params.id + '/edit');
  }

  const mod = await Module.findByIdAndUpdate(req.params.id, {
    code,
    title,
    description,
    lecturer: lecturer || null,
    students: [...new Set(students)],
  });
  if (!mod) return moduleNotFound(res);
  securityEvent(req, 'admin.module.updated', 'success', { moduleId: req.params.id });

  req.session.flash = { type: 'success', text: 'Module updated.' };
  res.redirect('/modules/' + req.params.id);
});

// Delete a module and everything inside it
router.post('/modules/:id/delete', validate({ params: schemas.idParams, body: schemas.empty }), async (req, res) => {
  const mod = await Module.findById(req.params.id);
  if (!mod) return moduleNotFound(res);

  // SEC-06.3: delete from the bottom up (submissions, assignments, announcements, module),
  // so a failure part-way never leaves records pointing at something already deleted
  const assignments = await Assignment.find({ module: mod._id });
  const assignmentIds = assignments.map((a) => a._id);
  const submissions = await Submission.find({ assignment: mongoose.trusted({ $in: assignmentIds }) });

  await Submission.deleteMany({ assignment: mongoose.trusted({ $in: assignmentIds }) });
  await Promise.all(submissions.map((s) => removeFile(s.filename)));
  await Assignment.deleteMany({ module: mod._id });
  await Announcement.deleteMany({ module: mod._id });
  await Module.deleteOne({ _id: mod._id });

  securityEvent(req, 'admin.module.deleted', 'success', {
    moduleId: req.params.id,
    assignmentsDeleted: assignments.length,
    submissionsDeleted: submissions.length,
  });

  req.session.flash = { type: 'success', text: 'Module deleted.' };
  res.redirect('/modules');
});

// ---------- Security log (SEC-06.6) ----------

router.get('/logs', async (req, res) => {
  const events = await readRecentEvents(200);
  res.render('admin/logs', { title: 'Security log', events, wide: true });
});

module.exports = router;
