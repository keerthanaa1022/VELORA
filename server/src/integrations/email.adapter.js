const fs = require('fs');
const path = require('path');
const nodemailer = require('nodemailer');
const env = require('../config/env');
const logger = require('../config/logger');

let transporter = null;
const devOutbox = [];
const DEV_MAILBOX_FILE = path.resolve(__dirname, '../../.dev-mailbox.json');

function getTransporter() {
  if (transporter) return transporter;

  if (env.email.isConfigured) {
    transporter = nodemailer.createTransport({
      host: env.email.host,
      port: env.email.port,
      secure: env.email.secure,
      auth: {
        user: env.email.user,
        pass: env.email.pass,
      },
    });
  } else {
    transporter = nodemailer.createTransport({
      jsonTransport: true,
    });
  }

  return transporter;
}

async function sendEmail({ to, subject, text, html, attachments = [], meta = {} }) {
  const tx = getTransporter();
  const info = await tx.sendMail({
    from: env.email.from,
    to,
    subject,
    text,
    html,
    attachments,
  });

  const provider = env.email.isConfigured ? 'SMTP' : 'DEV_JSON_TRANSPORT';

  // Only store in-memory test outbox in dev/test; never log OTP codes
  if (!env.isProd) {
    const entry = {
      id: info.messageId,
      to,
      subject,
      text,
      meta,
      sentAt: new Date().toISOString(),
    };
    devOutbox.push(entry);
    if (devOutbox.length > 200) devOutbox.shift();
    if (!env.email.isConfigured) {
      try {
        fs.writeFileSync(DEV_MAILBOX_FILE, JSON.stringify(devOutbox.slice(-50), null, 2));
      } catch {
        // Ignore filesystem write issues in read-only containers
      }
    }
  }

  logger.info('Email dispatched', { to, subject, provider, messageId: info.messageId });

  return {
    provider,
    messageId: info.messageId || `dev-${Date.now()}`,
  };
}

function getDevOutbox(filterEmail = null) {
  if (env.isProd) return [];
  if (!filterEmail) return [...devOutbox];
  return devOutbox.filter((m) => m.to.toLowerCase() === filterEmail.toLowerCase());
}

function clearDevOutbox() {
  devOutbox.length = 0;
}

module.exports = {
  sendEmail,
  getDevOutbox,
  clearDevOutbox,
};
