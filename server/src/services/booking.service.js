const { v4: uuidv4 } = require('uuid');
const prisma = require('../config/prisma');
const { getRoomTypeAvailability, parseDateOnly } = require('./property.service');
const { calculateBookingQuote, classifyAgeCategory } = require('./pricing.service');
const { redeemPointsForBooking, reconcileLoyaltyOnRefund } = require('./loyalty.service');
const { notifyNextWaitlistGuest } = require('./waitlist.service');
const { queueAndSendNotification } = require('./notification.service');
const { recordAuditLog } = require('./audit.service');
const { toDecimal, roundMoney, subMoney } = require('../utils/money');
const { BadRequestError, ConflictError, NotFoundError, ForbiddenError } = require('../utils/errors');

const HOLD_DURATION_MINUTES = 15;

function validateStayDates(checkInStr, checkOutStr) {
  const checkInDate = parseDateOnly(checkInStr);
  const checkOutDate = parseDateOnly(checkOutStr);

  if (checkOutDate <= checkInDate) {
    throw new BadRequestError('Checkout date must be later than check-in date');
  }

  const nights = Math.round((checkOutDate.getTime() - checkInDate.getTime()) / 86400000);
  if (nights < 1 || nights > 30) {
    throw new BadRequestError('Stay duration must be between 1 and 30 nights');
  }

  const todayUtc = new Date();
  todayUtc.setUTCHours(0, 0, 0, 0);

  if (checkInDate < todayUtc) {
    throw new BadRequestError('Check-in date cannot be in the past');
  }

  const daysAhead = Math.round((checkInDate.getTime() - todayUtc.getTime()) / 86400000);
  if (daysAhead > 90) {
    throw new BadRequestError('Bookings can only be made up to 90 days in advance');
  }

  return { checkInDate, checkOutDate, nights };
}

function generateBookingReference() {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randPart = uuidv4().slice(0, 6).toUpperCase();
  return `VLR-${datePart}-${randPart}`;
}

async function releaseExpiredHolds() {
  const expiredHolds = await prisma.inventoryHold.findMany({
    where: { status: 'ACTIVE', expiresAt: { lte: new Date() } },
  });

  if (expiredHolds.length === 0) return 0;

  await prisma.inventoryHold.updateMany({
    where: { id: { in: expiredHolds.map((h) => h.id) }, status: 'ACTIVE' },
    data: { status: 'EXPIRED' },
  });

  for (const h of expiredHolds) {
    await notifyNextWaitlistGuest({
      propertyId: h.propertyId,
      roomTypeId: h.roomTypeId,
      checkInDate: h.checkInDate,
      checkOutDate: h.checkOutDate,
    });
  }

  return expiredHolds.length;
}

