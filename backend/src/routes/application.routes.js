const express = require("express");

const router = express.Router();

const applicationController = require("../controllers/application.controller");
const {
  verifyToken,
  authorizeRoles,
  requireRecentAdminLogin,
} = require("../middleware/auth.middleware");

// ======================
// User Routes
// ======================

// Apply for a training
router.post(
  "/",
  verifyToken,
  authorizeRoles("USER"),
  applicationController.applyForTraining
);

// Get logged-in user's applications
router.get(
  "/my",
  verifyToken,
  applicationController.getMyApplications
);

// ======================
// Admin Routes
// ======================

// Get all applications
router.post(
  "/admin-register",
  verifyToken,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  applicationController.registerUserWithPaymentWaiver
);

router.post(
  "/admin-enroll",
  verifyToken,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  applicationController.adminEnrollUser
);

router.patch(
  "/:id/attendance",
  verifyToken,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  applicationController.confirmAttendance
);

router.patch(
  "/:id/feedback-requirement",
  verifyToken,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  requireRecentAdminLogin,
  applicationController.setFeedbackRequirement
);

router.get(
  "/",
  verifyToken,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  applicationController.getAllApplications
);

// Get application by ID
router.get(
  "/:id",
  verifyToken,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  applicationController.getApplicationById
);

module.exports = router;
