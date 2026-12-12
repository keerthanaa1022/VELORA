const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const prisma = require('../config/prisma');
const env = require('../config/env');
const { assertPropertyAccess } = require('../middleware/auth');
const { recordAuditLog } = require('./audit.service');
const { creditPointsForCompletedStay } = require('./loyalty.service');
const { sendEmail } = require('../integrations/email.adapter');
const bookingService = require('./booking.service');
const { toDecimal, roundMoney } = require('../utils/money');
const { BadRequestError, NotFoundError, ConflictError } = require('../utils/errors');

function buildPropertyScopeFilter(user, requestedPropertyId = null) {
  if (user.isSuperAdmin) {
    return requestedPropertyId ? { propertyId: requestedPropertyId } : {};
  }
  if (requestedPropertyId) {
    assertPropertyAccess(user, requestedPropertyId);
    return { propertyId: requestedPropertyId };
  }
  return { propertyId: { in: user.assignedPropertyIds } };
}

async function getDashboardAnalytics(user, { propertyId = null, days = 30 } = {}) {
  const scopeFilter = buildPropertyScopeFilter(user, propertyId);
  const periodDays = Math.min(365, Math.max(1, Number(days) || 30));
  const sinceDate = new Date(Date.now() - periodDays * 86400000);

  const [properties, bookings, refunds, roomBlocks, hkTasks, maintOpen, loyaltyAgg] = await Promise.all([
    prisma.property.findMany({
      where: user.isSuperAdmin
        ? propertyId
          ? { id: propertyId }
          : {}
        : { id: { in: propertyId ? [propertyId] : user.assignedPropertyIds } },
      include: {
        rooms: { select: { id: true, isBookable: true, housekeepingStatus: true } },
      },
    }),
    prisma.booking.findMany({
      where: { ...scopeFilter, createdAt: { gte: sinceDate } },
      include: {
        bookingRooms: { include: { roomType: { select: { category: true, displayName: true } } } },
        property: { select: { id: true, name: true, city: true } },
      },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.refund.findMany({
      where: {
        booking: scopeFilter,
        initiatedAt: { gte: sinceDate },
      },
    }),
    prisma.roomBlock.findMany({
      where: { ...scopeFilter, isActive: true },
    }),
    prisma.housekeepingTask.groupBy({
      by: ['status'],
      where: scopeFilter,
      _count: { id: true },
    }),
    prisma.maintenanceRequest.count({
      where: { ...scopeFilter, status: { in: ['REPORTED', 'CONFIRMED', 'IN_PROGRESS', 'INSPECTION_PENDING'] } },
    }),
    prisma.loyaltyAccount.aggregate({
      _sum: { pointsBalance: true, lifetimeEarned: true, lifetimeRedeemed: true },
      _count: { id: true },
    }),
  ]);

  const totalPhysicalRooms = properties.reduce((sum, p) => sum + p.rooms.length, 0);
  const blockedRoomIds = new Set(roomBlocks.map((b) => b.roomId));
  const unavailableMaintRooms = properties.reduce(
    (sum, p) =>
      sum + p.rooms.filter((r) => !r.isBookable || r.housekeepingStatus === 'UNDER_MAINTENANCE' || blockedRoomIds.has(r.id)).length,
    0
  );
  const availableRoomCount = Math.max(0, totalPhysicalRooms - unavailableMaintRooms);
  const availableRoomNights = availableRoomCount * periodDays;

  let totalBookings = bookings.length;
  let cancellations = 0;
  let occupiedRoomNights = 0;
  let paidRoomNightsSold = 0;
  let totalRevenueInr = toDecimal(0);
  let roomRevenueExclTaxInr = toDecimal(0);

  const byProperty = new Map();
  const byRoomCategory = new Map();
  const byDateTrend = new Map();

  for (const p of properties) {
    byProperty.set(p.id, {
      propertyId: p.id,
      name: p.name,
      city: p.city,
      bookingsCount: 0,
      revenueInr: 0,
      occupiedNights: 0,
      totalRooms: p.rooms.length,
    });
  }

  for (const b of bookings) {
    const rate = toDecimal(b.exchangeRate || 1);
    if (b.status === 'CANCELLED') {
      cancellations += 1;
      continue;
    }
    if (b.status === 'NO_SHOW' || b.status === 'PENDING_PAYMENT') {
      continue;
    }

    const roomCount = b.bookingRooms.length || 1;
    const roomNights = b.nights * roomCount;
    occupiedRoomNights += roomNights;

    const totalInr = toDecimal(b.reportingTotalInr);
    totalRevenueInr = totalRevenueInr.plus(totalInr);

    // Room revenue (excl. taxes & complimentary stays) for ADR & RevPAR
    if (!b.isComplimentary) {
      paidRoomNightsSold += roomNights;
      const roomNet = toDecimal(b.roomSubtotal).minus(b.couponDiscount).minus(b.loyaltyDiscount);
      const roomNetInr = b.currency === 'USD' ? roomNet.times(rate) : roomNet;
      roomRevenueExclTaxInr = roomRevenueExclTaxInr.plus(roomNetInr.gt(0) ? roomNetInr : 0);
    }

    const pEntry = byProperty.get(b.propertyId);
    if (pEntry) {
      pEntry.bookingsCount += 1;
      pEntry.revenueInr = roundMoney(toDecimal(pEntry.revenueInr).plus(totalInr));
      pEntry.occupiedNights += roomNights;
    }

    for (const br of b.bookingRooms) {
      const cat = br.roomType?.category || 'UNKNOWN';
      const cur = byRoomCategory.get(cat) || { category: cat, bookings: 0, revenueInr: 0 };
      cur.bookings += 1;
      const brInr = b.currency === 'USD' ? toDecimal(br.totalRoomPrice).times(rate) : toDecimal(br.totalRoomPrice);
      cur.revenueInr = roundMoney(toDecimal(cur.revenueInr).plus(brInr));
      byRoomCategory.set(cat, cur);
    }

    const dateKey = b.createdAt.toISOString().slice(0, 10);
    const tEntry = byDateTrend.get(dateKey) || { date: dateKey, bookings: 0, revenueInr: 0 };
    tEntry.bookings += 1;
    tEntry.revenueInr = roundMoney(toDecimal(tEntry.revenueInr).plus(totalInr));
    byDateTrend.set(dateKey, tEntry);
  }

  const occupancyRate =
    availableRoomNights > 0 ? Number(((occupiedRoomNights / availableRoomNights) * 100).toFixed(2)) : 0;
  const adrInr =
    paidRoomNightsSold > 0 ? roundMoney(roomRevenueExclTaxInr.dividedBy(paidRoomNightsSold)) : 0;
  const revParInr =
    availableRoomNights > 0 ? roundMoney(roomRevenueExclTaxInr.dividedBy(availableRoomNights)) : 0;

  const totalRefundsInr = refunds.reduce(
    (sum, r) => sum.plus(toDecimal(r.reportingAmountInr)),
    toDecimal(0)
  );

  return {
    periodDays,
    kpis: {
      totalBookings,
      totalRevenueInr: roundMoney(totalRevenueInr),
      roomRevenueExclTaxInr: roundMoney(roomRevenueExclTaxInr),
      occupancyRate,
      adrInr,
      revParInr,
      cancellations,
      refundsCount: refunds.length,
      totalRefundsInr: roundMoney(totalRefundsInr),
      totalPhysicalRooms,
      availableRoomCount,
      openMaintenanceCount: maintOpen,
    },
    propertyPerformance: Array.from(byProperty.values()),
    roomCategoryPerformance: Array.from(byRoomCategory.values()),
    trends: Array.from(byDateTrend.values()),
    staffOperations: {
      housekeepingByStatus: hkTasks.map((g) => ({ status: g.status, count: g._count.id })),
      openMaintenanceCount: maintOpen,
    },
    loyaltyAnalytics: {
      accountsCount: loyaltyAgg._count.id,
      activePointsPool: loyaltyAgg._sum.pointsBalance || 0,
      lifetimePointsEarned: loyaltyAgg._sum.lifetimeEarned || 0,
      lifetimePointsRedeemed: loyaltyAgg._sum.lifetimeRedeemed || 0,
    },
  };
}

async function listAdminProperties(user) {
  const where = user.isSuperAdmin ? {} : { id: { in: user.assignedPropertyIds } };
  return prisma.property.findMany({
    where,
    orderBy: { name: 'asc' },
    include: {
      images: { orderBy: { displayOrder: 'asc' } },
      roomTypes: { orderBy: { baseRateInr: 'asc' } },
      _count: { select: { rooms: true, bookings: true } },
    },
  });
}

async function updateProperty(user, propertyId, data) {
  assertPropertyAccess(user, propertyId);

  const isCentralOrSuper = user.isSuperAdmin || user.roles.includes('CENTRAL_MANAGEMENT');

  if (isCentralOrSuper) {
    const updated = await prisma.property.update({
      where: { id: propertyId },
      data,
    });
    await recordAuditLog({
      actorId: user.id,
      actorRole: user.roles[0],
      action: 'PROPERTY_UPDATED',
      entityType: 'Property',
      entityId: propertyId,
      propertyId,
      changes: data,
    });
    return { updated, requiresApproval: false };
  }

  // Property Manager submits content updates for Central Management review/approval
  const approval = await prisma.contentApproval.create({
    data: {
      propertyId,
      submittedById: user.id,
      changeSummary: data.changeSummary || 'Property content update submitted by Property Manager',
      payloadJson: data,
      status: 'PENDING_REVIEW',
    },
  });

  await recordAuditLog({
    actorId: user.id,
    actorRole: user.roles[0],
    action: 'PROPERTY_CONTENT_SUBMITTED_FOR_REVIEW',
    entityType: 'ContentApproval',
    entityId: approval.id,
    propertyId,
    changes: data,
  });

  return { approval, requiresApproval: true };
}

async function reviewContentApproval(user, approvalId, { status, reviewNotes }) {
  const approval = await prisma.contentApproval.findUnique({ where: { id: approvalId } });
  if (!approval) throw new NotFoundError('Content approval request not found');

  const updated = await prisma.$transaction(async (tx) => {
    const rev = await tx.contentApproval.update({
      where: { id: approvalId },
      data: {
        status,
        reviewNotes,
        reviewedById: user.id,
        reviewedAt: new Date(),
      },
    });

    if (status === 'APPROVED') {
      const { changeSummary: _changeSummary, ...fields } = approval.payloadJson;
      await tx.property.update({
        where: { id: approval.propertyId },
        data: fields,
      });
    }

    await recordAuditLog({
      actorId: user.id,
      actorRole: user.roles[0],
      action: `CONTENT_APPROVAL_${status}`,
      entityType: 'ContentApproval',
      entityId: approvalId,
      propertyId: approval.propertyId,
      changes: { status, reviewNotes },
      tx,
    });

    return rev;
  });

  return updated;
}

async function listRooms(user, propertyId) {
  const filter = buildPropertyScopeFilter(user, propertyId);
  return prisma.room.findMany({
    where: filter,
    orderBy: [{ propertyId: 'asc' }, { roomNumber: 'asc' }],
    include: {
      property: { select: { id: true, name: true, code: true } },
      roomType: { select: { id: true, category: true, displayName: true, baseRateInr: true } },
      roomBlocks: { where: { isActive: true } },
      maintenanceRequests: { where: { status: { not: 'CLOSED' } } },
    },
  });
}

async function createRoom(user, { propertyId, roomTypeId, roomNumber, floor, wing }) {
  assertPropertyAccess(user, propertyId);
  const room = await prisma.room.create({
    data: {
      propertyId,
      roomTypeId,
      roomNumber,
      floor,
      wing: wing || null,
      housekeepingStatus: 'READY_FOR_OCCUPANCY',
      isBookable: true,
    },
  });
  await recordAuditLog({
    actorId: user.id,
    actorRole: user.roles[0],
    action: 'ROOM_CREATED',
    entityType: 'Room',
    entityId: room.id,
    propertyId,
    changes: { roomNumber, floor, roomTypeId },
  });
  return room;
}

async function updateRoomHousekeeping(user, roomId, { housekeepingStatus, notes }) {
  const room = await prisma.room.findUnique({
    where: { id: roomId },
    include: { maintenanceRequests: { where: { status: { in: ['CONFIRMED', 'IN_PROGRESS'] }, blocksRoom: true } } },
  });
  if (!room) throw new NotFoundError('Room not found');
  assertPropertyAccess(user, room.propertyId);

  if (
    room.maintenanceRequests.length > 0 &&
    ['INSPECTED', 'READY_FOR_OCCUPANCY'].includes(housekeepingStatus)
  ) {
    throw new BadRequestError('Cannot mark room ready while an active blocking maintenance issue is unresolved');
  }

  const activeBlocks = await prisma.roomBlock.count({
    where: { roomId: room.id, isActive: true },
  });

  const canBeBookable =
    activeBlocks === 0 &&
    room.maintenanceRequests.length === 0 &&
    ['INSPECTED', 'READY_FOR_OCCUPANCY', 'CLEAN'].includes(housekeepingStatus);

  const updated = await prisma.room.update({
    where: { id: room.id },
    data: {
      housekeepingStatus,
      isBookable: housekeepingStatus === 'UNDER_MAINTENANCE' ? false : canBeBookable,
      ...(notes !== undefined ? { notes } : {}),
    },
  });

  await recordAuditLog({
    actorId: user.id,
    actorRole: user.roles[0],
    action: 'ROOM_HOUSEKEEPING_UPDATED',
    entityType: 'Room',
    entityId: room.id,
    propertyId: room.propertyId,
    changes: { previousStatus: room.housekeepingStatus, housekeepingStatus, isBookable: updated.isBookable },
  });

  return updated;
}

async function createRoomBlock(user, { propertyId, roomId, blockType, reason, startDate, endDate }) {
  assertPropertyAccess(user, propertyId);
  const start = new Date(`${startDate}T00:00:00.000Z`);
  const end = new Date(`${endDate}T00:00:00.000Z`);
  if (end < start) throw new BadRequestError('Block endDate cannot precede startDate');

  const block = await prisma.$transaction(async (tx) => {
    const b = await tx.roomBlock.create({
      data: {
        propertyId,
        roomId,
        blockType,
        reason,
        startDate: start,
        endDate: end,
        isActive: true,
        createdById: user.id,
      },
    });
    await tx.room.update({
      where: { id: roomId },
      data: {
        isBookable: false,
        ...(blockType === 'MAINTENANCE' ? { housekeepingStatus: 'UNDER_MAINTENANCE' } : {}),
      },
    });
    await recordAuditLog({
      actorId: user.id,
      actorRole: user.roles[0],
      action: 'ROOM_BLOCKED',
      entityType: 'RoomBlock',
      entityId: b.id,
      propertyId,
      changes: { roomId, blockType, reason, startDate, endDate },
      tx,
    });
    return b;
  });

  return block;
}

async function releaseRoomBlock(user, blockId) {
  const block = await prisma.roomBlock.findUnique({ where: { id: blockId } });
  if (!block) throw new NotFoundError('Room block not found');
  assertPropertyAccess(user, block.propertyId);

  const updated = await prisma.$transaction(async (tx) => {
    const rel = await tx.roomBlock.update({
      where: { id: blockId },
      data: { isActive: false, releasedById: user.id, releasedAt: new Date() },
    });
    const remainingBlocks = await tx.roomBlock.count({
      where: { roomId: block.roomId, isActive: true },
    });
    if (remainingBlocks === 0) {
      await tx.room.update({
        where: { id: block.roomId },
        data: { isBookable: true, housekeepingStatus: 'READY_FOR_OCCUPANCY' },
      });
    }
    return rel;
  });

  return updated;
}

async function createMaintenanceRequest(user, { propertyId, roomId, title, description, severity, confirmImmediately = false }) {
  assertPropertyAccess(user, propertyId);

  const reqRecord = await prisma.$transaction(async (tx) => {
    const mr = await tx.maintenanceRequest.create({
      data: {
        propertyId,
        roomId,
        reportedById: user.id,
        title,
        description,
        severity: severity || 'MEDIUM',
        status: confirmImmediately ? 'CONFIRMED' : 'REPORTED',
        blocksRoom: confirmImmediately,
      },
    });

    if (confirmImmediately) {
      // Confirmed maintenance automatically blocks the room from booking!
      await tx.room.update({
        where: { id: roomId },
        data: { isBookable: false, housekeepingStatus: 'UNDER_MAINTENANCE' },
      });
      await tx.roomBlock.create({
        data: {
          propertyId,
          roomId,
          blockType: 'MAINTENANCE',
          reason: `Maintenance #${mr.id.slice(0, 8)}: ${title}`,
          startDate: new Date(),
          endDate: new Date(Date.now() + 7 * 86400000),
          isActive: true,
          createdById: user.id,
        },
      });
    }

    await recordAuditLog({
      actorId: user.id,
      actorRole: user.roles[0],
      action: confirmImmediately ? 'MAINTENANCE_CONFIRMED_ROOM_BLOCKED' : 'MAINTENANCE_REPORTED',
      entityType: 'MaintenanceRequest',
      entityId: mr.id,
      propertyId,
      changes: { roomId, title, severity, blocksRoom: confirmImmediately },
      tx,
    });

    return mr;
  });

  return reqRecord;
}

/**
 * Maintenance lifecycle:
 * - CONFIRMED (blocksRoom = true) -> room.isBookable = false & UNDER_MAINTENANCE & active RoomBlock
 * - RESOLVED / CLOSED -> RoomBlock released, room moves to DIRTY (awaiting housekeeping inspection).
 *   Room returns to bookable inventory ONLY after housekeeping marks INSPECTED / READY_FOR_OCCUPANCY!
 */
async function updateMaintenanceStatus(user, requestId, { status, blocksRoom, assignedToId }) {
  const mr = await prisma.maintenanceRequest.findUnique({ where: { id: requestId } });
  if (!mr) throw new NotFoundError('Maintenance request not found');
  assertPropertyAccess(user, mr.propertyId);

  const shouldBlock = blocksRoom !== undefined ? blocksRoom : status === 'CONFIRMED' ? true : mr.blocksRoom;

  const updated = await prisma.$transaction(async (tx) => {
    const res = await tx.maintenanceRequest.update({
      where: { id: mr.id },
      data: {
        status,
        blocksRoom: shouldBlock,
        ...(assignedToId ? { assignedToId } : {}),
        ...(status === 'RESOLVED' ? { resolvedAt: new Date() } : {}),
        ...(status === 'CLOSED' ? { closedAt: new Date() } : {}),
      },
    });

    if (['CONFIRMED', 'IN_PROGRESS'].includes(status) && shouldBlock) {
      await tx.room.update({
        where: { id: mr.roomId },
        data: { isBookable: false, housekeepingStatus: 'UNDER_MAINTENANCE' },
      });
      const existingBlock = await tx.roomBlock.findFirst({
        where: { roomId: mr.roomId, blockType: 'MAINTENANCE', isActive: true },
      });
      if (!existingBlock) {
        await tx.roomBlock.create({
          data: {
            propertyId: mr.propertyId,
            roomId: mr.roomId,
            blockType: 'MAINTENANCE',
            reason: `Maintenance: ${mr.title}`,
            startDate: new Date(),
            endDate: new Date(Date.now() + 7 * 86400000),
            isActive: true,
            createdById: user.id,
          },
        });
      }
    } else if (['RESOLVED', 'CLOSED', 'INSPECTION_PENDING'].includes(status)) {
      // Release maintenance block, but keep isBookable = false & DIRTY until housekeeping inspection is complete!
      await tx.roomBlock.updateMany({
        where: { roomId: mr.roomId, blockType: 'MAINTENANCE', isActive: true },
        data: { isActive: false, releasedById: user.id, releasedAt: new Date() },
      });
      await tx.room.update({
        where: { id: mr.roomId },
        data: { isBookable: false, housekeepingStatus: 'DIRTY' },
      });
      await tx.housekeepingTask.create({
        data: {
          propertyId: mr.propertyId,
          roomId: mr.roomId,
          taskType: 'INSPECTION',
          status: 'PENDING',
          priority: 'HIGH',
          notes: `Post-maintenance inspection required for: ${mr.title}`,
        },
      });
    }

    await recordAuditLog({
      actorId: user.id,
      actorRole: user.roles[0],
      action: `MAINTENANCE_STATUS_${status}`,
      entityType: 'MaintenanceRequest',
      entityId: mr.id,
      propertyId: mr.propertyId,
      changes: { previousStatus: mr.status, status, blocksRoom: shouldBlock },
      tx,
    });

    return res;
  });

  return updated;
}

async function listBookingsAdmin(user, { propertyId, status, search, page = 1, limit = 25 } = {}) {
  const scope = buildPropertyScopeFilter(user, propertyId);
  const where = {
    ...scope,
    ...(status ? { status } : {}),
    ...(search
      ? {
          OR: [
            { bookingReference: { contains: search, mode: 'insensitive' } },
            { guest: { email: { contains: search, mode: 'insensitive' } } },
            { guest: { firstName: { contains: search, mode: 'insensitive' } } },
            { guest: { lastName: { contains: search, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };

  const p = Math.max(1, Number(page) || 1);
  const l = Math.min(100, Math.max(1, Number(limit) || 25));

  const [items, total] = await Promise.all([
    prisma.booking.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (p - 1) * l,
      take: l,
      include: {
        property: { select: { id: true, name: true, code: true } },
        guest: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
        bookingRooms: {
          include: {
            roomType: { select: { displayName: true, category: true } },
            room: { select: { id: true, roomNumber: true } },
            ratePlan: { select: { code: true, name: true } },
          },
        },
        priceOverrides: { orderBy: { createdAt: 'desc' } },
      },
    }),
    prisma.booking.count({ where }),
  ]);

  return { items, pagination: { page: p, limit: l, total, totalPages: Math.ceil(total / l) } };
}

async function createWalkInBooking(staffUser, payload) {
  assertPropertyAccess(staffUser, payload.propertyId);

  let guestUser = await prisma.user.findUnique({ where: { email: payload.guestEmail.toLowerCase() } });
  if (!guestUser) {
    const guestRole = await prisma.role.findUnique({ where: { name: 'GUEST' } });
    const tempHash = await bcrypt.hash(crypto.randomBytes(16).toString('hex'), 10);
    guestUser = await prisma.user.create({
      data: {
        email: payload.guestEmail.toLowerCase(),
        passwordHash: tempHash,
        firstName: payload.guestFirstName,
        lastName: payload.guestLastName,
        phone: payload.guestPhone || null,
        userType: 'GUEST',
        isEmailVerified: true,
        isActive: true,
        roles: { create: { roleId: guestRole.id } },
        loyaltyAccount: { create: { pointsBalance: 0, tier: 'SILVER' } },
      },
    });
  }

  const booking = await bookingService.createBooking({
    userId: guestUser.id,
    propertyId: payload.propertyId,
    roomTypeId: payload.roomTypeId,
    ratePlanId: payload.ratePlanId,
    checkIn: payload.checkIn,
    checkOut: payload.checkOut,
    roomQuantity: payload.roomQuantity || 1,
    adultsCount: payload.adultsCount,
    childrenCount: payload.childrenCount || 0,
    infantsCount: payload.infantsCount || 0,
    guests: payload.guests || [
      { firstName: payload.guestFirstName, lastName: payload.guestLastName, age: 32 },
    ],
    currency: payload.currency || 'INR',
    paymentOption: payload.paymentOption || 'FULL',
    specialRequests: payload.specialRequests || 'Front Desk Walk-in Booking',
    bookingSource: 'WALK_IN',
    bookedByStaffId: staffUser.id,
    isWalkInSettled: Boolean(payload.collectImmediatePayment),
  });

  if (payload.collectImmediatePayment) {
    const payAmt =
      payload.paymentOption === 'PARTIAL_25'
        ? roundMoney(toDecimal(booking.totalAmount).times(0.25))
        : Number(booking.totalAmount);

    await prisma.$transaction(async (tx) => {
      await tx.payment.create({
        data: {
          bookingId: booking.id,
          userId: guestUser.id,
          idempotencyKey: `walkin-pay-${booking.id}`,
          gateway: payload.paymentMethod === 'CASH' ? 'CASH' : 'POS_CARD',
          method: payload.paymentMethod === 'CASH' ? 'CASH' : 'CARD',
          currency: booking.currency,
          amount: payAmt,
          exchangeRate: booking.exchangeRate,
          reportingAmountInr:
            booking.currency === 'USD'
              ? roundMoney(toDecimal(payAmt).times(booking.exchangeRate))
              : payAmt,
          paymentType: payload.paymentOption === 'PARTIAL_25' ? 'ADVANCE_25' : 'FULL',
          status: 'CAPTURED',
          capturedAt: new Date(),
        },
      });
      await tx.booking.update({
        where: { id: booking.id },
        data: {
          paidAmount: payAmt,
          paymentStatus: payload.paymentOption === 'PARTIAL_25' ? 'PARTIALLY_PAID' : 'PAID',
          status: 'CONFIRMED',
        },
      });
    });
  }

  return bookingService.getBookingById(booking.id, null, true);
}

async function allocateRoom(user, bookingRoomId, roomId) {
  const br = await prisma.bookingRoom.findUnique({ where: { id: bookingRoomId } });
  if (!br) throw new NotFoundError('Booking room line item not found');
  assertPropertyAccess(user, br.propertyId);

  const room = await prisma.room.findUnique({ where: { id: roomId } });
  if (!room || room.propertyId !== br.propertyId || room.roomTypeId !== br.roomTypeId) {
    throw new BadRequestError('Room does not belong to this property/room category');
  }
  if (!room.isBookable || room.housekeepingStatus === 'UNDER_MAINTENANCE') {
    throw new BadRequestError('Room is currently blocked or under maintenance');
  }

  const updated = await prisma.bookingRoom.update({
    where: { id: bookingRoomId },
    data: { roomId, status: 'ALLOCATED' },
  });

  await recordAuditLog({
    actorId: user.id,
    actorRole: user.roles[0],
    action: 'ROOM_ALLOCATED',
    entityType: 'BookingRoom',
    entityId: bookingRoomId,
    propertyId: br.propertyId,
    changes: { roomId, roomNumber: room.roomNumber },
  });

  return updated;
}

async function checkInBooking(user, bookingId, { collectBalanceAmount = 0, paymentMethod = 'POS_CARD', verifyAllAdults = true }) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: { bookingRooms: true, bookingGuests: true },
  });
  if (!booking) throw new NotFoundError('Booking not found');
  assertPropertyAccess(user, booking.propertyId);

  if (booking.status !== 'CONFIRMED') {
    throw new BadRequestError(`Booking in ${booking.status} status cannot be checked in`);
  }

  const result = await prisma.$transaction(async (tx) => {
    if (verifyAllAdults) {
      await tx.bookingGuest.updateMany({
        where: { bookingId: booking.id, ageCategory: 'ADULT' },
        data: { idVerified: true, idVerifiedById: user.id, idVerifiedAt: new Date() },
      });
    }

    let paidNow = toDecimal(booking.paidAmount);
    if (collectBalanceAmount > 0) {
      const amt = toDecimal(collectBalanceAmount);
      const total = toDecimal(booking.totalAmount);
      if (paidNow.plus(amt).gt(total)) {
        throw new BadRequestError('Collected balance exceeds outstanding booking balance');
      }
      await tx.payment.create({
        data: {
          bookingId: booking.id,
          userId: booking.guestId,
          idempotencyKey: `checkin-bal-${booking.id}-${uuidv4().slice(0, 6)}`,
          gateway: paymentMethod === 'CASH' ? 'CASH' : 'POS_CARD',
          method: paymentMethod === 'CASH' ? 'CASH' : 'CARD',
          currency: booking.currency,
          amount: roundMoney(amt),
          exchangeRate: booking.exchangeRate,
          reportingAmountInr:
            booking.currency === 'USD'
              ? roundMoney(amt.times(booking.exchangeRate))
              : roundMoney(amt),
          paymentType: 'BALANCE_75',
          status: 'CAPTURED',
          capturedAt: new Date(),
        },
      });
      paidNow = paidNow.plus(amt);
    }

    await tx.bookingRoom.updateMany({
      where: { bookingId: booking.id, status: { in: ['RESERVED', 'ALLOCATED'] } },
      data: { status: 'CHECKED_IN' },
    });

    const updated = await tx.booking.update({
      where: { id: booking.id },
      data: {
        status: 'CHECKED_IN',
        checkedInAt: new Date(),
        paidAmount: roundMoney(paidNow),
        paymentStatus: paidNow.gte(booking.totalAmount) ? 'PAID' : paidNow.gt(0) ? 'PARTIALLY_PAID' : 'UNPAID',
      },
    });

    await recordAuditLog({
      actorId: user.id,
      actorRole: user.roles[0],
      action: 'BOOKING_CHECKED_IN',
      entityType: 'Booking',
      entityId: booking.id,
      propertyId: booking.propertyId,
      changes: { collectBalanceAmount, verifyAllAdults },
      tx,
    });

    return updated;
  });

  return bookingService.getBookingById(result.id, null, true);
}

async function checkOutBooking(user, bookingId) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: { bookingRooms: true, serviceCharges: { where: { paymentStatus: 'CHARGED_TO_ROOM' } } },
  });
  if (!booking) throw new NotFoundError('Booking not found');
  assertPropertyAccess(user, booking.propertyId);

  if (booking.status !== 'CHECKED_IN') {
    throw new BadRequestError(`Only CHECKED_IN bookings can be checked out (current: ${booking.status})`);
  }

  await prisma.$transaction(async (tx) => {
    await tx.booking.update({
      where: { id: booking.id },
      data: { status: 'CHECKED_OUT', checkedOutAt: new Date() },
    });
    await tx.bookingRoom.updateMany({
      where: { bookingId: booking.id, status: 'CHECKED_IN' },
      data: { status: 'CHECKED_OUT' },
    });

    // Mark physical rooms DIRTY and enqueue turnover housekeeping tasks
    for (const br of booking.bookingRooms) {
      if (br.roomId) {
        await tx.room.update({
          where: { id: br.roomId },
          data: { housekeepingStatus: 'DIRTY', isBookable: false },
        });
        await tx.housekeepingTask.create({
          data: {
            propertyId: booking.propertyId,
            roomId: br.roomId,
            taskType: 'TURNOVER',
            status: 'PENDING',
            priority: 'HIGH',
            notes: `Checkout turnover for ${booking.bookingReference}`,
          },
        });
      }
    }

    // Credit loyalty points if booking is PAID
    await creditPointsForCompletedStay(booking.id, tx);

    await recordAuditLog({
      actorId: user.id,
      actorRole: user.roles[0],
      action: 'BOOKING_CHECKED_OUT',
      entityType: 'Booking',
      entityId: booking.id,
      propertyId: booking.propertyId,
      tx,
    });
  });

  return bookingService.getBookingById(booking.id, null, true);
}