async function createInventoryHold({
  userId,
  propertyId,
  roomTypeId,
  ratePlanId,
  checkIn,
  checkOut,
  roomQuantity = 1,
  adultsCount,
  childrenCount = 0,
  infantsCount = 0,
  guests = [],
  couponCode = null,
  loyaltyPointsToRedeem = 0,
  currency = 'INR',
}) {
  const { checkInDate, checkOutDate, nights } = validateStayDates(checkIn, checkOut);

  const [property, roomType, ratePlan] = await Promise.all([
    prisma.property.findUnique({ where: { id: propertyId } }),
    prisma.roomType.findUnique({ where: { id: roomTypeId } }),
    prisma.ratePlan.findUnique({ where: { id: ratePlanId } }),
  ]);

  if (!property || !property.isActive) throw new NotFoundError('Property not found');
  if (!roomType || roomType.propertyId !== property.id) throw new NotFoundError('Room category not found');
  if (!ratePlan) throw new NotFoundError('Rate plan not found');

  const quote = await calculateBookingQuote({
    property,
    roomType,
    ratePlan,
    nights,
    roomQuantity,
    guests,
    adultsCount,
    childrenCount,
    infantsCount,
    couponCode,
    loyaltyPointsToRedeem,
    userId,
    currency,
  });

  // Transactionally lock RoomType row so concurrent holds/bookings cannot oversell inventory
  const hold = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "RoomType" WHERE id = ${roomTypeId} FOR UPDATE`;

    // Expire stale holds first
    await tx.inventoryHold.updateMany({
      where: {
        propertyId,
        roomTypeId,
        status: 'ACTIVE',
        expiresAt: { lte: new Date() },
      },
      data: { status: 'EXPIRED' },
    });

    const avail = await getRoomTypeAvailability({
      propertyId,
      roomTypeId,
      checkInDate,
      checkOutDate,
      tx,
    });

    if (avail.availableCount < roomQuantity) {
      throw new ConflictError(
        `Only ${avail.availableCount} room(s) available for ${roomType.displayName} on selected dates`,
        'INSUFFICIENT_INVENTORY',
        { availableCount: avail.availableCount }
      );
    }

    const expiresAt = new Date(Date.now() + HOLD_DURATION_MINUTES * 60 * 1000);
    return tx.inventoryHold.create({
      data: {
        holdToken: uuidv4(),
        propertyId,
        roomTypeId,
        ratePlanId,
        userId,
        quantity: roomQuantity,
        checkInDate,
        checkOutDate,
        quotedPayloadJson: {
          ...quote,
          adultsCount,
          childrenCount,
          infantsCount,
          guests,
        },
        status: 'ACTIVE',
        expiresAt,
      },
    });
  });

  return {
    holdId: hold.id,
    holdToken: hold.holdToken,
    expiresAt: hold.expiresAt,
    quote,
  };
}

async function createBooking({
  userId,
  holdToken = null,
  propertyId,
  roomTypeId,
  ratePlanId,
  checkIn,
  checkOut,
  roomQuantity = 1,
  adultsCount,
  childrenCount = 0,
  infantsCount = 0,
  guests = [],
  couponCode = null,
  loyaltyPointsToRedeem = 0,
  currency = 'INR',
  paymentOption = 'FULL',
  specialRequests = '',
  bookingSource = 'ONLINE',
  bookedByStaffId = null,
  isWalkInSettled = false,
}) {
  let effectiveHold = null;
  let quote = null;

  if (holdToken) {
    effectiveHold = await prisma.inventoryHold.findUnique({ where: { holdToken } });
    if (!effectiveHold || effectiveHold.userId !== userId) {
      throw new NotFoundError('Inventory hold not found');
    }
    if (effectiveHold.status !== 'ACTIVE' || effectiveHold.expiresAt <= new Date()) {
      throw new ConflictError('Your 15-minute inventory hold has expired. Please refresh availability.', 'HOLD_EXPIRED');
    }
    propertyId = effectiveHold.propertyId;
    roomTypeId = effectiveHold.roomTypeId;
    ratePlanId = effectiveHold.ratePlanId;
    roomQuantity = effectiveHold.quantity;
    quote = effectiveHold.quotedPayloadJson;
    checkIn = effectiveHold.checkInDate.toISOString().slice(0, 10);
    checkOut = effectiveHold.checkOutDate.toISOString().slice(0, 10);
    adultsCount = quote.adultsCount;
    childrenCount = quote.childrenCount || 0;
    infantsCount = quote.infantsCount || 0;
    guests = guests.length > 0 ? guests : quote.guests || [];
    currency = quote.currency;
  }

  const { checkInDate, checkOutDate, nights } = validateStayDates(checkIn, checkOut);

  const [property, roomType, ratePlan] = await Promise.all([
    prisma.property.findUnique({ where: { id: propertyId } }),
    prisma.roomType.findUnique({ where: { id: roomTypeId } }),
    prisma.ratePlan.findUnique({ where: { id: ratePlanId } }),
  ]);

  if (!property || !property.isActive) throw new NotFoundError('Property not found');
  if (!roomType || roomType.propertyId !== property.id) throw new NotFoundError('Room category not found');
  if (!ratePlan) throw new NotFoundError('Rate plan not found');

  if (!quote) {
    quote = await calculateBookingQuote({
      property,
      roomType,
      ratePlan,
      nights,
      roomQuantity,
      guests,
      adultsCount,
      childrenCount,
      infantsCount,
      couponCode,
      loyaltyPointsToRedeem,
      userId,
      currency,
    });
  }

  const bookingReference = generateBookingReference();

  const booking = await prisma.$transaction(async (tx) => {
    // Lock RoomType row to serialize concurrent room allocations
    await tx.$queryRaw`SELECT id FROM "RoomType" WHERE id = ${roomTypeId} FOR UPDATE`;

    const avail = await getRoomTypeAvailability({
      propertyId,
      roomTypeId,
      checkInDate,
      checkOutDate,
      excludeHoldId: effectiveHold?.id || null,
      tx,
    });

    if (avail.availableCount < roomQuantity) {
      throw new ConflictError(
        `Insufficient rooms remaining (${avail.availableCount} available, ${roomQuantity} requested)`,
        'INSUFFICIENT_INVENTORY'
      );
    }

    const allocatedRoomIds = avail.availableRoomIds.slice(0, roomQuantity);
    const totalRoomUnitPrice = roundMoney(toDecimal(quote.nightlyRate).times(nights));

    const createdBooking = await tx.booking.create({
      data: {
        bookingReference,
        propertyId,
        guestId: userId,
        bookedByStaffId,
        bookingSource,
        status: isWalkInSettled ? 'CONFIRMED' : 'PENDING_PAYMENT',
        checkInDate,
        checkOutDate,
        nights,
        adultsCount,
        childrenCount,
        infantsCount,
        currency,
        exchangeRate: quote.exchangeRate,
        roomSubtotal: quote.roomSubtotal,
        extraGuestCharges: quote.extraGuestCharges,
        discountAmount: roundMoney(toDecimal(quote.couponDiscount).plus(quote.loyaltyDiscount)),
        couponDiscount: quote.couponDiscount,
        loyaltyDiscount: quote.loyaltyDiscount,
        taxAmount: quote.taxAmount,
        feesAmount: quote.feesAmount,
        totalAmount: quote.totalAmount,
        reportingTotalInr: quote.reportingTotalInr,
        paidAmount: 0,
        paymentOption,
        paymentStatus: 'UNPAID',
        specialRequests: specialRequests || null,
      },
    });

    // Create 1 BookingRoom row per room unit with physical room allocation (protected by btree_gist!)
    for (let i = 0; i < roomQuantity; i++) {
      await tx.bookingRoom.create({
        data: {
          bookingId: createdBooking.id,
          propertyId,
          roomTypeId,
          roomId: allocatedRoomIds[i] || null,
          ratePlanId,
          checkInDate,
          checkOutDate,
          nightlyRate: quote.nightlyRate,
          totalRoomPrice: totalRoomUnitPrice,
          status: allocatedRoomIds[i] ? 'ALLOCATED' : 'RESERVED',
        },
      });
    }

    // Create BookingGuests (enforce children registered under adult guardian)
    let primaryAdultId = null;
    const guestList =
      guests && guests.length > 0
        ? guests
        : [{ firstName: 'Primary', lastName: 'Guest', age: 30 }];

    for (const g of guestList) {
      const cat = classifyAgeCategory(Number(g.age ?? 30));
      const createdGuest = await tx.bookingGuest.create({
        data: {
          bookingId: createdBooking.id,
          firstName: g.firstName || 'Guest',
          lastName: g.lastName || 'Member',
          age: Number(g.age ?? 30),
          ageCategory: cat,
          email: g.email || null,
          phone: g.phone || null,
          idType: g.idType || null,
          idNumberMasked: g.idNumber ? `****${String(g.idNumber).slice(-4)}` : null,
          guardianBookingGuestId: cat === 'ADULT' ? null : primaryAdultId,
        },
      });
      if (cat === 'ADULT' && !primaryAdultId) {
        primaryAdultId = createdGuest.id;
      }
    }

    // Apply coupon redemption if used
    if (quote.couponId && Number(quote.couponDiscountInr) > 0) {
      await tx.couponRedemption.create({
        data: {
          couponId: quote.couponId,
          userId,
          bookingId: createdBooking.id,
          discountInr: quote.couponDiscountInr,
          status: 'APPLIED',
        },
      });
      await tx.coupon.update({
        where: { id: quote.couponId },
        data: { usageCount: { increment: 1 } },
      });
    }

    // Redeem loyalty points if used
    if (quote.loyaltyPointsRedeemed > 0) {
      await redeemPointsForBooking({
        userId,
        bookingId: createdBooking.id,
        bookingReference,
        points: quote.loyaltyPointsRedeemed,
        tx,
      });
    }

    if (effectiveHold) {
      await tx.inventoryHold.update({
        where: { id: effectiveHold.id },
        data: { status: 'CONVERTED' },
      });
    }

    // Convert any matching active waitlist entry for this user
    await tx.waitlist.updateMany({
      where: {
        userId,
        propertyId,
        roomTypeId,
        status: { in: ['WAITING', 'NOTIFIED'] },
      },
      data: { status: 'CONVERTED' },
    });

    await recordAuditLog({
      actorId: bookedByStaffId || userId,
      actorRole: bookedByStaffId ? 'STAFF' : 'GUEST',
      action: 'BOOKING_CREATED',
      entityType: 'Booking',
      entityId: createdBooking.id,
      propertyId,
      changes: {
        bookingReference,
        roomTypeId,
        roomQuantity,
        totalAmount: quote.totalAmount,
        currency,
        bookingSource,
      },
      tx,
    });

    return createdBooking;
  });

  return getBookingById(booking.id, userId, true);
}

async function getBookingById(bookingId, requesterId = null, bypassOwnerCheck = false) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: {
      property: {
        select: {
          id: true,
          slug: true,
          name: true,
          city: true,
          state: true,
          address: true,
          phone: true,
          email: true,
          checkInTime: true,
          checkOutTime: true,
        },
      },
      guest: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
      bookingRooms: {
        include: {
          roomType: { select: { id: true, category: true, displayName: true } },
          room: { select: { id: true, roomNumber: true, floor: true } },
          ratePlan: { select: { id: true, code: true, name: true, freeCancellationHours: true, isRefundable: true } },
        },
      },
      bookingGuests: true,
      payments: { orderBy: { createdAt: 'desc' } },
      refunds: { orderBy: { initiatedAt: 'desc' } },
      serviceRequests: {
        include: {
          hotelService: { select: { name: true, category: true } },
          serviceCharge: true,
        },
      },
      priceOverrides: { orderBy: { createdAt: 'desc' } },
      review: true,
    },
  });

  if (!booking) throw new NotFoundError('Booking not found');
  if (!bypassOwnerCheck && requesterId && booking.guestId !== requesterId) {
    throw new ForbiddenError('You do not have access to this booking');
  }
  return booking;
}

async function listGuestBookings(userId) {
  return prisma.booking.findMany({
    where: { guestId: userId },
    orderBy: { createdAt: 'desc' },
    include: {
      property: {
        select: {
          id: true,
          slug: true,
          name: true,
          city: true,
          images: { where: { isPrimary: true }, take: 1 },
        },
      },
      bookingRooms: {
        include: {
          roomType: { select: { displayName: true, category: true } },
          ratePlan: { select: { code: true, name: true, freeCancellationHours: true } },
        },
      },
      review: { select: { id: true, overallRating: true } },
    },
  });
}

async function modifyBooking(bookingId, userId, { checkIn, checkOut, specialRequests }, isStaff = false) {
  const existing = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: { bookingRooms: { include: { ratePlan: true, roomType: true } }, property: true },
  });

  if (!existing) throw new NotFoundError('Booking not found');
  if (!isStaff && existing.guestId !== userId) throw new ForbiddenError();

  if (!['PENDING_PAYMENT', 'CONFIRMED'].includes(existing.status)) {
    throw new BadRequestError(`Cannot modify booking in ${existing.status} status`);
  }

  let updatedBooking = existing;

  if (checkIn && checkOut) {
    const { checkInDate, checkOutDate, nights } = validateStayDates(checkIn, checkOut);
    const primaryRoom = existing.bookingRooms[0];
    const roomQuantity = existing.bookingRooms.length;

    const quote = await calculateBookingQuote({
      property: existing.property,
      roomType: primaryRoom.roomType,
      ratePlan: primaryRoom.ratePlan,
      nights,
      roomQuantity,
      adultsCount: existing.adultsCount,
      childrenCount: existing.childrenCount,
      infantsCount: existing.infantsCount,
      userId: existing.guestId,
      currency: existing.currency,
    });

    updatedBooking = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "RoomType" WHERE id = ${primaryRoom.roomTypeId} FOR UPDATE`;

      // Temporarily mark current rooms cancelled to check availability excluding self, or filter out own booking
      await tx.bookingRoom.updateMany({
        where: { bookingId: existing.id },
        data: { status: 'CANCELLED', roomId: null },
      });

      const avail = await getRoomTypeAvailability({
        propertyId: existing.propertyId,
        roomTypeId: primaryRoom.roomTypeId,
        checkInDate,
        checkOutDate,
        tx,
      });

      if (avail.availableCount < roomQuantity) {
        throw new ConflictError('Requested modification dates do not have sufficient availability');
      }

      const newRoomIds = avail.availableRoomIds.slice(0, roomQuantity);
      const unitPrice = roundMoney(toDecimal(quote.nightlyRate).times(nights));

      for (let i = 0; i < existing.bookingRooms.length; i++) {
        await tx.bookingRoom.update({
          where: { id: existing.bookingRooms[i].id },
          data: {
            checkInDate,
            checkOutDate,
            nightlyRate: quote.nightlyRate,
            totalRoomPrice: unitPrice,
            roomId: newRoomIds[i] || null,
            status: newRoomIds[i] ? 'ALLOCATED' : 'RESERVED',
          },
        });
      }

      return tx.booking.update({
        where: { id: existing.id },
        data: {
          checkInDate,
          checkOutDate,
          nights,
          roomSubtotal: quote.roomSubtotal,
          extraGuestCharges: quote.extraGuestCharges,
          taxAmount: quote.taxAmount,
          feesAmount: quote.feesAmount,
          totalAmount: quote.totalAmount,
          reportingTotalInr: quote.reportingTotalInr,
          ...(specialRequests !== undefined ? { specialRequests } : {}),
        },
      });
    });
  } else if (specialRequests !== undefined) {
    updatedBooking = await prisma.booking.update({
      where: { id: existing.id },
      data: { specialRequests },
    });
  }

  await recordAuditLog({
    actorId: userId,
    actorRole: isStaff ? 'STAFF' : 'GUEST',
    action: 'BOOKING_MODIFIED',
    entityType: 'Booking',
    entityId: existing.id,
    propertyId: existing.propertyId,
    changes: { checkIn, checkOut, specialRequests },
  });

  await queueAndSendNotification({
    userId: existing.guestId,
    bookingId: existing.id,
    eventType: 'BOOKING_MODIFICATION',
    subject: `VELORA Booking Modified — ${existing.bookingReference}`,
    body: `Your reservation ${existing.bookingReference} has been updated.`,
  });

  return getBookingById(updatedBooking.id, userId, true);
}

