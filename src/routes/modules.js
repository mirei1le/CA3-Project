const express = require('express');
const Module = require('../models/Module');
const Announcement = require('../models/Announcement');
const Assignment = require('../models/Assignment');
const { requireLogin, requireRole } = require('../middleware/auth');
const { validate } = require('../security/validate');
const schemas = require('../security/schemas');
const { containsText } = require('../security/text');
const { securityEvent } = require('../security/logger');

const router = express.Router();

function moduleNotFound(res) {
  return res.status(404).render('error', { title: 'Not found', message: 'Module not found.' });
}

// List modules (students: enrolled, lecturers: teaching, admins: all) with optional search
router.get('/', requireLogin, validate({ query: schemas.searchQuery }), async (req, res) => {
  const user = req.session.user;
  const q = req.query.q;

  const filter = {};
  if (user.role === 'student') filter.students = user.id;
  if (user.role === 'lecturer') filter.lecturer = user.id;
  if (q) {
    // SEC-05.3: the search text is escaped, so it is matched literally
    filter.$or = [{ code: containsText(q) }, { title: containsText(q) }];
  }

  const modules = await Module.find(filter).populate('lecturer').sort('code');
  res.render('modules/index', { title: 'Modules', modules, q });
});

// Module page: details, announcements and assignments
router.get('/:id', requireLogin, validate({ params: schemas.idParams }), async (req, res) => {
  const mod = await Module.findById(req.params.id).populate('lecturer').populate('students');
  if (!mod) return moduleNotFound(res);

  const announcements = await Announcement.find({ module: mod._id })
    .populate('author')
    .sort('-createdAt');
  const assignments = await Assignment.find({ module: mod._id }).sort('dueDate');

  res.render('modules/show', { title: mod.code, module: mod, announcements, assignments });
});

// Post an announcement to a module
router.post(
  '/:id/announcements',
  requireRole('lecturer', 'admin'),
  validate({ params: schemas.idParams, body: schemas.announcement }),
  async (req, res) => {
    const { title, body } = req.body;

    // SEC-06.3: do not create an announcement for a module that does not exist
    const mod = await Module.findById(req.params.id);
    if (!mod) return moduleNotFound(res);

    const announcement = await Announcement.create({
      module: mod._id,
      author: req.session.user.id,
      title,
      body,
    });
    securityEvent(req, 'announcement.created', 'success', { announcementId: announcement._id.toString(), moduleId: mod._id.toString() });

    req.session.flash = { type: 'success', text: 'Announcement posted.' };
    res.redirect('/modules/' + mod._id);
  }
);

// New assignment form
router.get(
  '/:id/assignments/new',
  requireRole('lecturer', 'admin'),
  validate({ params: schemas.idParams }),
  async (req, res) => {
    const mod = await Module.findById(req.params.id);
    if (!mod) return moduleNotFound(res);
    res.render('assignments/form', { title: 'New assignment', module: mod, assignment: null });
  }
);

// Create an assignment
router.post(
  '/:id/assignments',
  requireRole('lecturer', 'admin'),
  validate({ params: schemas.idParams, body: schemas.assignment }),
  async (req, res) => {
    const { title, description, dueDate, maxMarks } = req.body;

    const mod = await Module.findById(req.params.id);
    if (!mod) return moduleNotFound(res);

    const assignment = await Assignment.create({
      module: mod._id,
      title,
      description,
      dueDate,
      maxMarks,
    });
    securityEvent(req, 'assignment.created', 'success', { assignmentId: assignment._id.toString(), moduleId: mod._id.toString() });

    req.session.flash = { type: 'success', text: 'Assignment created.' };
    res.redirect('/assignments/' + assignment._id);
  }
);

module.exports = router;