async function requestPriceOverride(user, bookingId, { revisedAmount, reason }) {
  const booking = await prisma.booking.findUnique({ where: { id: bookingId } });
  if (!booking) throw new NotFoundError('Booking not found');
  assertPropertyAccess(user, booking.propertyId);

  const reqRecord = await prisma.priceOverrideRequest.create({
    data: {
      bookingId,
      requestedById: user.id,
      reason,
      originalAmount: booking.totalAmount,
      revisedAmount,
      status: 'PENDING',
    },
  });

  await recordAuditLog({
    actorId: user.id,
    actorRole: user.roles[0],
    action: 'PRICE_OVERRIDE_REQUESTED',
    entityType: 'PriceOverrideRequest',
    entityId: reqRecord.id,
    propertyId: booking.propertyId,
    changes: {
      bookingId,
      originalAmount: Number(booking.totalAmount),
      revisedAmount,
      reason,
    },
  });

  return reqRecord;
}

async function reviewPriceOverride(user, overrideId, { status, reviewNotes }) {
  const overrideReq = await prisma.priceOverrideRequest.findUnique({
    where: { id: overrideId },
    include: {
      booking: {
        include: {
          payments: { where: { status: 'CAPTURED' }, orderBy: { capturedAt: 'desc' } },
        },
      },
    },
  });
  if (!overrideReq) throw new NotFoundError('Price override request not found');
  assertPropertyAccess(user, overrideReq.booking.propertyId);
  if (overrideReq.status !== 'PENDING') {
    throw new BadRequestError('Price override request has already been reviewed');
  }

  const updated = await prisma.$transaction(async (tx) => {
    const rev = await tx.priceOverrideRequest.update({
      where: { id: overrideId },
      data: {
        status,
        reviewNotes,
        approvedById: user.id,
        reviewedAt: new Date(),
      },
    });

    if (status === 'APPROVED') {
      const newTotal = toDecimal(overrideReq.revisedAmount);
      const rate = toDecimal(overrideReq.booking.exchangeRate || 1);
      const newInr =
        overrideReq.booking.currency === 'USD'
          ? roundMoney(newTotal.times(rate))
          : roundMoney(newTotal);

      const currentPaid = toDecimal(overrideReq.booking.paidAmount);
      let nextPaidAmount = currentPaid;
      let nextPaymentStatus = overrideReq.booking.paymentStatus;

      // If downward price override drops total below already-captured paidAmount,
      // initiate an automatic adjustment refund for the overpaid difference.
      if (currentPaid.gt(newTotal)) {
        const diff = currentPaid.minus(newTotal);
        const targetPayment = overrideReq.booking.payments[0];
        if (!targetPayment) {
          throw new BadRequestError('Cannot reduce total below paid amount without a captured payment record');
        }
        const diffInr =
          overrideReq.booking.currency === 'USD'
            ? roundMoney(diff.times(rate))
            : roundMoney(diff);

        await tx.refund.create({
          data: {
            paymentId: targetPayment.id,
            bookingId: overrideReq.bookingId,
            idempotencyKey: `override-refund-${overrideId}`,
            currency: overrideReq.booking.currency,
            amount: roundMoney(diff),
            reportingAmountInr: diffInr,
            reason: `Price override adjustment: ${overrideReq.reason}`,
            status: 'INITIATED',
            initiatedById: user.id,
            expectedByDate: new Date(Date.now() + 3 * 86400000),
          },
        });

        nextPaidAmount = newTotal;
        nextPaymentStatus = newTotal.eq(0) ? 'REFUNDED' : 'PARTIALLY_REFUNDED';
      } else if (currentPaid.eq(newTotal) && newTotal.gt(0)) {
        nextPaymentStatus = 'PAID';
      } else if (currentPaid.gt(0) && currentPaid.lt(newTotal)) {
        nextPaymentStatus = 'PARTIALLY_PAID';
      }

      await tx.booking.update({
        where: { id: overrideReq.bookingId },
        data: {
          totalAmount: roundMoney(newTotal),
          reportingTotalInr: newInr,
          paidAmount: roundMoney(nextPaidAmount),
          paymentStatus: nextPaymentStatus,
        },
      });
    }

    await recordAuditLog({
      actorId: user.id,
      actorRole: user.roles[0],
      action: `PRICE_OVERRIDE_${status}`,
      entityType: 'PriceOverrideRequest',
      entityId: overrideId,
      propertyId: overrideReq.booking.propertyId,
      changes: {
        requesterId: overrideReq.requestedById,
        approverId: user.id,
        reason: overrideReq.reason,
        originalAmount: Number(overrideReq.originalAmount),
        revisedAmount: Number(overrideReq.revisedAmount),
        reviewNotes,
      },
      tx,
    });

    return rev;
  });

  return updated;
}

