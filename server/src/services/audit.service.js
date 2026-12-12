const prisma = require('../config/prisma');
const logger = require('../config/logger');

const SEVEN_YEARS_MS = 7 * 365 * 24 * 60 * 60 * 1000;

async function recordAuditLog({
  actorId = null,
  actorRole = null,
  action,
  entityType,
  entityId,
  propertyId = null,
  changes = null,
  ipAddress = null,
  userAgent = null,
  tx = null,
}) {
  const client = tx || prisma;
  const sanitizedChanges = changes ? logger.redactObject(changes) : null;
  const retentionUntil = new Date(Date.now() + SEVEN_YEARS_MS);

  return client.auditLog.create({
    data: {
      actorId,
      actorRole,
      action,
      entityType,
      entityId: String(entityId),
      propertyId,
      changesJson: sanitizedChanges,
      ipAddress,
      userAgent,
      retentionUntil,
    },
  });
}

module.exports = {
  recordAuditLog,
};
