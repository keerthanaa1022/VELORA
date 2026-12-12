const express = require('express');
const { z } = require('zod');
const { v4: uuidv4 } = require('uuid');
const prisma = require('../config/prisma');
const validate = require('../middleware/validate');
const { authenticate, requirePermission, assertPropertyAccess } = require('../middleware/auth');
const { recordAuditLog } = require('../services/audit.service');
const { queueAndSendNotification } = require('../services/notification.service');
const { mulMoney, percentOf, addMoney, roundMoney } = require('../utils/money');
const { BadRequestError, ForbiddenError, NotFoundError } = require('../utils/errors');

const router = express.Router();

// Public/Guest view services for a property
router.get('/property/:propertyId', async (req, res, next) => {
  try {
    const services = await prisma.hotelService.findMany({
      where: { propertyId: req.params.propertyId, ...(req.query.includeUnavailable === 'true' ? {} : { isAvailable: true }) },
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
    });
    res.json({
      success: true,
      data: services.map((s) => ({ ...s, priceInr: Number(s.priceInr) })),
    });
  } catch (err) {
    next(err);
  }
});

router.use(authenticate);

// Guest: view my service requests
router.get('/requests/my', async (req, res, next) => {
  try {
    const requests = await prisma.serviceRequest.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: 'desc' },
      include: {
        hotelService: true,
        property: { select: { name: true, city: true } },
        booking: { select: { bookingReference: true } },
        serviceCharge: true,
      },
    });
    res.json({ success: true, data: requests });
  } catch (err) {
    next(err);
  }
});

// Guest: submit service request (Pay Now or Room Charge; prevents duplicate ServiceCharge via unique serviceRequestId)
router.post(
  '/requests',
  validate({
    body: z.object({
      bookingId: z.string().uuid(),
      hotelServiceId: z.string().uuid(),
      quantity: z.number().int().min(1).max(20).default(1),
      scheduledFor: z.string().datetime().optional(),
      notes: z.string().max(500).optional(),
      paymentMode: z.enum(['PAY_NOW', 'ROOM_CHARGE']).default('ROOM_CHARGE'),
    }),
  }),
  async (req, res, next) => {
    try {
      const booking = await prisma.booking.findUnique({ where: { id: req.body.bookingId } });
      if (!booking) throw new NotFoundError('Booking not found');
      if (booking.guestId !== req.user.id && req.user.userType !== 'STAFF') {
        throw new ForbiddenError();
      }
      if (!['CONFIRMED', 'CHECKED_IN'].includes(booking.status)) {
        throw new BadRequestError('Services can only be requested for CONFIRMED or CHECKED_IN stays');
      }

      const service = await prisma.hotelService.findUnique({ where: { id: req.body.hotelServiceId } });
      if (!service || !service.isAvailable || service.propertyId !== booking.propertyId) {
        throw new BadRequestError('Requested service is unavailable at this property');
      }

      if (req.body.paymentMode === 'ROOM_CHARGE' && !service.isRoomChargeEligible) {
        throw new BadRequestError('This service must be paid immediately and is not eligible for room charge');
      }

      const baseAmt = mulMoney(service.priceInr, req.body.quantity);
      const taxAmt = percentOf(baseAmt, 18);
      const totalAmt = addMoney(baseAmt, taxAmt);

      const created = await prisma.$transaction(async (tx) => {
        const sr = await tx.serviceRequest.create({
          data: {
            requestNumber: `SRV-${uuidv4().slice(0, 8).toUpperCase()}`,
            propertyId: booking.propertyId,
            bookingId: booking.id,
            hotelServiceId: service.id,
            userId: booking.guestId,
            quantity: req.body.quantity,
            scheduledFor: req.body.scheduledFor ? new Date(req.body.scheduledFor) : null,
            notes: req.body.notes || null,
            paymentMode: req.body.paymentMode,
            status: 'REQUESTED',
          },
        });

        await tx.serviceCharge.create({
          data: {
            serviceRequestId: sr.id,
            bookingId: booking.id,
            amountInr: roundMoney(baseAmt),
            taxInr: roundMoney(taxAmt),
            totalInr: roundMoney(totalAmt),
            paymentStatus: req.body.paymentMode === 'ROOM_CHARGE' ? 'CHARGED_TO_ROOM' : 'PENDING',
          },
        });

        await recordAuditLog({
          actorId: req.user.id,
          action: 'SERVICE_REQUEST_CREATED',
          entityType: 'ServiceRequest',
          entityId: sr.id,
          propertyId: booking.propertyId,
          changes: { serviceName: service.name, quantity: req.body.quantity, totalInr: roundMoney(totalAmt) },
          tx,
        });

        return sr;
      });

      const full = await prisma.serviceRequest.findUnique({
        where: { id: created.id },
        include: { hotelService: true, serviceCharge: true },
      });

      res.status(201).json({ success: true, data: full });
    } catch (err) {
      next(err);
    }
  }
);

