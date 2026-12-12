const prisma = require('../config/prisma');
const { sendEmail } = require('../integrations/email.adapter');
const { sendSms, sendWhatsApp } = require('../integrations/smsWhatsapp.adapter');
const logger = require('../config/logger');

const MAX_RETRIES = 3;

async function dispatchToChannel({ channel, user, subject, body, meta }) {
  if (channel === 'EMAIL') {
    if (!user?.email) throw new Error('User email missing');
    return sendEmail({
      to: user.email,
      subject,
      text: body,
      meta,
    });
  }
  if (channel === 'SMS') {
    if (!user?.phone) throw new Error('User phone missing for SMS');
    return sendSms({ to: user.phone, message: `${subject}: ${body}` });
  }
  if (channel === 'WHATSAPP') {
    if (!user?.phone) throw new Error('User phone missing for WhatsApp');
    return sendWhatsApp({ to: user.phone, message: `*${subject}*\n${body}` });
  }
  throw new Error(`Unsupported notification channel: ${channel}`);
}

async function queueAndSendNotification({
  userId,
  bookingId = null,
  eventType,
  subject,
  body,
  preferredChannel = null,
  meta = {},
}) {
  try {
    const user = userId
      ? await prisma.user.findUnique({
          where: { id: userId },
          include: { communicationPreference: true },
        })
      : null;

    const prefs = user?.communicationPreference;
    const channel = preferredChannel || prefs?.preferredChannel || 'EMAIL';

    const notification = await prisma.notification.create({
      data: {
        userId,
        bookingId,
        eventType,
        subject,
        body,
        preferredChannel: channel,
        status: 'QUEUED',
      },
    });

    const channelsToTry = [channel];
    if (channel !== 'EMAIL' && (prefs?.emailEnabled ?? true)) {
      channelsToTry.push('EMAIL');
    }

    let delivered = false;
    let attemptNum = 0;

    for (const ch of channelsToTry) {
      attemptNum += 1;
      try {
        const res = await dispatchToChannel({ channel: ch, user, subject, body, meta });
        await prisma.notificationDeliveryAttempt.create({
          data: {
            notificationId: notification.id,
            channel: ch,
            provider: res.provider,
            attemptNumber: attemptNum,
            status: 'SUCCESS',
            providerMessageId: res.messageId,
          },
        });
        await prisma.notification.update({
          where: { id: notification.id },
          data: { status: 'SENT' },
        });
        delivered = true;
        break;
      } catch (err) {
        await prisma.notificationDeliveryAttempt.create({
          data: {
            notificationId: notification.id,
            channel: ch,
            provider: ch,
            attemptNumber: attemptNum,
            status: 'FAILED',
            errorMessage: err.message,
          },
        });
      }
    }

    if (!delivered) {
      await prisma.notification.update({
        where: { id: notification.id },
        data: {
          status: 'FAILED',
          retryCount: 1,
          nextRetryAt: new Date(Date.now() + 5 * 60 * 1000),
        },
      });
    }

    return notification;
  } catch (err) {
    // CRITICAL REQUIREMENT: Notification failure must NEVER undo successful bookings or payments!
    logger.error('Notification dispatch failed safely without rolling back business transaction', {
      eventType,
      userId,
      error: err.message,
    });
    return null;
  }
}

async function processPendingNotificationRetries() {
  const due = await prisma.notification.findMany({
    where: {
      status: 'FAILED',
      retryCount: { lt: MAX_RETRIES },
      nextRetryAt: { lte: new Date() },
    },
    include: {
      user: { include: { communicationPreference: true } },
    },
    take: 50,
  });

  let retried = 0;
  for (const notif of due) {
    retried += 1;
    const nextAttempt = notif.retryCount + 1;
    try {
      const res = await dispatchToChannel({
        channel: notif.preferredChannel,
        user: notif.user,
        subject: notif.subject,
        body: notif.body,
      });
      await prisma.notificationDeliveryAttempt.create({
        data: {
          notificationId: notif.id,
          channel: notif.preferredChannel,
          provider: res.provider,
          attemptNumber: nextAttempt,
          status: 'SUCCESS',
          providerMessageId: res.messageId,
        },
      });
      await prisma.notification.update({
        where: { id: notif.id },
        data: { status: 'SENT', retryCount: nextAttempt, nextRetryAt: null },
      });
    } catch (err) {
      await prisma.notificationDeliveryAttempt.create({
        data: {
          notificationId: notif.id,
          channel: notif.preferredChannel,
          provider: notif.preferredChannel,
          attemptNumber: nextAttempt,
          status: 'FAILED',
          errorMessage: err.message,
        },
      });
      await prisma.notification.update({
        where: { id: notif.id },
        data: {
          retryCount: nextAttempt,
          nextRetryAt: nextAttempt < MAX_RETRIES ? new Date(Date.now() + nextAttempt * 10 * 60 * 1000) : null,
        },
      });
    }
  }
  return retried;
}

module.exports = {
  queueAndSendNotification,
  processPendingNotificationRetries,
};
