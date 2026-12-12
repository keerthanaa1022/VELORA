const SENSITIVE_KEYS = new Set([
  'password',
  'passwordhash',
  'newpassword',
  'currentpassword',
  'otp',
  'code',
  'codehash',
  'token',
  'refreshtoken',
  'accesstoken',
  'secret',
  'apikey',
  'cardnumber',
  'cvv',
  'authorization',
]);

function redactObject(value) {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(redactObject);
  if (typeof value !== 'object') return value;

  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (SENSITIVE_KEYS.has(k.toLowerCase())) {
      out[k] = '[REDACTED]';
    } else if (typeof v === 'object' && v !== null) {
      out[k] = redactObject(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

const logger = {
  info(message, meta) {
    if (process.env.NODE_ENV === 'test') return;
    console.log(JSON.stringify({ level: 'info', timestamp: new Date().toISOString(), message, ...(meta ? { meta: redactObject(meta) } : {}) }));
  },
  warn(message, meta) {
    if (process.env.NODE_ENV === 'test') return;
    console.warn(JSON.stringify({ level: 'warn', timestamp: new Date().toISOString(), message, ...(meta ? { meta: redactObject(meta) } : {}) }));
  },
  error(message, meta) {
    console.error(JSON.stringify({ level: 'error', timestamp: new Date().toISOString(), message, ...(meta ? { meta: redactObject(meta) } : {}) }));
  },
  redactObject,
};

module.exports = logger;
