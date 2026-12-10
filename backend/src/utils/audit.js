const ALERT_ACTIONS = new Set([
  "ROLE_CHANGED", "SUPER_ADMIN_CREATED", "PAYMENT_SETTINGS_UPDATED", "ADMIN_TOTP_RESET",
  "TRAINER_DEACTIVATED", "CERTIFICATE_REISSUED", "RETROACTIVE_ENROLLMENT",
]);

const createAuditLog = async (tx, {
  action,
  entityType,
  entityId,
  actor,
  targetUserId = null,
  oldValues = null,
  newValues = null,
  reason = null,
  metadata = {},
}) => {
  const audit = await tx.auditLog.create({
    data: {
      action,
      entityType,
      entityId: String(entityId),
      actorId: Number(actor.id),
      actorRole: actor.role,
      targetUserId: targetUserId ? Number(targetUserId) : null,
      oldValues,
      newValues,
      reason: reason ? String(reason).trim().slice(0, 1000) : null,
      ipAddress: metadata.ipAddress ? String(metadata.ipAddress).slice(0, 100) : null,
      userAgent: metadata.userAgent ? String(metadata.userAgent).slice(0, 500) : null,
    },
  });
  if (ALERT_ACTIONS.has(action) || (action === 'MANAGED_ACCOUNT_ACTION' && ['ACCOUNT_CONVERTED', 'MANAGEMENT_REASSIGNED', 'SELF_REVIEW_EXCEPTION'].includes(reason))) {
    await tx.operationalEvent.create({
      data: {
        level: "WARNING", source: "SECURITY_AUDIT",
        message: `${action.replaceAll("_", " ")} by ${actor.role}`,
        context: { auditLogId: audit.id, actorId: Number(actor.id), entityType, entityId: String(entityId), targetUserId: targetUserId ? Number(targetUserId) : null },
      },
    });
  }
  return audit;
};

const getAuditMetadata = (req) => ({
  ipAddress: req.ip,
  userAgent: req.get("user-agent") || null,
});

module.exports = {
  createAuditLog,
  getAuditMetadata,
};
