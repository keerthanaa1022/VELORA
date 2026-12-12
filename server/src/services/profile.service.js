const bcrypt = require('bcryptjs');
const prisma = require('../config/prisma');
const authService = require('./auth.service');
const { recordAuditLog } = require('./audit.service');
const { UnauthorizedError, ConflictError, NotFoundError } = require('../utils/errors');

async function getProfile(userId) {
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
      preferredLanguage: true,
      createdAt: true,
      communicationPreference: true,
      loyaltyAccount: {
        include: {
          transactions: { orderBy: { createdAt: 'desc' }, take: 25 },
        },
      },
      deletionRequests: { orderBy: { requestedAt: 'desc' }, take: 5 },
    },
  });
  if (!user) throw new NotFoundError('Profile not found');
  return user;
}

async function updateBasicProfile(userId, { firstName, lastName, phone }) {
  const updated = await prisma.user.update({
    where: { id: userId },
    data: {
      ...(firstName !== undefined ? { firstName } : {}),
      ...(lastName !== undefined ? { lastName } : {}),
      ...(phone !== undefined ? { phone } : {}),
    },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      phone: true,
      isEmailVerified: true,
    },
  });

  await recordAuditLog({
    actorId: userId,
    action: 'PROFILE_UPDATED',
    entityType: 'User',
    entityId: userId,
    changes: { firstName, lastName, phone },
  });

  return updated;
}

async function requestEmailChange(userId, { currentPassword, newEmail }) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new NotFoundError('User not found');

  const passwordValid = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!passwordValid) {
    throw new UnauthorizedError('Current password verification failed');
  }

  const existing = await prisma.user.findUnique({ where: { email: newEmail } });
  if (existing) {
    throw new ConflictError('That email address is already registered');
  }

  await authService.createAndDispatchOtp({
    userId,
    email: newEmail,
    purpose: 'EMAIL_CHANGE',
    subject: 'VELORA — Confirm Your New Email Address',
  });

  return { newEmail, verificationSent: true };
}

async function confirmEmailChange(userId, { newEmail, code }) {
  await authService.verifyOtpCode({ email: newEmail, purpose: 'EMAIL_CHANGE', code });

  const existing = await prisma.user.findUnique({ where: { email: newEmail } });
  if (existing) {
    throw new ConflictError('Email is already in use');
  }

  const updated = await prisma.user.update({
    where: { id: userId },
    data: { email: newEmail, isEmailVerified: true },
    select: { id: true, email: true, firstName: true, lastName: true, isEmailVerified: true },
  });

  await recordAuditLog({
    actorId: userId,
    action: 'EMAIL_CHANGED',
    entityType: 'User',
    entityId: userId,
    changes: { newEmail },
  });

  return updated;
}

async function updateCommunicationPreferences(userId, prefs) {
  const updated = await prisma.guestCommunicationPreference.upsert({
    where: { userId },
    update: prefs,
    create: { userId, ...prefs },
  });

  await recordAuditLog({
    actorId: userId,
    action: 'COMMUNICATION_PREFERENCES_UPDATED',
    entityType: 'GuestCommunicationPreference',
    entityId: updated.id,
    changes: prefs,
  });

  return updated;
}

async function exportGuestData(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      phone: true,
      preferredLanguage: true,
      createdAt: true,
      communicationPreference: true,
      loyaltyAccount: { include: { transactions: true } },
      wishlists: { include: { property: { select: { name: true, city: true, slug: true } } } },
      bookingsAsGuest: {
        include: {
          property: { select: { name: true, city: true } },
          bookingRooms: { include: { roomType: { select: { displayName: true, category: true } } } },
          payments: {
            select: { amount: true, currency: true, status: true, paymentType: true, createdAt: true },
          },
        },
      },
      reviews: true,
      enquiriesSubmitted: true,
      complaintsSubmitted: true,
    },
  });

  if (!user) throw new NotFoundError('User not found');

  await recordAuditLog({
    actorId: userId,
    action: 'GUEST_DATA_EXPORTED',
    entityType: 'User',
    entityId: userId,
  });

  return {
    exportedAt: new Date().toISOString(),
    dataController: 'VELORA Hotels & Resorts',
    profile: user,
  };
}

async function requestAccountDeletion(userId, { reason }) {
  const anonymizedEmail = `deleted+${userId.slice(0, 8)}@anonymized.velora.invalid`;

  const deletionRecord = await prisma.$transaction(async (tx) => {
    const req = await tx.accountDeletionRequest.create({
      data: {
        userId,
        reason: reason || 'Guest requested account deletion',
        status: 'COMPLETED',
        processedAt: new Date(),
      },
    });

    // Anonymize PII while retaining financial & booking ledger integrity
    await tx.user.update({
      where: { id: userId },
      data: {
        email: anonymizedEmail,
        firstName: 'Deleted',
        lastName: 'Guest',
        phone: null,
        isActive: false,
        deletedAt: new Date(),
      },
    });

    await tx.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    await tx.wishlist.deleteMany({ where: { userId } });

    return req;
  });

  await recordAuditLog({
    actorId: userId,
    action: 'ACCOUNT_DELETION_COMPLETED',
    entityType: 'AccountDeletionRequest',
    entityId: deletionRecord.id,
    changes: { piiAnonymized: true, financialRecordsRetained: true },
  });

  return deletionRecord;
}

module.exports = {
  getProfile,
  updateBasicProfile,
  requestEmailChange,
  confirmEmailChange,
  updateCommunicationPreferences,
  exportGuestData,
  requestAccountDeletion,
};
