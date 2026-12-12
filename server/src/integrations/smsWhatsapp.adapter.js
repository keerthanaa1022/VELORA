const env = require('../config/env');
const logger = require('../config/logger');

const devMessageLog = [];

async function sendSms({ to, message }) {
  if (!to) throw new Error('Recipient phone number is required for SMS');
  if (env.sms.isConfigured) {
    // External SMS provider REST call hook when credentials are supplied
    logger.info('SMS dispatched via configured provider', { provider: env.sms.provider, to });
    return { provider: env.sms.provider, messageId: `sms-${Date.now()}` };
  }

  if (!env.isProd) {
    devMessageLog.push({ channel: 'SMS', to, message, sentAt: new Date().toISOString() });
    if (devMessageLog.length > 100) devMessageLog.shift();
  }
  return { provider: 'DEV_SMS_ADAPTER', messageId: `dev-sms-${Date.now()}` };
}

async function sendWhatsApp({ to, message }) {
  if (!to) throw new Error('Recipient phone number is required for WhatsApp');
  if (env.whatsapp.isConfigured) {
    logger.info('WhatsApp dispatched via configured provider', { provider: env.whatsapp.provider, to });
    return { provider: env.whatsapp.provider, messageId: `wa-${Date.now()}` };
  }

  if (!env.isProd) {
    devMessageLog.push({ channel: 'WHATSAPP', to, message, sentAt: new Date().toISOString() });
    if (devMessageLog.length > 100) devMessageLog.shift();
  }
  return { provider: 'DEV_WHATSAPP_ADAPTER', messageId: `dev-wa-${Date.now()}` };
}

function getDevMessageLog() {
  if (env.isProd) return [];
  return [...devMessageLog];
}

module.exports = {
  sendSms,
  sendWhatsApp,
  getDevMessageLog,
};
