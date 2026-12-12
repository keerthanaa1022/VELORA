const { v4: uuidv4 } = require('uuid');
const prisma = require('../config/prisma');
const env = require('../config/env');
const razorpayAdapter = require('../integrations/razorpay.adapter');
const { queueAndSendNotification } = require('./notification.service');
const { reconcileLoyaltyOnRefund, creditPointsForCompletedStay } = require('./loyalty.service');
const { getRoomTypeAvailability } = require('./property.service');
const { recordAuditLog } = require('./audit.service');
const { toDecimal, roundMoney, addMoney, subMoney, percentOf } = require('../utils/money');
const { BadRequestError, ConflictError, NotFoundError, ForbiddenError } = require('../utils/errors');

function toMinorUnits(amount) {
  return Math.round(toDecimal(amount).times(100).toNumber());
}

async function createPaymentOrder({
  bookingId,
  userId,
  paymentType,
  method,
  idempotencyKey = null,
}) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: { property: true },
  });

  if (!booking) throw new NotFoundError('Booking not found');
  if (booking.guestId !== userId) throw new ForbiddenError('Not authorized to pay for this booking');
  if (['CANCELLED', 'NO_SHOW'].includes(booking.status)) {
    throw new BadRequestError(`Cannot pay for a ${booking.status} booking`);
  }

  if (method === 'INTERNATIONAL_CARD' && booking.currency === 'INR' && !razorpayAdapter.isLiveConfigured()) {
    // Documented sandbox behavior: international cards require live Razorpay multi-currency enablement in production
  }

  const total = toDecimal(booking.totalAmount);
  const paid = toDecimal(booking.paidAmount);
  const outstanding = subMoney(total, paid);

  if (outstanding.lte(0)) {
    throw new BadRequestError('Booking is already paid in full');
  }

  let payableAmount;
  if (paymentType === 'ADVANCE_25') {
    if (paid.gt(0)) {
      throw new BadRequestError('Advance has already been paid; use BALANCE_75 or FULL');
    }
    payableAmount = percentOf(total, 25);
  } else if (paymentType === 'BALANCE_75' || paymentType === 'FULL') {
    payableAmount = outstanding;
  } else {
    throw new BadRequestError('Invalid paymentType');
  }

  if (payableAmount.gt(outstanding)) {
    throw new BadRequestError('Payment amount cannot exceed outstanding booking balance');
  }

  const idemKey = idempotencyKey || `ord-${bookingId}-${paymentType}-${uuidv4()}`;
  const existing = await prisma.payment.findUnique({ where: { idempotencyKey: idemKey } });
  if (existing) {
    return {
      payment: existing,
      gatewayOrder: {
        mode: existing.gateway === 'SANDBOX' ? 'sandbox' : 'razorpay',
        keyId: existing.gateway === 'SANDBOX' ? 'rzp_test_velora_sandbox' : env.razorpay.keyId,
        orderId: existing.gatewayOrderId,
        amount: toMinorUnits(existing.amount),
        currency: existing.currency,
      },
    };
  }

  const order = await razorpayAdapter.createOrder({
    amountMinorUnits: toMinorUnits(payableAmount),
    currency: booking.currency,
    receipt: booking.bookingReference,
    notes: {
      bookingId: booking.id,
      bookingReference: booking.bookingReference,
      propertyCode: booking.property.code,
    },
  });

  const reportingInr =
    booking.currency === 'USD'
      ? roundMoney(payableAmount.times(booking.exchangeRate))
      : roundMoney(payableAmount);

  const payment = await prisma.payment.create({
    data: {
      bookingId: booking.id,
      userId,
      idempotencyKey: idemKey,
      gateway: order.gateway,
      gatewayOrderId: order.orderId,
      method: method || null,
      currency: booking.currency,
      amount: roundMoney(payableAmount),
      exchangeRate: booking.exchangeRate,
      reportingAmountInr: reportingInr,
      paymentType,
      status: 'CREATED',
      metadataJson: { mode: order.mode },
    },
  });

  return {
    payment,
    gatewayOrder: order,
  };
}

