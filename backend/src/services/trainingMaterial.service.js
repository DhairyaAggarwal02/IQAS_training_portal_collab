const path = require("path");
const prisma = require("../db/prisma");
const ApiError = require("../utils/apiError");
const { createAuditLog } = require("../utils/audit");
const { summarizePayments } = require("../utils/paymentSummary");
const {
  persistTrainingMaterial,
  resolveTrainingMaterial,
  removeTrainingMaterial,
} = require("../utils/certificateStorage");

const materialSelect = {
  id: true, originalName: true, mimeType: true, sizeBytes: true, uploadedAt: true,
};

const uploadMaterials = async (trainingId, files, actor, metadata) => {
  const training = await prisma.training.findUnique({ where: { id: Number(trainingId) } });
  if (!training) throw new ApiError(404, "Training not found.");
  if (!files?.length) throw new ApiError(400, "Choose at least one training material file.");
  if (files.length > 20) throw new ApiError(400, "Upload no more than 20 material files at once.");

  const stored = [];
  try {
    for (const file of files) {
      stored.push({ file, storageKey: await persistTrainingMaterial(file) });
    }
    return await prisma.$transaction(async tx => {
      const created = [];
      for (const item of stored) {
        created.push(await tx.trainingMaterial.create({
          data: {
            trainingId: training.id,
            storageKey: item.storageKey,
            originalName: path.basename(item.file.originalname).slice(0, 255),
            mimeType: item.file.mimetype || "application/octet-stream",
            sizeBytes: item.file.size || item.file.buffer.length,
            uploadedById: Number(actor.id),
          },
          select: materialSelect,
        }));
      }
      await createAuditLog(tx, {
        action: "TRAINING_UPDATED", entityType: "TRAINING", entityId: training.id,
        actor, oldValues: null,
        newValues: { addedMaterials: created.map(item => item.originalName) },
        reason: "Participant training materials uploaded.", metadata,
      });
      return created;
    });
  } catch (error) {
    await Promise.all(stored.map(item => removeTrainingMaterial(item.storageKey)));
    throw error;
  }
};

const removeMaterial = async (trainingId, materialId, actor, metadata) => {
  const material = await prisma.trainingMaterial.findFirst({
    where: { id: Number(materialId), trainingId: Number(trainingId) },
  });
  if (!material) throw new ApiError(404, "Training material not found.");
  await prisma.$transaction(async tx => {
    await tx.trainingMaterial.delete({ where: { id: material.id } });
    await createAuditLog(tx, {
      action: "TRAINING_UPDATED", entityType: "TRAINING", entityId: material.trainingId,
      actor, oldValues: { removedMaterial: material.originalName },
      newValues: null, reason: "Participant training material removed.", metadata,
    });
  });
  await removeTrainingMaterial(material.storageKey);
  return { id: material.id, removed: true };
};

const assertMaterialAccess = async (training, actor) => {
  if (actor.role !== "USER") return;
  const application = await prisma.application.findFirst({
    where: { trainingId: training.id, userId: Number(actor.id), status: "APPROVED" },
    include: {
      payments: true, feedback: true, feedbackSubmissions: true,
      certificates: { where: { status: "VALID" }, select: { id: true } },
    },
  });
  if ((!application?.feedback && !application?.feedbackSubmissions?.length) || !application.certificates.length) {
    throw new ApiError(403, "Certificate access must be unlocked before downloading training material.");
  }
  const requiresPayment = Number(application.feeAmount ?? training.price) > 0;
  if (requiresPayment && !application.paymentWaived && !summarizePayments(application).fullyPaid) {
    throw new ApiError(403, "Complete payment before downloading training material.");
  }
};

const getMaterialFile = async (trainingId, materialId, actor) => {
  const training = await prisma.training.findUnique({ where: { id: Number(trainingId) } });
  if (!training) throw new ApiError(404, "Training not found.");
  await assertMaterialAccess(training, actor);
  const material = await prisma.trainingMaterial.findFirst({
    where: { id: Number(materialId), trainingId: training.id },
  });
  if (!material) throw new ApiError(404, "Training material not found.");
  const filePath = resolveTrainingMaterial(material.storageKey);
  if (!filePath) throw new ApiError(404, "The training material file is unavailable.");
  return {
    filePath,
    filename: material.originalName,
    mimeType: material.mimeType || "application/octet-stream",
  };
};

module.exports = { uploadMaterials, removeMaterial, getMaterialFile, materialSelect };
