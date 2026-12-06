const express = require('express');
const fs = require('fs');
const Submission = require('../models/Submission');
const Assignment = require('../models/Assignment');
const Module = require('../models/Module');
const { requireLogin, requireRole } = require('../middleware/auth');
const { validate, rejectInput } = require('../security/validate');
const schemas = require('../security/schemas');
const { securityEvent } = require('../security/logger');
const { storedFilePath, removeFile } = require('../security/upload');

const router = express.Router();

function submissionNotFound(res) {
  return res.status(404).render('error', {
    title: 'Not found',
    message: 'Submission not found.',
  });
}

// Download a submitted file
// SEC-05.5: the stored name is resolved inside the uploads folder only, and the file is
// always sent as a download (Content-Disposition: attachment), never shown in the browser.
router.get('/:id/download', requireLogin, validate({ params: schemas.idParams }), async (req, res) => {

 const submission = await Submission.findById(req.params.id);

 if (!submission) return submissionNotFound(res);

 // Students may only download their own submissions
 if (req.session.user.role === 'student') {
  if (submission.student.toString() !== req.session.user.id) {
   securityEvent(req, 'access.denied', 'denied', {
    reason: 'not_submission_owner',
    submissionId: req.params.id
   }, 'warn');

   return res.status(403).render('error', {
    title: 'Forbidden',
    message: 'You may only access your own submissions.'
   });
  }
 }

 // Lecturers may only download submissions for modules they teach
 if (req.session.user.role === 'lecturer') {

  const assignment = await Assignment.findById(submission.assignment);

  if (!assignment) return submissionNotFound(res);

  const moduleData = await Module.findById(assignment.module);

  if (
   !moduleData ||
   !moduleData.lecturer ||
   moduleData.lecturer.toString() !== req.session.user.id
  ) {
   securityEvent(req, 'access.denied', 'denied', {
    reason: 'not_module_lecturer',
    submissionId: req.params.id
   }, 'warn');

   return res.status(403).render('error', {
    title: 'Forbidden',
    message: 'You are not authorised to access this submission.'
   });
  }
 }

 const filePath = storedFilePath(submission.filename);

 if (!filePath || !fs.existsSync(filePath)) {
  return res.status(404).render('error', {
   title: 'Not found',
   message: 'The file for this submission is missing.'
  });
 }

 res.download(filePath, submission.originalName || 'submission');
});

// Lecturer grades a submission
router.post(
  '/:id/grade',
  requireRole('lecturer', 'admin'),
  validate({ params: schemas.idParams, body: schemas.grade }),
  async (req, res) => {
    const { grade, feedback } = req.body;

    const submission = await Submission.findById(req.params.id);

    if (!submission) return submissionNotFound(res);

    const assignment = await Assignment.findById(submission.assignment);
    if (!assignment) return submissionNotFound(res); // SEC-06.3

    // Check that lecturers can only grade submissions from their own modules
    if (req.session.user.role === 'lecturer') {
      const moduleData = await Module.findById(assignment.module);

      if (
        !moduleData ||
        !moduleData.lecturer ||
        moduleData.lecturer.toString() !== req.session.user.id
      ) {
        // SEC-06.4: log the refusal
        securityEvent(req, 'access.denied', 'denied', { reason: 'not_module_lecturer', submissionId: req.params.id }, 'warn');
        return res.status(403).render('error', {
          title: 'Forbidden',
          message: 'You are not authorised to grade submissions for this module.',
        });
      }
    }

    // SEC-05.1: the grade cannot be more than the assignment's maximum marks
    if (grade > assignment.maxMarks) {
      return rejectInput(req, res, [
        { location: 'body', field: 'grade', message: `must be at most ${assignment.maxMarks}` },
      ]);
    }

    const oldGrade = submission.grade;
    submission.grade = grade;
    submission.feedback = feedback;
    submission.gradedBy = req.session.user.id;
    submission.gradedAt = new Date();

    await submission.save();

    // SEC-06.4: grade changes are logged with the old and new value
    securityEvent(req, 'grade.changed', 'success', {
      submissionId: req.params.id,
      studentId: submission.student.toString(),
      oldGrade: oldGrade === undefined ? null : oldGrade,
      newGrade: grade,
    });

    req.session.flash = { type: 'success', text: 'Grade saved.' };
    res.redirect('/assignments/' + submission.assignment);
  }
);

// Student deletes their submission
router.post('/:id/delete', requireRole('student'), validate({ params: schemas.idParams, body: schemas.empty }), async (req, res) => {
  const submission = await Submission.findById(req.params.id);

  if (!submission) return submissionNotFound(res);

  // Check that students can only delete their own submissions
  if (submission.student.toString() !== req.session.user.id) {
    // SEC-06.4: log the refusal
    securityEvent(req, 'access.denied', 'denied', { reason: 'not_submission_owner', submissionId: req.params.id }, 'warn');
    return res.status(403).render('error', {
      title: 'Forbidden',
      message: 'You may only delete your own submissions.',
    });
  }

  await Submission.findByIdAndDelete(req.params.id);

  // Remove the uploaded file from disk as well (after the database record is gone)
  await removeFile(submission.filename);
  securityEvent(req, 'submission.deleted', 'success', { submissionId: req.params.id });

  req.session.flash = { type: 'success', text: 'Submission deleted.' };
  res.redirect('/assignments/' + submission.assignment);
});

module.exports = router;
