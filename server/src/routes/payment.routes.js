const express = require('express');
const { z } = require('zod');
const paymentController = require('../controllers/payment.controller');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

// Public webhook verified strictly via HMAC signature
router.post('/webhook', paymentController.webhook);

router.post(
  '/orders',
  authenticate,
  validate({
    body: z.object({
      bookingId: z.string().uuid(),
      paymentType: z.enum(['FULL', 'ADVANCE_25', 'BALANCE_75']),
      method: z.enum(['UPI', 'CARD', 'NETBANKING', 'WALLET', 'INTERNATIONAL_CARD']).optional(),
      idempotencyKey: z.string().max(120).optional(),
    }),
  }),
  paymentController.createOrder
);

router.post(
  '/verify',
  authenticate,
  validate({
    body: z.object({
      paymentId: z.string().uuid(),
      gatewayOrderId: z.string().min(3),
      gatewayPaymentId: z.string().min(3),
      gatewaySignature: z.string().optional(),
      sandboxConfirm: z.boolean().optional(),
      method: z.enum(['UPI', 'CARD', 'NETBANKING', 'WALLET', 'INTERNATIONAL_CARD']).optional(),
    }),
  }),
  paymentController.verifyPayment
);

module.exports = router;
