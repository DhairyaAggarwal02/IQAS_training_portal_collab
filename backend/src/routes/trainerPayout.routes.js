const express = require("express");
const trainerPayoutController = require("../controllers/trainerPayout.controller");
const { verifyToken, authorizeRoles, requireRecentAdminLogin, requireVerifiedTrainer } = require("../middleware/auth.middleware");
const uploadImage = require("../middleware/upload.middleware");

const router = express.Router();

router.get(
  "/my",
  verifyToken,
  authorizeRoles("TRAINER"),
  requireVerifiedTrainer,
  trainerPayoutController.getMyTrainerPayouts
);

router.get(
  "/:id/proof",
  verifyToken,
  authorizeRoles("TRAINER", "ADMIN", "SUPER_ADMIN"),
  trainerPayoutController.getTrainerPayoutProof
);

router.get(
  "/",
  verifyToken,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  trainerPayoutController.getAllTrainerPayouts
);

router.patch(
  "/:id/pay",
  verifyToken,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  requireRecentAdminLogin,
  uploadImage.single("proof"),
  trainerPayoutController.recordTrainerPayout
);

module.exports = router;