/**
 * Computes cancellation fee & eligible refund per Section 8.2:
 * - FLEXIBLE: Free cancellation >= 48h before 2:00 PM check-in; late = 1 night room charge
 * - STANDARD: Free cancellation >= 24h before 2:00 PM check-in; late = 1 night room charge
 * - NON_REFUNDABLE: No refund (forfeits paidAmount)
 */
function calculateCancellationPenalty(booking, now = new Date()) {
  const ratePlan = booking.bookingRooms[0]?.ratePlan;
  const checkInStart = new Date(booking.checkInDate);
  checkInStart.setUTCHours(8, 30, 0, 0); // 14:00 IST = 08:30 UTC

  const hoursUntilCheckIn = (checkInStart.getTime() - now.getTime()) / 3600000;
  const paid = toDecimal(booking.paidAmount);

  if (!ratePlan || ratePlan.code === 'NON_REFUNDABLE' || !ratePlan.isRefundable) {
    return {
      isFreeCancellation: false,
      cancellationFee: roundMoney(paid),
      refundableAmount: 0,
      restoreRedeemedLoyalty: false,
    };
  }

  if (hoursUntilCheckIn >= ratePlan.freeCancellationHours) {
    return {
      isFreeCancellation: true,
      cancellationFee: 0,
      refundableAmount: roundMoney(paid),
      restoreRedeemedLoyalty: true,
    };
  }

  // Late cancellation: one night's room charge
  const oneNightTotal = booking.bookingRooms.reduce(
    (sum, br) => sum.plus(toDecimal(br.nightlyRate)),
    toDecimal(0)
  );
  const fee = oneNightTotal.gt(paid) ? paid : oneNightTotal;
  const refundable = subMoney(paid, fee);

  return {
    isFreeCancellation: false,
    cancellationFee: roundMoney(fee),
    refundableAmount: refundable.gt(0) ? roundMoney(refundable) : 0,
    restoreRedeemedLoyalty: refundable.gt(0),
  };
}

