const profileService = require('../services/profile.service');

async function getProfile(req, res, next) {
  try {
    const data = await profileService.getProfile(req.user.id);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function updateProfile(req, res, next) {
  try {
    const data = await profileService.updateBasicProfile(req.user.id, req.body);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function requestEmailChange(req, res, next) {
  try {
    const data = await profileService.requestEmailChange(req.user.id, req.body);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function confirmEmailChange(req, res, next) {
  try {
    const data = await profileService.confirmEmailChange(req.user.id, req.body);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function updatePreferences(req, res, next) {
  try {
    const data = await profileService.updateCommunicationPreferences(req.user.id, req.body);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function exportData(req, res, next) {
  try {
    const data = await profileService.exportGuestData(req.user.id);
    res.setHeader('Content-Disposition', 'attachment; filename="velora-guest-data-export.json"');
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function requestDeletion(req, res, next) {
  try {
    const data = await profileService.requestAccountDeletion(req.user.id, req.body);
    res.clearCookie('velora_refresh_token', { path: '/api/auth' });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getProfile,
  updateProfile,
  requestEmailChange,
  confirmEmailChange,
  updatePreferences,
  exportData,
  requestDeletion,
};
