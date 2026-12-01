async function recordAuditEvent({
  AuditLog,
  action,
  actorUserId = null,
  targetUserId = null,
  metadata = null,
  transaction,
}) {
  if (!AuditLog) {
    throw new Error('Audit logging is unavailable');
  }

  return AuditLog.create({
    action,
    actorUserId,
    targetUserId,
    metadata,
  }, transaction ? { transaction } : undefined);
}

module.exports = { recordAuditEvent };
