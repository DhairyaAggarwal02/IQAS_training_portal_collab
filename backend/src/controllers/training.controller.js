const trainingService = require("../services/training.service");

const ApiResponse = require("../utils/apiResponse");
const asyncHandler = require("../utils/asyncHandler");
const { getAuditMetadata } = require("../utils/audit");
const trainingMaterialService = require("../services/trainingMaterial.service");
const trainingImageService = require("../services/trainingImage.service");

const normalizeMultipartTrainingBody = (body) => {
  if (typeof body.trainerOffers === "string") {
    try {
      body.trainerOffers = JSON.parse(body.trainerOffers);
    } catch {
      body.trainerOffers = [];
    }
  }
  return body;
};

const createTraining = asyncHandler(async (req, res) => {
  const body = normalizeMultipartTrainingBody(req.body);
  const uploadedImageUrl = await trainingImageService.saveTrainingImage(req.file);
  if (uploadedImageUrl) body.imageUrl = uploadedImageUrl;
  let training;
  try {
    training = await trainingService.createTraining(body, req.user);
  } catch (error) {
    if (uploadedImageUrl) await trainingImageService.removeTrainingImage(uploadedImageUrl);
    throw error;
  }

  return res.status(201).json(
    new ApiResponse(
      201,
      training,
      "Training created successfully."
    )
  );
});

const getAllTrainings = asyncHandler(async (req, res) => {
  const trainings = await trainingService.getAllTrainings();

  return res.status(200).json(
    new ApiResponse(
      200,
      trainings,
      "Trainings fetched successfully."
    )
  );
});

const getAllTrainingsAdmin = asyncHandler(async (req, res) => {
  const trainings = await trainingService.getAllTrainings({
    trainingId: req.query.trainingId,
    includeMeetingLink: true,
    includeCancelled: true,
    includeApplicationCount: true,
    includeTrainerInvitations: true,
  });
  return res.status(200).json(
    new ApiResponse(200, trainings, "Trainings fetched successfully.")
  );
});

const getTrainingById = asyncHandler(async (req, res) => {
  const training = await trainingService.getTrainingById(req.params.id);

  return res.status(200).json(
    new ApiResponse(
      200,
      training,
      "Training fetched successfully."
    )
  );
});

const getTrainerTrainings = asyncHandler(async (req, res) => {
  const trainings = await trainingService.getTrainerTrainings(req.user.id);

  return res.status(200).json(
    new ApiResponse(200, trainings, "Assigned trainings fetched successfully.")
  );
});

const getTrainerInvitations = asyncHandler(async (req, res) => {
  const invitations = await trainingService.getTrainerInvitations(req.user.id);
  return res.status(200).json(
    new ApiResponse(200, invitations, "Trainer assignment requests fetched successfully.")
  );
});

const respondToTrainerInvitation = asyncHandler(async (req, res) => {
  const invitation = await trainingService.respondToTrainerInvitation(
    req.params.id,
    req.user.id,
    req.body.accepted,
    req.body.reason,
    req.body.termsAccepted,
    req.body.termsVersion,
    getAuditMetadata(req),
    req.file
  );
  return res.status(200).json(
    new ApiResponse(
      200,
      invitation,
      invitation.status === "ACCEPTED"
        ? "Trainer assignment accepted."
        : "Trainer assignment rejected."
    )
  );
});

const trainingImage = asyncHandler(async (req, res) => {
  const image = await trainingImageService.getTrainingImage(req.params.filename);
  res.set("Content-Type", image.contentType);
  res.set("Cache-Control", "public, max-age=31536000, immutable");
  res.sendFile(image.absolutePath);
});

const updateTrainingContent = asyncHandler(async (req, res) => {
  const training = await trainingService.updateTrainingContent(
    req.params.id,
    req.body,
    req.user.id
  );

  return res.status(200).json(
    new ApiResponse(200, training, "Training content updated successfully.")
  );
});

const updateTraining = asyncHandler(async (req, res) => {
  const body = normalizeMultipartTrainingBody(req.body);
  const uploadedImageUrl = await trainingImageService.saveTrainingImage(req.file);
  if (uploadedImageUrl) body.imageUrl = uploadedImageUrl;
  if (body.removeImage === "true") body.imageUrl = null;
  let training;
  try {
    training = await trainingService.updateTraining(
      req.params.id,
      body,
      req.user,
      getAuditMetadata(req)
    );
  } catch (error) {
    if (uploadedImageUrl) await trainingImageService.removeTrainingImage(uploadedImageUrl);
    throw error;
  }

  return res.status(200).json(
    new ApiResponse(
      200,
      training,
      "Training updated successfully."
    )
  );
});

const deleteTraining = asyncHandler(async (req, res) => {
  const result = await trainingService.deleteTraining(
    req.params.id,
    req.user,
    getAuditMetadata(req),
    req.body?.reason
  );

  return res.status(200).json(
    new ApiResponse(
      200,
      result,
      result.message
    )
  );
});

const uncancelTraining = asyncHandler(async (req, res) => {
  const training = await trainingService.uncancelTraining(
    req.params.id,
    req.user,
    getAuditMetadata(req)
  );

  return res.status(200).json(
    new ApiResponse(200, training, "Training restored successfully.")
  );
});

const removeAcceptedTrainer = asyncHandler(async (req, res) => {
  const result = await trainingService.removeAcceptedTrainer(
    req.params.id,
    req.params.trainerId,
    req.user,
    getAuditMetadata(req),
    req.body?.reason
  );

  return res.status(200).json(
    new ApiResponse(200, result, "Trainer removed from training successfully.")
  );
});

const uploadMaterial = asyncHandler(async (req, res) => {
  const materials = await trainingMaterialService.uploadMaterials(
    req.params.id, req.files, req.user, getAuditMetadata(req)
  );
  res.status(201).json(new ApiResponse(201, materials, "Training materials uploaded."));
});

const removeMaterial = asyncHandler(async (req, res) => {
  const result = await trainingMaterialService.removeMaterial(
    req.params.id, req.params.materialId, req.user, getAuditMetadata(req)
  );
  res.status(200).json(new ApiResponse(200, result, "Training material removed."));
});

const downloadMaterial = asyncHandler(async (req, res) => {
  const file = await trainingMaterialService.getMaterialFile(req.params.id, req.params.materialId, req.user);
  res.type(file.mimeType);
  res.download(file.filePath, file.filename);
});

module.exports = {
  createTraining,
  getAllTrainings,
  getAllTrainingsAdmin,
  getTrainingById,
  getTrainerTrainings,
  getTrainerInvitations,
  respondToTrainerInvitation,
  updateTrainingContent,
  updateTraining,
  trainingImage,
  deleteTraining,
  uncancelTraining,
  removeAcceptedTrainer,
  uploadMaterial,
  removeMaterial,
  downloadMaterial,
};
