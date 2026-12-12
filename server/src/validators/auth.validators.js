const { z } = require('zod');

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128)
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
  .regex(/[0-9]/, 'Password must contain at least one digit')
  .regex(/[^A-Za-z0-9]/, 'Password must contain at least one special character');

const registerGuestSchema = {
  body: z.object({
    email: z.string().trim().email().toLowerCase(),
    password: passwordSchema,
    firstName: z.string().trim().min(1).max(80),
    lastName: z.string().trim().min(1).max(80),
    phone: z.string().trim().min(7).max(20).optional(),
    marketingConsent: z.boolean().optional().default(false),
  }),
};

const verifyOtpSchema = {
  body: z.object({
    email: z.string().trim().email().toLowerCase(),
    code: z.string().trim().regex(/^\d{6}$/, 'OTP must be a 6-digit code'),
    purpose: z.enum(['REGISTRATION', 'NEW_DEVICE', 'STAFF_2FA', 'EMAIL_CHANGE', 'PASSWORD_RESET']),
    deviceInfo: z.string().max(200).optional(),
  }),
};

const resendOtpSchema = {
  body: z.object({
    email: z.string().trim().email().toLowerCase(),
    purpose: z.enum(['REGISTRATION', 'NEW_DEVICE', 'STAFF_2FA', 'EMAIL_CHANGE', 'PASSWORD_RESET']),
  }),
};

const loginSchema = {
  body: z.object({
    email: z.string().trim().email().toLowerCase(),
    password: z.string().min(1),
    deviceInfo: z.string().max(200).optional(),
  }),
};

const acceptInvitationSchema = {
  body: z.object({
    token: z.string().min(16),
    password: passwordSchema,
    phone: z.string().trim().min(7).max(20).optional(),
  }),
};

module.exports = {
  passwordSchema,
  registerGuestSchema,
  verifyOtpSchema,
  resendOtpSchema,
  loginSchema,
  acceptInvitationSchema,
};