async function inviteStaff(superAdmin, { email, firstName, lastName, roleName, propertyIds = [] }) {
  const existing = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (existing) throw new ConflictError('A user with this email already exists');

  const role = await prisma.role.findUnique({ where: { name: roleName } });
  if (!role || roleName === 'GUEST') throw new BadRequestError('Invalid staff role');

  const rawToken = crypto.randomBytes(24).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

  const invite = await prisma.staffInvitation.create({
    data: {
      email: email.toLowerCase(),
      firstName,
      lastName,
      roleId: role.id,
      propertyIds,
      tokenHash,
      invitedById: superAdmin.id,
      expiresAt: new Date(Date.now() + 72 * 3600000),
    },
    include: { role: true },
  });

  await sendEmail({
    to: invite.email,
    subject: 'VELORA Staff Portal — Your Invitation',
    text: `Hello ${firstName}, you have been invited as ${roleName}. Use invitation token ${rawToken} at ${env.clientUrl}/staff/accept-invitation to set your password.`,
    meta: { purpose: 'STAFF_INVITE', inviteToken: rawToken },
  });

  await recordAuditLog({
    actorId: superAdmin.id,
    actorRole: 'SUPER_ADMIN',
    action: 'STAFF_INVITED',
    entityType: 'StaffInvitation',
    entityId: invite.id,
    changes: { email: invite.email, roleName, propertyIds },
  });

  return {
    id: invite.id,
    email: invite.email,
    role: role.name,
    expiresAt: invite.expiresAt,
  };
}