async function verifyAndCapturePayment({
  paymentId,
  gatewayOrderId,
  gatewayPaymentId,
  gatewaySignature,
  method = null,
  actorId,
}) {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    include: {
      booking: { include: { bookingRooms: true, property: true } },
    },
  });

  if (!payment) throw new NotFoundError('Payment record not found');
  if (payment.userId !== actorId) throw new ForbiddenError();

  // Idempotent return if already captured
  if (payment.status === 'CAPTURED') {
    return { payment, booking: payment.booking, alreadyCaptured: true };
  }

  if (payment.gatewayOrderId !== gatewayOrderId) {
    throw new BadRequestError('Order ID mismatch');
  }

  // Strictly verify cryptographic HMAC signature (never pretend payment succeeded!)
  const signatureValid = razorpayAdapter.verifyPaymentSignature({
    orderId: gatewayOrderId,
    paymentId: gatewayPaymentId,
    signature: gatewaySignature,
  });

  if (!signatureValid) {
    await prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: 'FAILED',
        failureReason: 'Invalid payment gateway signature',
      },
    });
    await queueAndSendNotification({
      userId: payment.userId,
      bookingId: payment.bookingId,
      eventType: 'PAYMENT_FAILURE',
      subject: `Payment Verification Failed — ${payment.booking.bookingReference}`,
      body: 'We could not verify your payment signature. No confirmation was issued; please retry during your hold window.',
    });
    throw new BadRequestError('Payment signature verification failed', null, 'INVALID_PAYMENT_SIGNATURE');
  }

  // Check if booking was cancelled/expired before capture (late payment reconciliation)
  const booking = payment.booking;
  if (booking.status === 'CANCELLED') {
    return handleLatePaymentReconciliation({
      payment,
      gatewayPaymentId,
      reason: 'Late payment received after booking cancellation',
    });
  }

  const updated = await prisma.$transaction(async (tx) => {
    const newPaidAmount = addMoney(booking.paidAmount, payment.amount);
    const total = toDecimal(booking.totalAmount);

    if (newPaidAmount.gt(total)) {
      throw new ConflictError('Captured payment would exceed booking total amount');
    }

    const updatedPayment = await tx.payment.update({
      where: { id: payment.id },
      data: {
        gatewayPaymentId,
        method: method || payment.method || 'CARD',
        status: 'CAPTURED',
        capturedAt: new Date(),
      },
    });

    const newPaymentStatus = newPaidAmount.gte(total) ? 'PAID' : 'PARTIALLY_PAID';
    const newBookingStatus = booking.status === 'PENDING_PAYMENT' ? 'CONFIRMED' : booking.status;

    const updatedBooking = await tx.booking.update({
      where: { id: booking.id },
      data: {
        paidAmount: roundMoney(newPaidAmount),
        paymentStatus: newPaymentStatus,
        status: newBookingStatus,
      },
    });

    await recordAuditLog({
      actorId,
      action: 'PAYMENT_CAPTURED',
      entityType: 'Payment',
      entityId: updatedPayment.id,
      propertyId: booking.propertyId,
      changes: {
        bookingReference: booking.bookingReference,
        amount: roundMoney(payment.amount),
        currency: payment.currency,
        gatewayPaymentId,
      },
      tx,
    });

    if (updatedBooking.status === 'CHECKED_OUT' && updatedBooking.paymentStatus === 'PAID') {
      await creditPointsForCompletedStay(updatedBooking.id, tx);
    }

    return { payment: updatedPayment, booking: updatedBooking };
  });

  // Safe notifications (failure never rolls back payment/booking)
  await queueAndSendNotification({
    userId: booking.guestId,
    bookingId: booking.id,
    eventType: 'PAYMENT_SUCCESS',
    subject: `Payment Receipt — ${booking.bookingReference}`,
    body: `Payment of ${payment.currency} ${payment.amount} received for ${booking.property.name}.`,
  });

  if (updated.booking.status === 'CONFIRMED' && booking.status === 'PENDING_PAYMENT') {
    await queueAndSendNotification({
      userId: booking.guestId,
      bookingId: booking.id,
      eventType: 'BOOKING_CONFIRMATION',
      subject: `Booking Confirmed — ${booking.bookingReference} at ${booking.property.name}`,
      body: `Your reservation ${booking.bookingReference} is confirmed. Check-in: 2:00 PM on ${booking.checkInDate
        .toISOString()
        .slice(0, 10)}.`,
    });
  }

  return updated;
}

