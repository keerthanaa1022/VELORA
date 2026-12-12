import api, { extractErrorMessage } from '../services/api';

let scriptPromise = null;

export function loadRazorpayScript() {
  if (typeof window !== 'undefined' && window.Razorpay) {
    return Promise.resolve(true);
  }
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => resolve(true);
      script.onerror = () => {
        scriptPromise = null;
        reject(new Error('Failed to load Razorpay Checkout SDK'));
      };
      document.body.appendChild(script);
    });
  }
  return scriptPromise;
}

export function sanitizeContact(phone) {
  if (!phone) return '';
  return String(phone).replace(/[^+\d]/g, '');
}

/**
 * Prioritizes the guest's chosen payment method in Razorpay Standard Checkout
 * while keeping show_default_blocks: true so ALL supported methods (Cards,
 * Netbanking, Wallets, UPI, Pay Later) remain enabled and accessible.
 */
export function buildRazorpayDisplayConfig(paymentMethod) {
  const methodMap = {
    CARD: { name: 'Pay with Card', instruments: [{ method: 'card' }] },
    INTERNATIONAL_CARD: { name: 'Pay with International Card', instruments: [{ method: 'card' }] },
    NETBANKING: { name: 'Pay via Netbanking', instruments: [{ method: 'netbanking' }] },
    WALLET: { name: 'Pay via Wallet', instruments: [{ method: 'wallet' }] },
    UPI: { name: 'Pay via UPI ID / App', instruments: [{ method: 'upi' }] },
  };

  const preferred = methodMap[paymentMethod];
  if (!preferred) return undefined;

  return {
    display: {
      blocks: {
        preferred,
      },
      sequence: ['block.preferred'],
      preferences: {
        show_default_blocks: true,
      },
    },
  };
}

/**
 * Executes either Razorpay Standard Checkout modal (when mode === 'razorpay')
 * or local HMAC-verified Sandbox checkout (when mode === 'sandbox').
 */
export async function launchCheckoutAndVerify({
  paymentOrder,
  bookingReference,
  user,
  paymentMethod,
  onSuccess,
  onError,
  onDismiss,
}) {
  const { payment, gatewayOrder } = paymentOrder;

  if (gatewayOrder.mode === 'sandbox') {
    const res = await api.post('/payments/verify', {
      paymentId: payment.id,
      gatewayOrderId: gatewayOrder.orderId,
      gatewayPaymentId: `pay_sandbox_${Date.now()}`,
      sandboxConfirm: true,
      method: paymentMethod,
    });
    await onSuccess(res.data.data);
    return;
  }

  await loadRazorpayScript();

  const config = buildRazorpayDisplayConfig(paymentMethod);
  const options = {
    key: gatewayOrder.keyId,
    amount: gatewayOrder.amount,
    currency: gatewayOrder.currency,
    name: 'VELORA Hotels & Resorts',
    description: `Reservation ${bookingReference}`,
    order_id: gatewayOrder.orderId,
    prefill: {
      name: user ? `${user.firstName} ${user.lastName}`.trim() : '',
      email: user?.email || '',
      contact: sanitizeContact(user?.phone),
    },
    ...(config ? { config } : {}),
    theme: {
      color: '#183D35',
    },
    handler: async (response) => {
      try {
        const res = await api.post('/payments/verify', {
          paymentId: payment.id,
          gatewayOrderId: response.razorpay_order_id,
          gatewayPaymentId: response.razorpay_payment_id,
          gatewaySignature: response.razorpay_signature,
          method: paymentMethod,
        });
        await onSuccess(res.data.data);
      } catch (err) {
        onError(extractErrorMessage(err, 'Payment signature verification failed'));
      }
    },
    modal: {
      ondismiss: () => {
        if (onDismiss) onDismiss();
      },
    },
  };

  const rzp = new window.Razorpay(options);

  rzp.on('payment.failed', (resp) => {
    const msg = resp?.error?.description || 'Payment failed in Razorpay Checkout';
    onError(msg);
  });

  rzp.open();
}
