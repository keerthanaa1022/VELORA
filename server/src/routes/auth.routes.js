const express = require('express');
const { z } = require('zod');
const authController = require('../controllers/auth.controller');
const validate = require('../middleware/validate');
const { authenticate, optionalAuth } = require('../middleware/auth');
const { authLimiter, otpLimiter } = require('../middleware/rateLimit');
const {
  registerGuestSchema,
  verifyOtpSchema,
  resendOtpSchema,
  loginSchema,
  acceptInvitationSchema,
} = require('../validators/auth.validators');

const router = express.Router();

router.post('/register', authLimiter, validate(registerGuestSchema), authController.register);
router.post('/verify-otp', otpLimiter, validate(verifyOtpSchema), authController.verifyOtp);
router.post('/resend-otp', otpLimiter, validate(resendOtpSchema), authController.resendOtp);
router.post('/login', authLimiter, validate(loginSchema), authController.login);

router.post('/staff/login', authLimiter, validate(loginSchema), authController.staffLogin);
router.post(
  '/staff/verify-2fa',
  otpLimiter,
  validate({
    body: z.object({
      email: z.string().trim().email().toLowerCase(),
      code: z.string().trim().regex(/^\d{6}$/),
      deviceInfo: z.string().max(200).optional(),
    }),
  }),
  authController.staffVerify2fa
);
router.post('/staff/accept-invitation', authLimiter, validate(acceptInvitationSchema), authController.acceptInvitation);

router.post('/refresh', authController.refresh);
router.post('/logout', optionalAuth, authController.logout);
router.get('/me', authenticate, authController.me);

module.exports = router;
