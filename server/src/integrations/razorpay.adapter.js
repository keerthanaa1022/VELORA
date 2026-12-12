const crypto = require('crypto');
const Razorpay = require('razorpay');
const env = require('../config/env');

let razorpayClient = null;
const SANDBOX_TEST_SECRET = 'velora_sandbox_test_only_secret';

function getClient() {
  if (!env.razorpay.isConfigured) return null;
  if (!razorpayClient) {
    razorpayClient = new Razorpay({
      key_id: env.razorpay.keyId,
      key_secret: env.razorpay.keySecret,
    });
  }
  return razorpayClient;
}

function getActiveSecret() {
  if (env.razorpay.isConfigured) return env.razorpay.keySecret;
  if (!env.isProd) return SANDBOX_TEST_SECRET;
  throw new Error('Razorpay credentials are required in production');
}

function getWebhookSecret() {
  if (env.razorpay.webhookSecret) return env.razorpay.webhookSecret;
  if (!env.isProd) return SANDBOX_TEST_SECRET;
  throw new Error('RAZORPAY_WEBHOOK_SECRET is required in production');
}

async function createOrder({ amountMinorUnits, currency, receipt, notes = {} }) {
  const client = getClient();
  if (client) {
    const order = await client.orders.create({
      amount: amountMinorUnits,
      currency,
      receipt,
      notes,
    });
    return {
      mode: 'razorpay',
      gateway: 'RAZORPAY',
      keyId: env.razorpay.keyId,
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      internationalSupported: true,
    };
  }

  if (env.isProd) {
    throw new Error('Payment gateway credentials are not configured');
  }

  // Documented Sandbox Test Order
  const sandboxOrderId = `order_sandbox_${crypto.randomBytes(8).toString('hex')}`;
  return {
    mode: 'sandbox',
    gateway: 'SANDBOX',
    keyId: 'rzp_test_velora_sandbox',
    orderId: sandboxOrderId,
    amount: amountMinorUnits,
    currency,
    internationalSupported: false,
    note: 'Razorpay credentials not supplied; running in local HMAC-verified Sandbox Test Mode.',
  };
}

function computeSignature(orderId, paymentId) {
  const secret = getActiveSecret();
  return crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
}

function verifyPaymentSignature({ orderId, paymentId, signature }) {
  if (!orderId || !paymentId || !signature) return false;
  const expected = computeSignature(orderId, paymentId);
  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(String(signature), 'utf8');
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

function verifyWebhookSignature(rawBodyString, providedSignature) {
  if (!rawBodyString || !providedSignature) return false;
  const secret = getWebhookSecret();
  const expected = crypto.createHmac('sha256', secret).update(rawBodyString).digest('hex');
  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(String(providedSignature), 'utf8');
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

async function createRefund({ paymentId, amountMinorUnits, notes = {} }) {
  const client = getClient();
  if (client && !String(paymentId).startsWith('pay_sandbox_')) {
    const refund = await client.payments.refund(paymentId, {
      amount: amountMinorUnits,
      notes,
    });
    return {
      gatewayRefundId: refund.id,
      status: refund.status === 'processed' ? 'PROCESSED' : 'INITIATED',
    };
  }

  return {
    gatewayRefundId: `rfnd_sandbox_${crypto.randomBytes(6).toString('hex')}`,
    status: 'INITIATED',
  };
}

module.exports = {
  createOrder,
  computeSignature,
  verifyPaymentSignature,
  verifyWebhookSignature,
  createRefund,
  isLiveConfigured: () => env.razorpay.isConfigured,
};
