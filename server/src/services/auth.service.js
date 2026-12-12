const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const prisma = require('../config/prisma');
const env = require('../config/env');
const { sendEmail } = require('../integrations/email.adapter');
const { recordAuditLog } = require('./audit.service');
const {
  BadRequestError,
  UnauthorizedError,
  ForbiddenError,
  ConflictError,
  NotFoundError,
} = require('../utils/errors');

function hashToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function generateSixDigitOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

function parseDurationMs(expr) {
  const match = String(expr).match(/^(\d+)([smhd])$/);
  if (!match) return 7 * 24 * 60 * 60 * 1000;
  const val = parseInt(match[1], 10);
  const unit = match[2];
  const mult = { s: 1000, m: 60000, h: 3600000, d: 86400000 }[unit];
  return val * mult;
}

async function createAndDispatchOtp({ userId, email, purpose, subject }) {
  const code = generateSixDigitOtp();
  const codeHash = await bcrypt.hash(code, 8);
  const expiresAt = new Date(Date.now() + env.otpExpiryMinutes * 60 * 1000);

  await prisma.otpVerification.updateMany({
    where: { email, purpose, consumedAt: null },
    data: { consumedAt: new Date() },
  });

  await prisma.otpVerification.create({
    data: {
      userId,
      email,
      purpose,
      codeHash,
      expiresAt,
    },
  });

  await sendEmail({
    to: email,
    subject: subject || `VELORA Verification Code (${purpose})`,
    text: `Your VELORA Hotels & Resorts verification code is ${code}. It expires in ${env.otpExpiryMinutes} minutes.`,
    meta: { purpose, code },
  });
}

async function verifyOtpCode({ email, purpose, code }) {
  const record = await prisma.otpVerification.findFirst({
    where: {
      email,
      purpose,
      consumedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: 'desc' },
  });

  if (!record) {
    throw new UnauthorizedError('Verification code is invalid or expired', 'OTP_INVALID');
  }

  if (record.attempts >= 5) {
    throw new UnauthorizedError('Maximum OTP verification attempts exceeded', 'OTP_LOCKED');
  }

  const valid = await bcrypt.compare(code, record.codeHash);
  if (!valid) {
    await prisma.otpVerification.update({
      where: { id: record.id },
      data: { attempts: { increment: 1 } },
    });
    throw new UnauthorizedError('Incorrect verification code', 'OTP_INVALID');
  }

  await prisma.otpVerification.update({
    where: { id: record.id },
    data: { consumedAt: new Date() },
  });

  return record;
}

function signAccessToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      userType: user.userType,
      roles: user.roles,
    },
    env.jwt.accessSecret,
    { expiresIn: env.jwt.accessExpiresIn }
  );
}

async function issueTokenPair(user, { deviceInfo = null, ipAddress = null, existingFamilyId = null } = {}) {
  const rawRefresh = crypto.randomBytes(48).toString('hex');
  const tokenHash = hashToken(rawRefresh);
  const familyId = existingFamilyId || uuidv4();
  const expiresAt = new Date(Date.now() + parseDurationMs(env.jwt.refreshExpiresIn));

  const created = await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash,
      familyId,
      deviceInfo,
      ipAddress,
      expiresAt,
    },
  });

  const fullUser = await formatUserForSession(user.id);
  const accessToken = signAccessToken(fullUser);

  return {
    accessToken,
    refreshToken: rawRefresh,
    refreshTokenRecordId: created.id,
    user: fullUser,
  };
}

async function formatUserForSession(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      phone: true,
      userType: true,
      isEmailVerified: true,
      isActive: true,
      preferredLanguage: true,
      roles: {
        include: {
          role: {
            include: {
              permissions: { include: { permission: true } },
            },
          },
        },
      },
      staffAssignments: {
        where: { isActive: true },
        include: { property: { select: { id: true, name: true, slug: true, code: true } } },
      },
      loyaltyAccount: {
        select: { pointsBalance: true, tier: true },
      },
    },
  });

  if (!user) throw new NotFoundError('User not found');

  const roles = user.roles.map((r) => r.role.name);
  const permissions = Array.from(
    new Set(user.roles.flatMap((r) => r.role.permissions.map((rp) => rp.permission.code)))
  );

  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    phone: user.phone,
    userType: user.userType,
    isEmailVerified: user.isEmailVerified,
    preferredLanguage: user.preferredLanguage,
    roles,
    permissions,
    assignedProperties: user.staffAssignments.map((sa) => sa.property).filter(Boolean),
    loyalty: user.loyaltyAccount,
  };
}

