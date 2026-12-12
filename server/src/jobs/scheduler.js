const cron = require('node-cron');
const prisma = require('../config/prisma');
const { releaseExpiredHolds } = require('../services/booking.service');
const { expireStaleWaitlistOffers } = require('../services/waitlist.service');
const { processPendingNotificationRetries, queueAndSendNotification } = require('../services/notification.service');
const logger = require('../config/logger');

async function sendUpcomingCheckInAndOutReminders() {
  const tomorrow = new Date(Date.now() + 24 * 3600000);
  const targetDateStr = tomorrow.toISOString().slice(0, 10);
  const targetDate = new Date(`${targetDateStr}T00:00:00.000Z`);

  const checkIns = await prisma.booking.findMany({
    where: { status: 'CONFIRMED', checkInDate: targetDate },
    include: { property: { select: { name: true } } },
  });

  for (const b of checkIns) {
    const alreadySent = await prisma.notification.findFirst({
      where: { bookingId: b.id, eventType: 'CHECK_IN_REMINDER' },
    });
    if (!alreadySent) {
      await queueAndSendNotification({
        userId: b.guestId,
        bookingId: b.id,
        eventType: 'CHECK_IN_REMINDER',
        subject: `24-Hour Check-In Reminder — ${b.property.name}`,
        body: `We look forward to welcoming you tomorrow (${targetDateStr}) at ${b.property.name}. Check-in opens at 2:00 PM; reception is available 24/7.`,
      });
    }
  }

  const checkOuts = await prisma.booking.findMany({
    where: { status: 'CHECKED_IN', checkOutDate: targetDate },
    include: { property: { select: { name: true } } },
  });

  for (const b of checkOuts) {
    const alreadySent = await prisma.notification.findFirst({
      where: { bookingId: b.id, eventType: 'CHECK_OUT_REMINDER' },
    });
    if (!alreadySent) {
      await queueAndSendNotification({
        userId: b.guestId,
        bookingId: b.id,
        eventType: 'CHECK_OUT_REMINDER',
        subject: `24-Hour Checkout Reminder — ${b.property.name}`,
        body: `Standard checkout for reservation ${b.bookingReference} is tomorrow (${targetDateStr}) at 11:00 AM. Late checkout requests may be arranged with reception.`,
      });
    }
  }
}

function startScheduler() {
  cron.schedule('* * * * *', async () => {
    try {
      await releaseExpiredHolds();
    } catch (err) {
      logger.error('Hold release job error', { error: err.message });
    }
  });

  cron.schedule('*/5 * * * *', async () => {
    try {
      await expireStaleWaitlistOffers();
      await processPendingNotificationRetries();
    } catch (err) {
      logger.error('Waitlist/notification job error', { error: err.message });
    }
  });

  cron.schedule('0 * * * *', async () => {
    try {
      await sendUpcomingCheckInAndOutReminders();
    } catch (err) {
      logger.error('Check-in/out reminder job error', { error: err.message });
    }
  });

  logger.info('Background jobs scheduler initialized');
}

module.exports = {
  startScheduler,
  sendUpcomingCheckInAndOutReminders,
};