// Guest: cancel service request ONLY before staff acceptance (Business Rule #8)
router.post('/requests/:id/cancel', async (req, res, next) => {
  try {
    const sr = await prisma.serviceRequest.findUnique({
      where: { id: req.params.id },
      include: { serviceCharge: true },
    });
    if (!sr) throw new NotFoundError('Service request not found');

    const isStaff = req.user.userType === 'STAFF' && req.user.permissions.includes('services:manage');
    if (!isStaff && sr.userId !== req.user.id) throw new ForbiddenError();

    if (!isStaff && sr.status !== 'REQUESTED') {
      throw new BadRequestError(
        'Service request has already been accepted by staff. Please contact hotel reception to cancel.'
      );
    }
    if (['COMPLETED', 'CANCELLED'].includes(sr.status)) {
      throw new BadRequestError(`Cannot cancel service request in ${sr.status} status`);
    }

    const updated = await prisma.$transaction(async (tx) => {
      const s = await tx.serviceRequest.update({
        where: { id: sr.id },
        data: { status: 'CANCELLED', cancelledAt: new Date() },
      });
      if (sr.serviceCharge && sr.serviceCharge.paymentStatus !== 'PAID') {
        await tx.serviceCharge.update({
          where: { id: sr.serviceCharge.id },
          data: { paymentStatus: 'WAIVED' },
        });
      }
      return s;
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

// Staff: settle PAY_NOW service charge or manage service catalog & requests
router.post('/requests/:id/pay', async (req, res, next) => {
  try {
    const sr = await prisma.serviceRequest.findUnique({
      where: { id: req.params.id },
      include: { serviceCharge: true },
    });
    if (!sr) throw new NotFoundError('Service request not found');
    if (sr.userId !== req.user.id && req.user.userType !== 'STAFF') throw new ForbiddenError();
    if (!sr.serviceCharge) throw new NotFoundError('Charge record missing');
    if (sr.serviceCharge.paymentStatus === 'PAID') {
      throw new BadRequestError('Service charge is already paid (duplicate payment prevented)');
    }

    const updated = await prisma.serviceCharge.update({
      where: { id: sr.serviceCharge.id },
      data: { paymentStatus: 'PAID' },
    });
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/requests/:id/status',
  requirePermission('services:manage'),
  validate({
    body: z.object({
      status: z.enum(['ACCEPTED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']),
      assignedToId: z.string().uuid().optional(),
    }),
  }),
  async (req, res, next) => {
    try {
      const sr = await prisma.serviceRequest.findUnique({ where: { id: req.params.id } });
      if (!sr) throw new NotFoundError('Service request not found');
      assertPropertyAccess(req.user, sr.propertyId);

      const updated = await prisma.serviceRequest.update({
        where: { id: sr.id },
        data: {
          status: req.body.status,
          ...(req.body.assignedToId ? { assignedToId: req.body.assignedToId } : {}),
          ...(req.body.status === 'ACCEPTED' ? { acceptedAt: new Date() } : {}),
          ...(req.body.status === 'COMPLETED' ? { completedAt: new Date() } : {}),
          ...(req.body.status === 'CANCELLED' ? { cancelledAt: new Date() } : {}),
        },
        include: { hotelService: true, serviceCharge: true },
      });

      await queueAndSendNotification({
        userId: sr.userId,
        bookingId: sr.bookingId,
        eventType: 'SERVICE_UPDATE',
        subject: `Service Request ${sr.requestNumber} — ${req.body.status}`,
        body: `Your request for ${updated.hotelService.name} is now ${req.body.status}.`,
      });

      res.json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/catalog',
  requirePermission('services:manage'),
  validate({
    body: z.object({
      propertyId: z.string().uuid(),
      category: z.enum(['ROOM_SERVICE', 'SPA', 'LAUNDRY', 'AIRPORT_TRANSFER', 'SPECIAL_ARRANGEMENT']),
      name: z.string().min(2).max(120),
      description: z.string().min(5).max(500),
      priceInr: z.number().positive(),
      isAvailable: z.boolean().default(true),
      isRoomChargeEligible: z.boolean().default(true),
      openingHours: z.string().max(100).optional(),
    }),
  }),
  async (req, res, next) => {
    try {
      assertPropertyAccess(req.user, req.body.propertyId);
      const service = await prisma.hotelService.create({ data: req.body });
      res.status(201).json({ success: true, data: service });
    } catch (err) {
      next(err);
    }
  }
);

module.exports = router;
