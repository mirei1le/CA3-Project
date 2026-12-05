const express = require('express');
const mongoose = require('mongoose');
const Assignment = require('../models/Assignment');
const Submission = require('../models/Submission');
const { requireLogin, requireRole } = require('../middleware/auth');
const { validate } = require('../security/validate');
const schemas = require('../security/schemas');
const { securityEvent } = require('../security/logger');
const { UploadRejected, receiveUpload, checkFile, saveFile, removeFile, MAX_FILE_SIZE } = require('../security/upload');

const router = express.Router();

function assignmentNotFound(res) {
  return res.status(404).render('error', { title: 'Not found', message: 'Assignment not found.' });
}

// Assignment page
// - students see the brief, their own submission and the upload form
// - lecturers and admins see every submission and can grade them
router.get('/:id', requireLogin, validate({ params: schemas.idParams }), async (req, res) => {
  const user = req.session.user;
  const assignment = await Assignment.findById(req.params.id).populate('module');
  if (!assignment || !assignment.module) return assignmentNotFound(res);

  if (user.role === 'student') {
    const mySubmission = await Submission.findOne({ assignment: assignment._id, student: user.id });
    return res.render('assignments/show', {
      title: assignment.title,
      assignment,
      mySubmission,
      submissions: [],
      maxFileSizeMb: MAX_FILE_SIZE / (1024 * 1024),
    });
  }

  const submissions = await Submission.find({ assignment: assignment._id })
    .populate('student')
    .sort('submittedAt');
  res.render('assignments/show', {
    title: assignment.title,
    assignment,
    mySubmission: null,
    submissions,
    maxFileSizeMb: MAX_FILE_SIZE / (1024 * 1024),
  });
});

// Edit assignment form
router.get('/:id/edit', requireRole('lecturer', 'admin'), validate({ params: schemas.idParams }), async (req, res) => {
  const assignment = await Assignment.findById(req.params.id).populate('module');
  if (!assignment || !assignment.module) return assignmentNotFound(res);
  res.render('assignments/form', {
    title: 'Edit assignment',
    module: assignment.module,
    assignment,
  });
});

// Update an assignment
router.post(
  '/:id',
  requireRole('lecturer', 'admin'),
  validate({ params: schemas.idParams, body: schemas.assignment }),
  async (req, res) => {
    const { title, description, dueDate, maxMarks } = req.body;

    const assignment = await Assignment.findByIdAndUpdate(req.params.id, { title, description, dueDate, maxMarks });
    if (!assignment) return assignmentNotFound(res);
    securityEvent(req, 'assignment.updated', 'success', { assignmentId: req.params.id });

    req.session.flash = { type: 'success', text: 'Assignment updated.' };
    res.redirect('/assignments/' + req.params.id);
  }
);

// Delete an assignment (and its submissions)
router.post('/:id/delete', requireRole('lecturer', 'admin'), validate({ params: schemas.idParams, body: schemas.empty }), async (req, res) => {
  const assignment = await Assignment.findById(req.params.id);
  if (!assignment) return assignmentNotFound(res);

  // SEC-06.3: remove the dependent submissions (and their files) BEFORE the assignment,
  // so a failure part-way never leaves submissions pointing at a deleted assignment
  const submissions = await Submission.find({ assignment: assignment._id });
  await Submission.deleteMany({ assignment: assignment._id });
  await Promise.all(submissions.map((s) => removeFile(s.filename)));
  await Assignment.deleteOne({ _id: assignment._id });

  securityEvent(req, 'assignment.deleted', 'success', {
    assignmentId: req.params.id,
    moduleId: assignment.module.toString(),
    submissionsDeleted: submissions.length,
  });

  req.session.flash = { type: 'success', text: 'Assignment deleted.' };
  res.redirect('/modules/' + assignment.module);
});

// Student uploads (or replaces) their submission
// SEC-05.5: size, count, type and content checks; random stored name; nothing written to disk
// until every check has passed.
router.post('/:id/submit', requireRole('student'), validate({ params: schemas.idParams }), async (req, res) => {
  const backToAssignment = '/assignments/' + req.params.id;

  const assignment = await Assignment.findById(req.params.id);
  if (!assignment) return assignmentNotFound(res);

  let fileInfo;
  try {
    await receiveUpload(req, res);
    fileInfo = checkFile(req.file);
  } catch (err) {
    if (!(err instanceof UploadRejected)) throw err;
    securityEvent(req, 'upload.rejected', 'rejected', {
      reason: err.reason,
      assignmentId: req.params.id,
      size: req.file ? req.file.size : undefined,
      // SEC-05.6 (v2): Multer stops a too-large file before it arrives, so req.file is empty.
      // The request's declared size is logged instead (a number the browser sends, not content).
      requestBytes: req.file ? undefined : Number(req.get('content-length')) || undefined,
    }, 'warn');
    req.session.flash = { type: 'error', text: err.message };
    return res.redirect(backToAssignment);
  }

  // The comment arrives with the file, so it is validated after the upload is received
  const comment = schemas.submissionComment.safeParse(req.body || {});
  if (!comment.success) {
    securityEvent(req, 'input.validation_failed', 'rejected', { fields: ['body.comment'] }, 'warn');
    req.session.flash = { type: 'error', text: 'The comment must be at most 1000 characters.' };
    return res.redirect(backToAssignment);
  }

  // Save the new file first; only remove the old one once the database has been updated
  await saveFile(fileInfo.storedName, req.file.buffer);

  const existing = await Submission.findOne({ assignment: assignment._id, student: req.session.user.id });
  const oldFile = existing ? existing.filename : null;

  try {
    if (existing) {
      existing.filename = fileInfo.storedName;
      existing.originalName = fileInfo.displayName;
      existing.comment = comment.data.comment;
      existing.submittedAt = new Date();
      await existing.save();
    } else {
      await Submission.create({
        assignment: assignment._id,
        student: req.session.user.id,
        filename: fileInfo.storedName,
        originalName: fileInfo.displayName,
        comment: comment.data.comment,
      });
    }
  } catch (err) {
    // SEC-06.3: the database update failed, so do not leave the new file behind
    await removeFile(fileInfo.storedName);
    throw err;
  }

  if (oldFile) await removeFile(oldFile);

  securityEvent(req, existing ? 'submission.replaced' : 'submission.created', 'success', {
    assignmentId: req.params.id,
    fileType: fileInfo.ext,
    size: req.file.size,
  });

  req.session.flash = { type: 'success', text: 'Submission uploaded.' };
  res.redirect(backToAssignment);
});

module.exports = router;
