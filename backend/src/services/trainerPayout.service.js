const prisma = require("../db/prisma");
const ApiError = require("../utils/apiError");
const { createAuditLog } = require("../utils/audit");
const {
  persistTrainerPayoutProof,
  removeTrainerPayoutProof,
} = require("../utils/uploadStorage");

const payoutInclude = {
  training: {
    select: {
      id: true,
      title: true,
      trainingDate: true,
      startTime: true,
      endTime: true,
      timezone: true,
      mode: true,
      status: true,
      isActive: true,
    },
  },
  assessorCourse: {
    select: {
      id: true,
      pathway: true,
      title: true,
      scheduleType: true,
      startTime: true,
      endTime: true,
      timezone: true,
      mode: true,
      status: true,
    },
  },
  trainer: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
    },
  },
  paidBy: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
    },
  },
};

const withEligibility = (payout) => {
  const programme = payout.training || payout.assessorCourse;
  const isGeneral = Boolean(payout.training);
  return {
    ...payout,
    programme,
    programmeType: isGeneral ? "GENERAL" : payout.assessorCourse?.pathway,
    paymentEligible: Boolean(programme?.endTime)
      && new Date(programme.endTime) <= new Date()
      && (isGeneral
        ? payout.training.status === "ACTIVE" && payout.training.isActive
        : payout.assessorCourse.status !== "CANCELLED"),
  };
};

const getAllTrainerPayouts = async () => {
  const payouts = await prisma.trainerPayout.findMany({
    include: payoutInclude,
    orderBy: { createdAt: "desc" },
  });
  return payouts.map(withEligibility);
};

const getMyTrainerPayouts = async (trainerId) => {
  const payouts = await prisma.trainerPayout.findMany({
    where: { trainerId: Number(trainerId) },
    include: payoutInclude,
    orderBy: { createdAt: "desc" },
  });
  return payouts.map(withEligibility);
};

const recordTrainerPayout = async (
  payoutId,
  actor,
  file,
  metadata,
  remarks
) => {
  if (!file) throw new ApiError(400, "Payment proof is required.");
  const proofUrl = await persistTrainerPayoutProof(file);

  try {
    return await prisma.$transaction(async (tx) => {
      const payout = await tx.trainerPayout.findUnique({
        where: { id: Number(payoutId) },
        include: payoutInclude,
      });
      if (!payout) throw new ApiError(404, "Trainer payout not found.");
      if (payout.status === "PAID") {
        throw new ApiError(400, "This trainer payout has already been recorded.");
      }
      if (!withEligibility(payout).paymentEligible) throw new ApiError(400, "Trainer payout can only be recorded after the programme is completed.");

      const updated = await tx.trainerPayout.update({
        where: { id: payout.id },
        data: {
          status: "PAID",
          proofUrl,
          paidAt: new Date(),
          paidById: Number(actor.id),
          remarks: String(remarks || "").trim().slice(0, 1000) || null,
        },
        include: payoutInclude,
      });
      await createAuditLog(tx, {
        action: "TRAINER_PAYOUT_RECORDED",
        entityType: "TRAINER_PAYOUT",
        entityId: payout.id,
        actor,
        targetUserId: payout.trainerId,
        oldValues: { status: payout.status },
        newValues: {
          status: "PAID",
          amount: Number(payout.amount),
          trainingId: payout.trainingId,
          assessorCourseId: payout.assessorCourseId,
        },
        reason: remarks,
        metadata,
      });
      return withEligibility(updated);
    });
  } catch (error) {
    await removeTrainerPayoutProof(proofUrl);
    throw error;
  }
};

const getTrainerPayoutForProof = async (payoutId, actor) => {
  const payout = await prisma.trainerPayout.findUnique({
    where: { id: Number(payoutId) },
  });
  if (!payout) throw new ApiError(404, "Trainer payout not found.");
  const isAdmin = ["ADMIN", "SUPER_ADMIN"].includes(actor.role);
  if (!isAdmin && !(actor.role === "TRAINER" && payout.trainerId === Number(actor.id))) {
    throw new ApiError(403, "You are not authorized to view this payment proof.");
  }
  if (!payout.proofUrl) throw new ApiError(404, "Payment proof not found.");
  return payout;
};

module.exports = {
  getAllTrainerPayouts,
  getMyTrainerPayouts,
  recordTrainerPayout,
  getTrainerPayoutForProof,
};
