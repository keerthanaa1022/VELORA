const express = require('express');
const { z } = require('zod');
const bookingController = require('../controllers/booking.controller');
const validate = require('../middleware/validate');
const { authenticate, optionalAuth } = require('../middleware/auth');

const router = express.Router();

const guestSchema = z.object({
  firstName: z.string().min(1).max(80),
  lastName: z.string().min(1).max(80),
  age: z.number().int().min(0).max(120),
  email: z.string().email().optional(),
  phone: z.string().max(20).optional(),
  idType: z.string().max(40).optional(),
  idNumber: z.string().max(40).optional(),
});

const quoteBody = z.object({
  propertyId: z.string().uuid(),
  roomTypeId: z.string().uuid(),
  ratePlanId: z.string().uuid(),
  checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  roomQuantity: z.number().int().min(1).max(10).default(1),
  adultsCount: z.number().int().min(1).max(30),
  childrenCount: z.number().int().min(0).max(20).default(0),
  infantsCount: z.number().int().min(0).max(10).default(0),
  guests: z.array(guestSchema).optional().default([]),
  couponCode: z.string().max(40).nullable().optional(),
  loyaltyPointsToRedeem: z.number().int().min(0).default(0),
  currency: z.enum(['INR', 'USD']).default('INR'),
});

router.post('/quote', optionalAuth, validate({ body: quoteBody }), bookingController.quote);

router.use(authenticate);

router.post('/holds', validate({ body: quoteBody }), bookingController.createHold);

router.post(
  '/',
  validate({
    body: quoteBody.partial().extend({
      holdToken: z.string().uuid().optional(),
      paymentOption: z.enum(['FULL', 'PARTIAL_25']).default('FULL'),
      specialRequests: z.string().max(1000).optional(),
    }),
  }),
  bookingController.createBooking
);

router.get('/my', bookingController.listMyBookings);
router.get('/:id', bookingController.getBookingDetail);
router.get('/:id/invoice', bookingController.downloadInvoice);

router.patch(
  '/:id',
  validate({
    body: z.object({
      checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      specialRequests: z.string().max(1000).optional(),
    }),
  }),
  bookingController.modifyBooking
);

router.post(
  '/:id/cancel',
  validate({
    body: z.object({
      reason: z.string().max(500).optional(),
    }),
  }),
  bookingController.cancelBooking
);

module.exports = router;
