const express = require('express');
const Announcement = require('../models/Announcement');
const { requireRole } = require('../middleware/auth');
const { validate } = require('../security/validate');
const schemas = require('../security/schemas');
const { securityEvent } = require('../security/logger');

const router = express.Router();

function announcementNotFound(res) {
  return res.status(404).render('error', { title: 'Not found', message: 'Announcement not found.' });
}

// Edit announcement form
router.get('/:id/edit', requireRole('lecturer', 'admin'), validate({ params: schemas.idParams }), async (req, res) => {
  const announcement = await Announcement.findById(req.params.id).populate('module');
  if (!announcement) return announcementNotFound(res);
  res.render('announcements/edit', { title: 'Edit announcement', announcement });
});

// Update an announcement
router.post(
  '/:id',
  requireRole('lecturer', 'admin'),
  validate({ params: schemas.idParams, body: schemas.announcement }),
  async (req, res) => {
    const { title, body } = req.body;

    const announcement = await Announcement.findByIdAndUpdate(req.params.id, { title, body });
    if (!announcement) return announcementNotFound(res);
    securityEvent(req, 'announcement.updated', 'success', { announcementId: req.params.id });

    req.session.flash = { type: 'success', text: 'Announcement updated.' };
    res.redirect('/modules/' + announcement.module);
  }
);

// Delete an announcement
router.post('/:id/delete', requireRole('lecturer', 'admin'), validate({ params: schemas.idParams, body: schemas.empty }), async (req, res) => {
  const announcement = await Announcement.findByIdAndDelete(req.params.id);
  if (!announcement) return announcementNotFound(res);
  securityEvent(req, 'announcement.deleted', 'success', { announcementId: req.params.id });

  req.session.flash = { type: 'success', text: 'Announcement deleted.' };
  res.redirect('/modules/' + announcement.module);
});

module.exports = router;
