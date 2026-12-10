const prisma = require("../db/prisma");
const ApiError = require("../utils/apiError");

const AUDIT_ACTIONS = [
  "ROLE_CHANGED",
  "TRAINER_ACTIVATED",
  "TRAINER_DEACTIVATED",
  "PAYMENT_APPROVED",
  "PAYMENT_REJECTED",
  "PAYMENT_WAIVED",
  "TRAINING_CANCELLED",
  "TRAINING_UNCANCELLED",
  "TRAINING_UPDATED",
  "COMPLIMENTARY_REGISTRATION",
  "CERTIFICATE_ISSUED",
  "CERTIFICATE_REISSUED",
  "CERTIFICATE_WITHHELD",
  "CERTIFICATE_RELEASED",
  "TRAINER_INVITED",
  "TRAINER_INVITATION_ACCEPTED",
  "TRAINER_INVITATION_REJECTED",
  "TRAINER_REMOVED",
  "TRAINER_PAYOUT_RECORDED",
  "CERTIFICATE_DISPLAY_NAME_CHANGED",
  "SUPER_ADMIN_CREATED",
  "ADMIN_LATE_ENROLLMENT",
  "RETROACTIVE_ENROLLMENT",
  "ATTENDANCE_CONFIRMED",
  "PAYMENT_SETTINGS_UPDATED",
  "TRAINER_ACCOUNT_INVITED",
  "TRAINER_VERIFICATION_SUBMITTED",
  "TRAINER_VERIFICATION_APPROVED",
  "TRAINER_VERIFICATION_CHANGES_REQUESTED",
  "TRAINER_VERIFICATION_REJECTED",
  "TRAINER_PROFILE_CHANGE_SUBMITTED",
  "TRAINER_PROFILE_CHANGE_APPROVED",
  "TRAINER_PROFILE_CHANGE_CHANGES_REQUESTED",
  "TRAINER_PROFILE_CHANGE_REJECTED",
  "TRAINER_PROFILE_CHANGE_WITHDRAWN",
  "ADMIN_TOTP_RESET",
  "SESSION_REPLACED",
];

const getAuditLogs = async (query) => {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 25));
  const where = {};

  if (query.action) {
    if (!AUDIT_ACTIONS.includes(query.action)) {
      throw new ApiError(400, "Invalid audit action.");
    }
    where.action = query.action;
  }
  if (query.actorId) where.actorId = Number(query.actorId);
  if (query.targetUserId) where.targetUserId = Number(query.targetUserId);
  if (query.entityType) where.entityType = String(query.entityType).trim().toUpperCase();
  if (query.search) {
    const search = String(query.search).trim().slice(0, 100);
    if (search) {
      where.OR = [
        { entityId: { contains: search, mode: "insensitive" } },
        { entityType: { contains: search, mode: "insensitive" } },
        { reason: { contains: search, mode: "insensitive" } },
        { actor: { is: { firstName: { contains: search, mode: "insensitive" } } } },
        { actor: { is: { lastName: { contains: search, mode: "insensitive" } } } },
        { actor: { is: { email: { contains: search, mode: "insensitive" } } } },
      ];
    }
  }
  if (query.from || query.to) {
    where.createdAt = {};
    if (query.from) {
      const from = new Date(query.from);
      if (Number.isNaN(from.getTime())) throw new ApiError(400, "Invalid start date.");
      where.createdAt.gte = from;
    }
    if (query.to) {
      const to = new Date(query.to);
      if (Number.isNaN(to.getTime())) throw new ApiError(400, "Invalid end date.");
      where.createdAt.lte = to;
    }
  }

  const [logs, total] = await prisma.$transaction([
    prisma.auditLog.findMany({
      where,
      include: {
        actor: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            role: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.auditLog.count({ where }),
  ]);

  return {
    logs,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
    },
    actions: AUDIT_ACTIONS,
  };
};

module.exports = {
  AUDIT_ACTIONS,
  getAuditLogs,
};