async function deactivateStaff(superAdmin, staffUserId) {
  if (superAdmin.id === staffUserId) {
    throw new BadRequestError('Cannot deactivate your own account');
  }
  const staff = await prisma.user.findUnique({ where: { id: staffUserId } });
  if (!staff || staff.userType !== 'STAFF') throw new NotFoundError('Staff member not found');

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: staffUserId },
      data: { isActive: false },
    });
    await tx.refreshToken.updateMany({
      where: { userId: staffUserId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await tx.staffAssignment.updateMany({
      where: { userId: staffUserId },
      data: { isActive: false },
    });
    await recordAuditLog({
      actorId: superAdmin.id,
      actorRole: 'SUPER_ADMIN',
      action: 'STAFF_DEACTIVATED',
      entityType: 'User',
      entityId: staffUserId,
      changes: { email: staff.email, sessionsRevoked: true },
      tx,
    });
  });

  return { id: staffUserId, isActive: false };
}

module.exports = {
  buildPropertyScopeFilter,
  getDashboardAnalytics,
  listAdminProperties,
  updateProperty,
  reviewContentApproval,
  listRooms,
  createRoom,
  updateRoomHousekeeping,
  createRoomBlock,
  releaseRoomBlock,
  createMaintenanceRequest,
  updateMaintenanceStatus,
  listBookingsAdmin,
  createWalkInBooking,
  allocateRoom,
  checkInBooking,
  checkOutBooking,
  requestPriceOverride,
  reviewPriceOverride,
  inviteStaff,
  deactivateStaff,
};
