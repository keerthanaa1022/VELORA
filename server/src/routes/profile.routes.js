const express = require('express');
const { z } = require('zod');
const profileController = require('../controllers/profile.controller');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/', profileController.getProfile);

router.patch(
  '/',
  validate({
    body: z.object({
      firstName: z.string().trim().min(1).max(80).optional(),
      lastName: z.string().trim().min(1).max(80).optional(),
      phone: z.string().trim().min(7).max(20).nullable().optional(),
    }),
  }),
  profileController.updateProfile
);

router.post(
  '/request-email-change',
  validate({
    body: z.object({
      currentPassword: z.string().min(1),
      newEmail: z.string().trim().email().toLowerCase(),
    }),
  }),
  profileController.requestEmailChange
);

router.post(
  '/confirm-email-change',
  validate({
    body: z.object({
      newEmail: z.string().trim().email().toLowerCase(),
      code: z.string().trim().regex(/^\d{6}$/),
    }),
  }),
  profileController.confirmEmailChange
);

router.patch(
  '/preferences',
  validate({
    body: z.object({
      emailEnabled: z.boolean().optional(),
      smsEnabled: z.boolean().optional(),
      whatsappEnabled: z.boolean().optional(),
      marketingEmailOptIn: z.boolean().optional(),
      marketingSmsOptIn: z.boolean().optional(),
      preferredChannel: z.enum(['EMAIL', 'SMS', 'WHATSAPP']).optional(),
    }),
  }),
  profileController.updatePreferences
);

router.get('/export', profileController.exportData);

router.post(
  '/deletion-request',
  validate({
    body: z.object({
      reason: z.string().max(500).optional(),
    }),
  }),
  profileController.requestDeletion
);

module.exports = router;
