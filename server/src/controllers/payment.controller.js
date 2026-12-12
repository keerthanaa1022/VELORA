const paymentService = require('../services/payment.service');
const razorpayAdapter = require('../integrations/razorpay.adapter');
const env = require('../config/env');

async function createOrder(req, res, next) {
  try {
    const data = await paymentService.createPaymentOrder({
      bookingId: req.body.bookingId,
      userId: req.user.id,
      paymentType: req.body.paymentType,
      method: req.body.method,
      idempotencyKey: req.body.idempotencyKey,
    });
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function verifyPayment(req, res, next) {
  try {
    let signature = req.body.gatewaySignature;
    // In explicit local sandbox test mode, allow client sandbox checkout modal to request test-signed verification ONLY if sandboxConfirm flag is used when Razorpay keys are unconfigured
    if (!signature && req.body.sandboxConfirm === true && !env.isProd && !razorpayAdapter.isLiveConfigured()) {
      signature = razorpayAdapter.computeSignature(req.body.gatewayOrderId, req.body.gatewayPaymentId);
    }

    const data = await paymentService.verifyAndCapturePayment({
      paymentId: req.body.paymentId,
      gatewayOrderId: req.body.gatewayOrderId,
      gatewayPaymentId: req.body.gatewayPaymentId,
      gatewaySignature: signature,
      method: req.body.method,
      actorId: req.user.id,
    });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

async function webhook(req, res, next) {
  try {
    const rawBody = req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(req.body);
    const signature = req.headers['x-razorpay-signature'];
    const data = await paymentService.processWebhook({
      rawBody,
      signature,
      payload: req.body,
    });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  createOrder,
  verifyPayment,
  webhook,
};