async function handleLatePaymentReconciliation({ payment, gatewayPaymentId, reason }) {
  const booking = payment.booking;

  // Check if inventory can still be secured
  let canReconfirm = false;
  if (booking.bookingRooms.length > 0 && booking.status !== 'CANCELLED') {
    const br = booking.bookingRooms[0];
    const avail = await getRoomTypeAvailability({
      propertyId: booking.propertyId,
      roomTypeId: br.roomTypeId,
      checkInDate: booking.checkInDate,
      checkOutDate: booking.checkOutDate,
    });
    canReconfirm = avail.availableCount >= booking.bookingRooms.length;
  }

  if (!canReconfirm) {
    // Initiate automatic refund workflow because inventory could not be secured
    const refund = await prisma.$transaction(async (tx) => {
      const cap = await tx.payment.update({
        where: { id: payment.id },
        data: {
          gatewayPaymentId,
          status: 'REFUNDED',
          capturedAt: new Date(),
        },
      });
      const r = await tx.refund.create({
        data: {
          paymentId: cap.id,
          bookingId: booking.id,
          idempotencyKey: `late-reconcile-${cap.id}`,
          currency: cap.currency,
          amount: cap.amount,
          reportingAmountInr: cap.reportingAmountInr,
          reason: `${reason} — inventory unavailable; auto-refund initiated`,
          status: 'INITIATED',
          expectedByDate: new Date(Date.now() + 3 * 86400000),
        },
      });
      await recordAuditLog({
        actorRole: 'SYSTEM',
        action: 'LATE_PAYMENT_AUTO_REFUND',
        entityType: 'Refund',
        entityId: r.id,
        propertyId: booking.propertyId,
        changes: { paymentId: cap.id, amount: Number(cap.amount), reason },
        tx,
      });
      return r;
    });

    await queueAndSendNotification({
      userId: booking.guestId,
      bookingId: booking.id,
      eventType: 'REFUND_UPDATE',
      subject: `Late Payment Refund Initiated — ${booking.bookingReference}`,
      body: `A late payment was received after rooms were released. A full refund of ${payment.currency} ${payment.amount} has been initiated within 3 business days.`,
    });

    return { reconciled: true, refunded: true, refund };
  }

  return { reconciled: true, refunded: false };
}

async function processWebhook({ rawBody, signature, payload }) {
  const signatureValid = razorpayAdapter.verifyWebhookSignature(rawBody, signature);
  const eventId = payload?.event_id || payload?.id || `evt-${Date.now()}`;
  const eventType = payload?.event || 'unknown';

  if (!signatureValid) {
    await prisma.paymentWebhookEvent.create({
      data: {
        gateway: 'RAZORPAY',
        eventId: `invalid-${eventId}-${uuidv4().slice(0, 6)}`,
        eventType,
        signatureValid: false,
        payloadJson: payload || {},
        processingStatus: 'FAILED',
        errorMessage: 'Invalid webhook HMAC signature',
      },
    });
    throw new BadRequestError('Invalid webhook signature', null, 'INVALID_WEBHOOK_SIGNATURE');
  }

  // Idempotency: ignore duplicate webhook events
  const existingEvent = await prisma.paymentWebhookEvent.findUnique({ where: { eventId } });
  if (existingEvent) {
    return { status: 'IGNORED_DUPLICATE', eventId };
  }

  const webhookRow = await prisma.paymentWebhookEvent.create({
    data: {
      gateway: 'RAZORPAY',
      eventId,
      eventType,
      signatureValid: true,
      payloadJson: payload,
      processingStatus: 'RECEIVED',
    },
  });

  try {
    const entity = payload?.payload?.payment?.entity;
    const orderId = entity?.order_id;
    const gatewayPaymentId = entity?.id;

    if (orderId) {
      const payment = await prisma.payment.findUnique({
        where: { gatewayOrderId: orderId },
        include: { booking: { include: { bookingRooms: true, property: true } } },
      });

      if (payment) {
        if (eventType === 'payment.captured' && payment.status !== 'CAPTURED') {
          if (payment.booking.status === 'CANCELLED') {
            await handleLatePaymentReconciliation({
              payment,
              gatewayPaymentId,
              reason: 'Late payment webhook received for cancelled booking',
            });
            await prisma.paymentWebhookEvent.update({
              where: { id: webhookRow.id },
              data: { processingStatus: 'RECONCILIATION_REFUND', processedAt: new Date() },
            });
            return { status: 'RECONCILIATION_REFUND', eventId };
          }

          await prisma.$transaction(async (tx) => {
            const newPaid = addMoney(payment.booking.paidAmount, payment.amount);
            const total = toDecimal(payment.booking.totalAmount);
            await tx.payment.update({
              where: { id: payment.id },
              data: { gatewayPaymentId, status: 'CAPTURED', capturedAt: new Date() },
            });
            await tx.booking.update({
              where: { id: payment.bookingId },
              data: {
                paidAmount: roundMoney(newPaid),
                paymentStatus: newPaid.gte(total) ? 'PAID' : 'PARTIALLY_PAID',
                status: payment.booking.status === 'PENDING_PAYMENT' ? 'CONFIRMED' : payment.booking.status,
              },
            });
          });
        } else if (eventType === 'payment.failed' && payment.status === 'CREATED') {
          await prisma.payment.update({
            where: { id: payment.id },
            data: { status: 'FAILED', failureReason: entity?.error_description || 'Gateway failure' },
          });
        }
      }
    }

    await prisma.paymentWebhookEvent.update({
      where: { id: webhookRow.id },
      data: { processingStatus: 'PROCESSED', processedAt: new Date() },
    });
    return { status: 'PROCESSED', eventId };
  } catch (err) {
    await prisma.paymentWebhookEvent.update({
      where: { id: webhookRow.id },
      data: { processingStatus: 'FAILED', errorMessage: err.message },
    });
    throw err;
  }
}

