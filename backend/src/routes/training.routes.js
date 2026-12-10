const express = require("express");
const multer = require("multer");

const router = express.Router();
const uploadMaterial = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 5 } });
const uploadImage = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

const trainingController = require("../controllers/training.controller");

const {
  verifyToken,
  authorizeRoles,
  requireVerifiedTrainer,
} = require("../middleware/auth.middleware");

// Create Training (Admin Only)
router.post(
  "/",
  verifyToken,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  uploadImage.single("image"),
  trainingController.createTraining
);

// Get All Trainings (Public)
router.get(
  "/admin",
  verifyToken,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  trainingController.getAllTrainingsAdmin
);

router.get(
  "/trainer",
  verifyToken,
  authorizeRoles("TRAINER"),
  trainingController.getTrainerTrainings
);

router.get(
  "/trainer/invitations",
  verifyToken,
  authorizeRoles("TRAINER"),
  trainingController.getTrainerInvitations
);

router.patch(
  "/trainer/invitations/:id/respond",
  verifyToken,
  authorizeRoles("TRAINER"),
  trainingController.respondToTrainerInvitation
);

router.put(
  "/:id/material",
  verifyToken,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  uploadMaterial.array("materials", 5),
  trainingController.uploadMaterial
);

router.get(
  "/:id/materials/:materialId",
  verifyToken,
  authorizeRoles("USER", "ADMIN", "SUPER_ADMIN"),
  trainingController.downloadMaterial
);

router.delete(
  "/:id/materials/:materialId",
  verifyToken,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  trainingController.removeMaterial
);

router.patch(
  "/:id/content",
  verifyToken,
  authorizeRoles("TRAINER"),
  requireVerifiedTrainer,
  trainingController.updateTrainingContent
);

router.get(
  "/",
  trainingController.getAllTrainings
);

router.get("/images/:filename", trainingController.trainingImage);

// Get Training By Id (Public)
router.get(
  "/:id",
  trainingController.getTrainingById
);

// Update Training (Admin Only)
router.patch(
  "/:id",
  verifyToken,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  uploadImage.single("image"),
  trainingController.updateTraining
);

router.patch(
  "/:id/uncancel",
  verifyToken,
  authorizeRoles("SUPER_ADMIN"),
  trainingController.uncancelTraining
);

router.delete(
  "/:id/trainers/:trainerId",
  verifyToken,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  trainingController.removeAcceptedTrainer
);

// Delete Training (Admin Only)
router.delete(
  "/:id",
  verifyToken,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  trainingController.deleteTraining
);

module.exports = router;