async function cancelBooking(bookingId, actorId, reason = 'Cancelled by guest', isStaff = false) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: {
      bookingRooms: { include: { ratePlan: true } },
      payments: { where: { status: 'CAPTURED' }, orderBy: { capturedAt: 'desc' } },
      couponRedemption: true,
    },
  });

  if (!booking) throw new NotFoundError('Booking not found');
  if (!isStaff && booking.guestId !== actorId) throw new ForbiddenError();

  if (['CHECKED_IN', 'CHECKED_OUT', 'CANCELLED', 'NO_SHOW'].includes(booking.status)) {
    throw new BadRequestError(`Cannot cancel booking in ${booking.status} status`);
  }

  const penalty = calculateCancellationPenalty(booking);

  const result = await prisma.$transaction(async (tx) => {
    const updated = await tx.booking.update({
      where: { id: booking.id },
      data: {
        status: 'CANCELLED',
        cancelledAt: new Date(),
        cancellationReason: reason,
        cancellationFee: penalty.cancellationFee,
      },
    });

    await tx.bookingRoom.updateMany({
      where: { bookingId: booking.id },
      data: { status: 'CANCELLED' },
    });

    // Reverse coupon redemption if free cancellation
    if (booking.couponRedemption && penalty.isFreeCancellation) {
      await tx.couponRedemption.update({
        where: { id: booking.couponRedemption.id },
        data: { status: 'REVERSED', reversedAt: new Date() },
      });
    }

    // Initiate refund if refundableAmount > 0 and captured payment exists
    let createdRefund = null;
    if (penalty.refundableAmount > 0 && booking.payments.length > 0) {
      const targetPayment = booking.payments[0];
      const maxRefundable = Math.min(penalty.refundableAmount, Number(targetPayment.amount));
      if (maxRefundable > 0) {
        const expectedBy = new Date(Date.now() + 3 * 86400000); // Within 3 business days
        const reportingInr =
          booking.currency === 'USD'
            ? roundMoney(toDecimal(maxRefundable).times(booking.exchangeRate))
            : roundMoney(maxRefundable);

        createdRefund = await tx.refund.create({
          data: {
            paymentId: targetPayment.id,
            bookingId: booking.id,
            idempotencyKey: `cancel-refund-${booking.id}`,
            currency: booking.currency,
            amount: maxRefundable,
            reportingAmountInr: reportingInr,
            reason: reason || 'Booking cancellation refund',
            status: 'INITIATED',
            initiatedById: actorId,
            expectedByDate: expectedBy,
          },
        });

        await tx.booking.update({
          where: { id: booking.id },
          data: {
            paymentStatus:
              maxRefundable >= Number(booking.paidAmount) ? 'REFUNDED' : 'PARTIALLY_REFUNDED',
          },
        });

        await reconcileLoyaltyOnRefund({
          bookingId: booking.id,
          refundId: createdRefund.id,
          restoreRedeemed: penalty.restoreRedeemedLoyalty,
          tx,
        });
      }
    }

    await recordAuditLog({
      actorId,
      actorRole: isStaff ? 'STAFF' : 'GUEST',
      action: 'BOOKING_CANCELLED',
      entityType: 'Booking',
      entityId: booking.id,
      propertyId: booking.propertyId,
      changes: { reason, ...penalty },
      tx,
    });

    return { booking: updated, refund: createdRefund, penalty };
  });

  // Notify FIFO waitlist for released room categories (outside transaction)
  const notifiedRoomTypes = new Set();
  for (const br of booking.bookingRooms) {
    if (!notifiedRoomTypes.has(br.roomTypeId)) {
      notifiedRoomTypes.add(br.roomTypeId);
      await notifyNextWaitlistGuest({
        propertyId: booking.propertyId,
        roomTypeId: br.roomTypeId,
        checkInDate: booking.checkInDate,
        checkOutDate: booking.checkOutDate,
      });
    }
  }

  await queueAndSendNotification({
    userId: booking.guestId,
    bookingId: booking.id,
    eventType: 'CANCELLATION',
    subject: `VELORA Booking Cancelled — ${booking.bookingReference}`,
    body: `Your reservation ${booking.bookingReference} has been cancelled. ${
      result.refund
        ? `An eligible refund of ${booking.currency} ${result.refund.amount} has been initiated and will be processed within 3 business days.`
        : 'No refund is applicable under the selected rate plan policy.'
    }`,
  });

  return result;
}

