const prisma = require('../config/prisma');
const { getRoomTypeAvailability, parseDateOnly } = require('./property.service');
const { queueAndSendNotification } = require('./notification.service');
const { BadRequestError, NotFoundError } = require('../utils/errors');

const WAITLIST_OFFER_WINDOW_MINUTES = 120; // Configurable 2-hour booking opportunity window

async function joinWaitlist({ userId, propertyId, roomTypeId, checkIn, checkOut, roomsRequested = 1, adultsCount = 1, childrenCount = 0 }) {
  const checkInDate = parseDateOnly(checkIn);
  const checkOutDate = parseDateOnly(checkOut);
  const nights = Math.round((checkOutDate - checkInDate) / 86400000);
  if (nights < 1 || nights > 30) {
    throw new BadRequestError('Stay must be 1 to 30 nights');
  }
  if (adultsCount < 1) {
    throw new BadRequestError('At least one adult is required');
  }

  const existing = await prisma.waitlist.findFirst({
    where: {
      userId,
      propertyId,
      roomTypeId,
      checkInDate,
      checkOutDate,
      status: { in: ['WAITING', 'NOTIFIED'] },
    },
  });
  if (existing) {
    throw new BadRequestError('You are already on the waitlist for these dates and room category');
  }

  const lastInQueue = await prisma.waitlist.findFirst({
    where: { propertyId, roomTypeId },
    orderBy: { queuePosition: 'desc' },
    select: { queuePosition: true },
  });

  const entry = await prisma.waitlist.create({
    data: {
      userId,
      propertyId,
      roomTypeId,
      checkInDate,
      checkOutDate,
      roomsRequested,
      adultsCount,
      childrenCount,
      status: 'WAITING',
      queuePosition: (lastInQueue?.queuePosition || 0) + 1,
    },
    include: {
      property: { select: { name: true, city: true } },
      roomType: { select: { displayName: true, category: true } },
    },
  });

  return entry;
}

async function notifyNextWaitlistGuest({ propertyId, roomTypeId, checkInDate, checkOutDate }) {
  const candidates = await prisma.waitlist.findMany({
    where: {
      propertyId,
      roomTypeId,
      status: 'WAITING',
      checkInDate: { lte: checkOutDate },
      checkOutDate: { gte: checkInDate },
    },
    orderBy: [{ queuePosition: 'asc' }, { createdAt: 'asc' }],
    include: {
      property: { select: { name: true } },
      roomType: { select: { displayName: true } },
    },
  });

  for (const candidate of candidates) {
    const avail = await getRoomTypeAvailability({
      propertyId,
      roomTypeId,
      checkInDate: candidate.checkInDate,
      checkOutDate: candidate.checkOutDate,
    });
    if (avail.availableCount >= candidate.roomsRequested) {
      const now = new Date();
      const offerExpiresAt = new Date(now.getTime() + WAITLIST_OFFER_WINDOW_MINUTES * 60 * 1000);

      await prisma.waitlist.update({
        where: { id: candidate.id },
        data: { status: 'NOTIFIED', notifiedAt: now, offerExpiresAt },
      });

      await prisma.waitlistNotificationHistory.create({
        data: {
          waitlistId: candidate.id,
          notifiedAt: now,
          offerExpiresAt,
          channel: 'EMAIL',
          outcome: 'SENT',
        },
      });

      await queueAndSendNotification({
        userId: candidate.userId,
        eventType: 'WAITLIST_AVAILABILITY',
        subject: `Room Available at ${candidate.property.name} — Book within ${WAITLIST_OFFER_WINDOW_MINUTES / 60} hours`,
        body: `Good news! ${candidate.roomType.displayName} is now available for ${candidate.checkInDate
          .toISOString()
          .slice(0, 10)} to ${candidate.checkOutDate
          .toISOString()
          .slice(0, 10)}. Please complete your reservation before ${offerExpiresAt.toISOString()}.`,
      });

      return candidate;
    }
  }
  return null;
}

async function expireStaleWaitlistOffers() {
  const expired = await prisma.waitlist.findMany({
    where: {
      status: 'NOTIFIED',
      offerExpiresAt: { lte: new Date() },
    },
  });

  for (const item of expired) {
    await prisma.waitlist.update({
      where: { id: item.id },
      data: { status: 'EXPIRED' },
    });
    await prisma.waitlistNotificationHistory.create({
      data: {
        waitlistId: item.id,
        notifiedAt: item.notifiedAt || new Date(),
        offerExpiresAt: item.offerExpiresAt || new Date(),
        channel: 'EMAIL',
        outcome: 'EXPIRED',
      },
    });
    await notifyNextWaitlistGuest({
      propertyId: item.propertyId,
      roomTypeId: item.roomTypeId,
      checkInDate: item.checkInDate,
      checkOutDate: item.checkOutDate,
    });
  }
  return expired.length;
}

async function cancelWaitlistEntry(waitlistId, userId) {
  const entry = await prisma.waitlist.findUnique({ where: { id: waitlistId } });
  if (!entry || entry.userId !== userId) {
    throw new NotFoundError('Waitlist entry not found');
  }
  return prisma.waitlist.update({
    where: { id: waitlistId },
    data: { status: 'CANCELLED' },
  });
}

module.exports = {
  WAITLIST_OFFER_WINDOW_MINUTES,
  joinWaitlist,
  notifyNextWaitlistGuest,
  expireStaleWaitlistOffers,
  cancelWaitlistEntry,
};
