const express = require('express');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { encrypt, decrypt } = require('../utils/encryption');
const { requireLogin } = require('../middleware/auth');
const { validate } = require('../security/validate');
const schemas = require('../security/schemas');
const { securityEvent } = require('../security/logger');

const router = express.Router();

// SEC-06.3: shown instead of crashing if the logged-in account no longer exists
function accountNotFound(res) {
  return res.status(404).render('error', { title: 'Not found', message: 'Account not found.' });
}

// View my profile
router.get('/', requireLogin, async (req, res) => {

 const user = await User.findById(req.session.user.id);
 if (!user) return accountNotFound(res);

 const profileUser = user.toObject();

 profileUser.phone = decrypt(profileUser.phone);
 profileUser.address = decrypt(profileUser.address);
 profileUser.dateOfBirth = decrypt(profileUser.dateOfBirth);

 res.render('profile', {
  title: 'My profile',
  user: profileUser
 });

});
// Update my personal details
router.post('/', requireLogin, validate({ body: schemas.profile }), async (req, res) => {

 const { name, phone, address, dateOfBirth } = req.body;

 const updated = await User.findByIdAndUpdate(req.session.user.id, {
  name,
  phone: encrypt(phone),
  address: encrypt(address),
  dateOfBirth: encrypt(dateOfBirth)
 });
 if (!updated) return accountNotFound(res);

 req.session.user.name = name;
 securityEvent(req, 'profile.updated', 'success');

 req.session.flash = { type: 'success', text: 'Profile updated.' };

 res.redirect('/profile');

});

// Change my password
router.post('/password', requireLogin, validate({ body: schemas.changePassword }), async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const user = await User.findById(req.session.user.id);
  if (!user) return accountNotFound(res);

  const passwordMatches = await bcrypt.compare(currentPassword, user.password);
  if (!passwordMatches) {
    securityEvent(req, 'profile.password_change', 'failure', { reason: 'wrong_current_password' }, 'warn');
    req.session.flash = { type: 'error', text: 'Current password is incorrect.' };
    return res.redirect('/profile');
  }

  user.password = await bcrypt.hash(newPassword, 10);
  await user.save();
  securityEvent(req, 'profile.password_change', 'success');

  req.session.flash = { type: 'success', text: 'Password changed.' };
  res.redirect('/profile');
});

module.exports = router;