/**
 * Section 8.2: No-show forfeits only the 25% advance; do not charge remaining 75%.
 */
async function markNoShow(bookingId, staffId) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: { bookingRooms: true },
  });
  if (!booking) throw new NotFoundError('Booking not found');
  if (booking.status !== 'CONFIRMED') {
    throw new BadRequestError('Only CONFIRMED bookings can be marked as NO_SHOW');
  }

  const forfeited = roundMoney(toDecimal(booking.totalAmount).times(0.25));

  const updated = await prisma.$transaction(async (tx) => {
    const b = await tx.booking.update({
      where: { id: bookingId },
      data: {
        status: 'NO_SHOW',
        cancellationFee: forfeited,
        cancelledAt: new Date(),
        cancellationReason: 'Guest no-show — 25% advance forfeited, remaining 75% not charged',
      },
    });
    await tx.bookingRoom.updateMany({
      where: { bookingId },
      data: { status: 'CANCELLED' },
    });
    await recordAuditLog({
      actorId: staffId,
      actorRole: 'STAFF',
      action: 'BOOKING_MARKED_NO_SHOW',
      entityType: 'Booking',
      entityId: bookingId,
      propertyId: booking.propertyId,
      changes: { forfeitedAdvance: forfeited, remaining75Waived: true },
      tx,
    });
    return b;
  });

  return updated;
}

module.exports = {
  HOLD_DURATION_MINUTES,
  validateStayDates,
  releaseExpiredHolds,
  createInventoryHold,
  createBooking,
  getBookingById,
  listGuestBookings,
  modifyBooking,
  calculateCancellationPenalty,
  cancelBooking,
  markNoShow,
};
