const express = require("express");
const multer = require("multer");
const controller = require("../controllers/trainerOnboarding.controller");
const { verifyToken, authorizeRoles } = require("../middleware/auth.middleware");

const router = express.Router();
const { createRateLimiter } = require('../middleware/security.middleware');
const wrap = require('../utils/asyncHandler');
const invitationLimit = createRateLimiter({ windowMs: 15 * 60000, max: 20, scope: 'trainer-invitation' });
const uploadResume = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 30, fieldSize: 10000, parts: 31 },
  fileFilter(_req, file, callback) {
    if (file.mimetype === "application/pdf") return callback(null, true);
    const error = new Error("Only PDF resumes are allowed.");
    error.statusCode = 400;
    return callback(error);
  },
});

router.get("/invitations/:token", invitationLimit, controller.invitation);
router.post("/invitations/:token/submit", invitationLimit, wrap(async (req, _res, next) => {
  await require('../services/trainerOnboarding.service').getInvitation(req.params.token);
  next();
}), uploadResume.single("resume"), controller.submit);
router.post("/invitations", verifyToken, authorizeRoles("ADMIN", "SUPER_ADMIN"), controller.invite);
router.post("/invitations/:id/email", verifyToken, authorizeRoles("ADMIN", "SUPER_ADMIN"), controller.emailInvitation);
router.post("/me/correction-invitation", verifyToken, authorizeRoles("TRAINER"), controller.ownCorrectionInvitation);
router.get("/me/profile-change", verifyToken, authorizeRoles("TRAINER"), controller.ownProfileChange);
router.post("/me/profile-change", verifyToken, authorizeRoles("TRAINER"), uploadResume.single("resume"), controller.submitProfileChange);
router.delete("/me/profile-change", verifyToken, authorizeRoles("TRAINER"), controller.withdrawProfileChange);
router.get("/me/resume", verifyToken, authorizeRoles("TRAINER"), controller.ownResume);
router.get("/verifications", verifyToken, authorizeRoles("ADMIN", "SUPER_ADMIN"), controller.list);
router.patch("/verifications/:id", verifyToken, authorizeRoles("ADMIN", "SUPER_ADMIN"), controller.review);
router.post("/verifications/:id/correction-invitation", verifyToken, authorizeRoles("ADMIN", "SUPER_ADMIN"), controller.correctionInvitation);
router.get("/verifications/:id/resume", verifyToken, authorizeRoles("ADMIN", "SUPER_ADMIN"), controller.resume);
router.get("/profile-changes", verifyToken, authorizeRoles("ADMIN", "SUPER_ADMIN"), controller.profileChanges);
router.patch("/profile-changes/:id", verifyToken, authorizeRoles("ADMIN", "SUPER_ADMIN"), controller.reviewProfileChange);
router.get("/profile-changes/:id/resume", verifyToken, authorizeRoles("ADMIN", "SUPER_ADMIN"), controller.pendingResume);

module.exports = router;