async function processManualRefund({ paymentId, amount, reason, staffId }) {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    include: {
      refunds: true,
      booking: true,
    },
  });

  if (!payment) throw new NotFoundError('Payment not found');
  if (!['CAPTURED', 'PARTIALLY_REFUNDED'].includes(payment.status)) {
    throw new BadRequestError(`Payment in ${payment.status} status cannot be refunded`);
  }

  const alreadyRefunded = payment.refunds
    .filter((r) => r.status !== 'FAILED')
    .reduce((acc, r) => acc.plus(toDecimal(r.amount)), toDecimal(0));

  const maxRefundable = subMoney(payment.amount, alreadyRefunded);
  const reqAmount = toDecimal(amount);

  if (reqAmount.lte(0)) throw new BadRequestError('Refund amount must be positive');
  if (reqAmount.gt(maxRefundable)) {
    throw new BadRequestError(
      `Refund (${reqAmount}) exceeds remaining captured refundable amount (${maxRefundable})`
    );
  }

  const gatewayRes = await razorpayAdapter.createRefund({
    paymentId: payment.gatewayPaymentId || payment.id,
    amountMinorUnits: toMinorUnits(reqAmount),
    notes: { reason, bookingId: payment.bookingId },
  });

  const reportingInr =
    payment.currency === 'USD'
      ? roundMoney(reqAmount.times(payment.exchangeRate))
      : roundMoney(reqAmount);

  const refund = await prisma.$transaction(async (tx) => {
    const created = await tx.refund.create({
      data: {
        paymentId: payment.id,
        bookingId: payment.bookingId,
        idempotencyKey: `manual-refund-${payment.id}-${uuidv4()}`,
        gatewayRefundId: gatewayRes.gatewayRefundId,
        currency: payment.currency,
        amount: roundMoney(reqAmount),
        reportingAmountInr: reportingInr,
        reason,
        status: gatewayRes.status,
        initiatedById: staffId,
        expectedByDate: new Date(Date.now() + 3 * 86400000),
      },
    });

    const totalRefundedNow = addMoney(alreadyRefunded, reqAmount);
    const isFullRefund = totalRefundedNow.gte(payment.amount);

    await tx.payment.update({
      where: { id: payment.id },
      data: { status: isFullRefund ? 'REFUNDED' : 'PARTIALLY_REFUNDED' },
    });

    const remainingPaid = subMoney(payment.booking.paidAmount, reqAmount);
    await tx.booking.update({
      where: { id: payment.bookingId },
      data: {
        paidAmount: remainingPaid.gt(0) ? roundMoney(remainingPaid) : 0,
        paymentStatus: remainingPaid.lte(0) ? 'REFUNDED' : 'PARTIALLY_REFUNDED',
      },
    });

    await reconcileLoyaltyOnRefund({
      bookingId: payment.bookingId,
      refundId: created.id,
      restoreRedeemed: isFullRefund,
      tx,
    });

    await recordAuditLog({
      actorId: staffId,
      actorRole: 'FINANCE',
      action: 'REFUND_INITIATED',
      entityType: 'Refund',
      entityId: created.id,
      propertyId: payment.booking.propertyId,
      changes: { paymentId: payment.id, amount: roundMoney(reqAmount), reason },
      tx,
    });

    return created;
  });

  await queueAndSendNotification({
    userId: payment.booking.guestId,
    bookingId: payment.bookingId,
    eventType: 'REFUND_UPDATE',
    subject: `Refund Initiated — ${payment.booking.bookingReference}`,
    body: `A refund of ${payment.currency} ${roundMoney(reqAmount)} has been initiated for ${payment.booking.bookingReference} and will be credited within 3 business days (subject to bank processing).`,
  });

  return refund;
}

module.exports = {
  createPaymentOrder,
  verifyAndCapturePayment,
  processWebhook,
  processManualRefund,
};