async function registerGuest({ email, password, firstName, lastName, phone, marketingConsent }, meta = {}) {
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    throw new ConflictError('An account with this email already exists');
  }

  const passwordHash = await bcrypt.hash(password, env.bcryptRounds);
  const guestRole = await prisma.role.findUnique({ where: { name: 'GUEST' } });
  if (!guestRole) {
    throw new Error('GUEST role is not initialized in database');
  }

  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        email,
        passwordHash,
        firstName,
        lastName,
        phone,
        userType: 'GUEST',
        isEmailVerified: false,
        isActive: true,
      },
    });

    await tx.userRole.create({
      data: { userId: created.id, roleId: guestRole.id },
    });

    await tx.loyaltyAccount.create({
      data: { userId: created.id, pointsBalance: 0, lifetimeEarned: 0, lifetimeRedeemed: 0, tier: 'SILVER' },
    });

    await tx.guestCommunicationPreference.create({
      data: {
        userId: created.id,
        emailEnabled: true,
        marketingEmailOptIn: Boolean(marketingConsent),
        marketingSmsOptIn: false,
        preferredChannel: 'EMAIL',
      },
    });

    return created;
  });

  await createAndDispatchOtp({
    userId: user.id,
    email: user.email,
    purpose: 'REGISTRATION',
    subject: 'Welcome to VELORA — Verify your email address',
  });

  await recordAuditLog({
    actorId: user.id,
    actorRole: 'GUEST',
    action: 'GUEST_REGISTERED',
    entityType: 'User',
    entityId: user.id,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return {
    userId: user.id,
    email: user.email,
    requiresOtpVerification: true,
    otpPurpose: 'REGISTRATION',
  };
}

async function verifyOtpAndAuthenticate({ email, code, purpose, deviceInfo }, meta = {}) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.isActive || user.deletedAt) {
    throw new UnauthorizedError('Invalid account');
  }

  await verifyOtpCode({ email, purpose, code });

  if (purpose === 'REGISTRATION' || purpose === 'NEW_DEVICE') {
    await prisma.user.update({
      where: { id: user.id },
      data: { isEmailVerified: true, lastLoginAt: new Date() },
    });
  } else if (purpose === 'STAFF_2FA') {
    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });
  }

  const session = await issueTokenPair(user, {
    deviceInfo: deviceInfo || meta.userAgent,
    ipAddress: meta.ipAddress,
  });

  await recordAuditLog({
    actorId: user.id,
    actorRole: session.user.roles[0],
    action: `AUTH_OTP_VERIFIED_${purpose}`,
    entityType: 'User',
    entityId: user.id,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return session;
}

async function loginGuest({ email, password, deviceInfo }, meta = {}) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.isActive || user.deletedAt) {
    throw new UnauthorizedError('Invalid email or password');
  }
  if (user.userType !== 'GUEST') {
    throw new ForbiddenError('Staff accounts must sign in through the staff portal');
  }

  const match = await bcrypt.compare(password, user.passwordHash);
  if (!match) {
    await recordAuditLog({
      actorId: user.id,
      actorRole: 'GUEST',
      action: 'AUTH_LOGIN_FAILED',
      entityType: 'User',
      entityId: user.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
    throw new UnauthorizedError('Invalid email or password');
  }

  if (!user.isEmailVerified) {
    await createAndDispatchOtp({
      userId: user.id,
      email: user.email,
      purpose: 'REGISTRATION',
      subject: 'VELORA — Verify your email address',
    });
    return {
      requiresOtpVerification: true,
      otpPurpose: 'REGISTRATION',
      email: user.email,
    };
  }

  // New-device check: if client passes an explicit deviceInfo and user has prior refresh tokens,
  // verify whether this deviceInfo has been seen before.
  if (deviceInfo) {
    const knownCount = await prisma.refreshToken.count({
      where: { userId: user.id },
    });
    if (knownCount > 0) {
      const seenDevice = await prisma.refreshToken.findFirst({
        where: { userId: user.id, deviceInfo },
      });
      if (!seenDevice) {
        await createAndDispatchOtp({
          userId: user.id,
          email: user.email,
          purpose: 'NEW_DEVICE',
          subject: 'VELORA Security — New Device Login Verification',
        });
        return {
          requiresOtpVerification: true,
          otpPurpose: 'NEW_DEVICE',
          email: user.email,
        };
      }
    }
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });

  const session = await issueTokenPair(user, {
    deviceInfo: deviceInfo || meta.userAgent,
    ipAddress: meta.ipAddress,
  });

  await recordAuditLog({
    actorId: user.id,
    actorRole: 'GUEST',
    action: 'GUEST_LOGIN_SUCCESS',
    entityType: 'User',
    entityId: user.id,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return session;
}

async function loginStaffStepOne({ email, password }, meta = {}) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.isActive || user.deletedAt) {
    throw new UnauthorizedError('Invalid staff credentials');
  }
  if (user.userType !== 'STAFF') {
    throw new ForbiddenError('Guest accounts cannot access the staff portal');
  }

  const match = await bcrypt.compare(password, user.passwordHash);
  if (!match) {
    await recordAuditLog({
      actorId: user.id,
      actorRole: 'STAFF',
      action: 'STAFF_LOGIN_FAILED',
      entityType: 'User',
      entityId: user.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
    throw new UnauthorizedError('Invalid staff credentials');
  }

  // Mandatory 2FA OTP for EVERY staff login
  await createAndDispatchOtp({
    userId: user.id,
    email: user.email,
    purpose: 'STAFF_2FA',
    subject: 'VELORA Staff Portal — Two-Factor Authentication Code',
  });

  await recordAuditLog({
    actorId: user.id,
    actorRole: 'STAFF',
    action: 'STAFF_2FA_CHALLENGED',
    entityType: 'User',
    entityId: user.id,
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return {
    requiresOtpVerification: true,
    otpPurpose: 'STAFF_2FA',
    email: user.email,
  };
}

async function rotateRefreshToken(rawRefreshToken, meta = {}) {
  if (!rawRefreshToken) {
    throw new UnauthorizedError('Refresh token missing');
  }

  const tokenHash = hashToken(rawRefreshToken);
  const existing = await prisma.refreshToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!existing) {
    throw new UnauthorizedError('Invalid refresh token');
  }

  // Token reuse detection: revoke entire token family immediately!
  if (existing.revokedAt) {
    await prisma.refreshToken.updateMany({
      where: { familyId: existing.familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    throw new UnauthorizedError('Refresh token reuse detected. Session revoked.', 'TOKEN_REUSE_DETECTED');
  }

  if (existing.expiresAt <= new Date()) {
    throw new UnauthorizedError('Refresh token expired');
  }

  if (!existing.user.isActive || existing.user.deletedAt) {
    throw new UnauthorizedError('User account is deactivated');
  }

  const next = await issueTokenPair(existing.user, {
    deviceInfo: existing.deviceInfo,
    ipAddress: meta.ipAddress,
    existingFamilyId: existing.familyId,
  });

  await prisma.refreshToken.update({
    where: { id: existing.id },
    data: {
      revokedAt: new Date(),
      replacedByTokenId: next.refreshTokenRecordId,
    },
  });

  return next;
}

async function logoutSession(rawRefreshToken, userId, meta = {}) {
  if (rawRefreshToken) {
    const tokenHash = hashToken(rawRefreshToken);
    const tokenRecord = await prisma.refreshToken.findUnique({ where: { tokenHash } });
    if (tokenRecord) {
      await prisma.refreshToken.updateMany({
        where: { familyId: tokenRecord.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
  }
  if (userId) {
    await recordAuditLog({
      actorId: userId,
      action: 'AUTH_LOGOUT',
      entityType: 'User',
      entityId: userId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
  }
}

async function acceptStaffInvitation({ token, password, phone }, meta = {}) {
  const tokenHash = hashToken(token);
  const invite = await prisma.staffInvitation.findUnique({
    where: { tokenHash },
    include: { role: true },
  });

  if (!invite || invite.revokedAt || invite.acceptedAt || invite.expiresAt <= new Date()) {
    throw new BadRequestError('Invitation token is invalid or expired');
  }

  const existingUser = await prisma.user.findUnique({ where: { email: invite.email } });
  if (existingUser) {
    throw new ConflictError('An account with this email already exists');
  }

  const passwordHash = await bcrypt.hash(password, env.bcryptRounds);

  const staffUser = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        email: invite.email,
        passwordHash,
        firstName: invite.firstName,
        lastName: invite.lastName,
        phone: phone || null,
        userType: 'STAFF',
        isEmailVerified: true,
        isActive: true,
      },
    });

    await tx.userRole.create({
      data: { userId: user.id, roleId: invite.roleId, assignedById: invite.invitedById },
    });

    for (let i = 0; i < invite.propertyIds.length; i++) {
      await tx.staffAssignment.create({
        data: {
          userId: user.id,
          propertyId: invite.propertyIds[i],
          isPrimary: i === 0,
          isActive: true,
        },
      });
    }

    await tx.staffInvitation.update({
      where: { id: invite.id },
      data: { acceptedAt: new Date() },
    });

    return user;
  });

  await recordAuditLog({
    actorId: staffUser.id,
    actorRole: invite.role.name,
    action: 'STAFF_INVITATION_ACCEPTED',
    entityType: 'User',
    entityId: staffUser.id,
    changes: { role: invite.role.name, propertyIds: invite.propertyIds },
    ipAddress: meta.ipAddress,
    userAgent: meta.userAgent,
  });

  return {
    id: staffUser.id,
    email: staffUser.email,
    role: invite.role.name,
  };
}

module.exports = {
  hashToken,
  createAndDispatchOtp,
  verifyOtpCode,
  registerGuest,
  verifyOtpAndAuthenticate,
  loginGuest,
  loginStaffStepOne,
  rotateRefreshToken,
  logoutSession,
  acceptStaffInvitation,
  formatUserForSession,
};
