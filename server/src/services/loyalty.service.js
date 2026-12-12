const prisma = require('../config/prisma');
const { toDecimal, roundMoney, subMoney } = require('../utils/money');
const { BadRequestError } = require('../utils/errors');

function computeTier(lifetimeEarned) {
  if (lifetimeEarned >= 10000) return 'PLATINUM';
  if (lifetimeEarned >= 1500) return 'GOLD';
  return 'SILVER';
}

async function getOrCreateLoyaltyAccount(userId, tx = null) {
  const db = tx || prisma;
  return db.loyaltyAccount.upsert({
    where: { userId },
    update: {},
    create: { userId, pointsBalance: 0, lifetimeEarned: 0, lifetimeRedeemed: 0, tier: 'SILVER' },
  });
}

/**
 * Redeem points atomically during booking creation. Idempotent per bookingId.
 */
async function redeemPointsForBooking({ userId, bookingId, bookingReference, points, tx }) {
  if (!points || points <= 0) return null;
  const idempotencyKey = `redeem-${bookingId}`;
  const existing = await tx.loyaltyTransaction.findUnique({ where: { idempotencyKey } });
  if (existing) return existing;

  const account = await getOrCreateLoyaltyAccount(userId, tx);
  if (account.pointsBalance < points) {
    throw new BadRequestError('Insufficient loyalty points balance');
  }

  await tx.loyaltyAccount.update({
    where: { id: account.id },
    data: {
      pointsBalance: { decrement: points },
      lifetimeRedeemed: { increment: points },
    },
  });

  return tx.loyaltyTransaction.create({
    data: {
      loyaltyAccountId: account.id,
      bookingId,
      type: 'REDEEM',
      points: -points,
      idempotencyKey,
      description: `Redeemed ${points} VELORA Rewards points for booking ${bookingReference}`,
    },
  });
}

/**
 * Credit points ONLY after completed stay (CHECKED_OUT) and settled payment (PAID).
 * 1 point for every ₹200 of eligible spending (excludes taxes & refunded amounts).
 */
async function creditPointsForCompletedStay(bookingId, tx = null) {
  const db = tx || prisma;
  const booking = await db.booking.findUnique({
    where: { id: bookingId },
    include: { refunds: true },
  });

  if (!booking) return null;

  const isSettled =
    booking.paymentStatus === 'PAID' ||
    (booking.paymentStatus === 'PARTIALLY_REFUNDED' &&
      toDecimal(booking.paidAmount).gte(toDecimal(booking.totalAmount)));

  if (booking.status !== 'CHECKED_OUT' || !isSettled) {
    return null;
  }

  const idempotencyKey = `earn-${booking.id}`;
  const existing = await db.loyaltyTransaction.findUnique({ where: { idempotencyKey } });
  if (existing) return existing;

  // Eligible spending in INR = (roomSubtotal + extraGuestCharges - couponDiscount - loyaltyDiscount) in INR, minus any refunds
  const rate = toDecimal(booking.exchangeRate || 1);
  const preTaxSubtotal = subMoney(
    toDecimal(booking.roomSubtotal).plus(booking.extraGuestCharges),
    toDecimal(booking.couponDiscount).plus(booking.loyaltyDiscount)
  );
  const preTaxInr = booking.currency === 'USD' ? preTaxSubtotal.times(rate) : preTaxSubtotal;
  const totalRefundedInr = (booking.refunds || [])
    .filter((r) => r.status !== 'FAILED')
    .reduce((acc, r) => acc.plus(toDecimal(r.reportingAmountInr)), toDecimal(0));

  const eligibleInr = preTaxInr.minus(totalRefundedInr);
  if (eligibleInr.lte(0)) return null;

  const pointsEarned = Math.floor(roundMoney(eligibleInr) / 200);
  if (pointsEarned <= 0) return null;

  const account = await getOrCreateLoyaltyAccount(booking.guestId, db);
  const newLifetimeEarned = account.lifetimeEarned + pointsEarned;

  await db.loyaltyAccount.update({
    where: { id: account.id },
    data: {
      pointsBalance: { increment: pointsEarned },
      lifetimeEarned: newLifetimeEarned,
      tier: computeTier(newLifetimeEarned),
    },
  });

  return db.loyaltyTransaction.create({
    data: {
      loyaltyAccountId: account.id,
      bookingId: booking.id,
      type: 'EARN',
      points: pointsEarned,
      eligibleSpendInr: roundMoney(eligibleInr),
      idempotencyKey,
      description: `Earned ${pointsEarned} VELORA Rewards points for completed stay ${booking.bookingReference}`,
    },
  });
}

/**
 * Reverse earned points and restore redeemed points upon eligible refund.
 * Prevents duplicate reversal/restoration using idempotency keys.
 */
async function reconcileLoyaltyOnRefund({ bookingId, refundId, restoreRedeemed = true, tx = null }) {
  const db = tx || prisma;
  const booking = await db.booking.findUnique({ where: { id: bookingId } });
  if (!booking) return;

  const account = await getOrCreateLoyaltyAccount(booking.guestId, db);

  // Reverse previously earned points if any
  const earnTx = await db.loyaltyTransaction.findUnique({ where: { idempotencyKey: `earn-${bookingId}` } });
  if (earnTx && earnTx.points > 0) {
    const reverseKey = `reverse-earn-${bookingId}-${refundId}`;
    const alreadyReversed = await db.loyaltyTransaction.findFirst({
      where: { bookingId, type: 'REVERSE_EARN' },
    });
    if (!alreadyReversed) {
      const deduct = Math.min(account.pointsBalance, earnTx.points);
      await db.loyaltyAccount.update({
        where: { id: account.id },
        data: { pointsBalance: { decrement: deduct } },
      });
      await db.loyaltyTransaction.create({
        data: {
          loyaltyAccountId: account.id,
          bookingId,
          type: 'REVERSE_EARN',
          points: -earnTx.points,
          idempotencyKey: reverseKey,
          description: `Reversed ${earnTx.points} earned points due to refund on ${booking.bookingReference}`,
        },
      });
    }
  }

  // Restore redeemed points if eligible refund
  if (restoreRedeemed) {
    const redeemTx = await db.loyaltyTransaction.findUnique({ where: { idempotencyKey: `redeem-${bookingId}` } });
    if (redeemTx && redeemTx.points < 0) {
      const restorePts = Math.abs(redeemTx.points);
      const alreadyRestored = await db.loyaltyTransaction.findFirst({
        where: { bookingId, type: 'RESTORE_REDEEM' },
      });
      if (!alreadyRestored) {
        await db.loyaltyAccount.update({
          where: { id: account.id },
          data: { pointsBalance: { increment: restorePts } },
        });
        await db.loyaltyTransaction.create({
          data: {
            loyaltyAccountId: account.id,
            bookingId,
            type: 'RESTORE_REDEEM',
            points: restorePts,
            idempotencyKey: `restore-redeem-${bookingId}`,
            description: `Restored ${restorePts} redeemed points on eligible cancellation/refund for ${booking.bookingReference}`,
          },
        });
      }
    }
  }
}

module.exports = {
  computeTier,
  getOrCreateLoyaltyAccount,
  redeemPointsForBooking,
  creditPointsForCompletedStay,
  reconcileLoyaltyOnRefund,
};
