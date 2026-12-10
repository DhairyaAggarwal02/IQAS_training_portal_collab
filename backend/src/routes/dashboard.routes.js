const express = require("express");

const router = express.Router();

const dashboardController = require("../controllers/dashboard.controller");

const {
  verifyToken,
  authorizeRoles,
} = require("../middleware/auth.middleware");

// Admin Dashboard
router.get(
  "/admin",
  verifyToken,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  dashboardController.getAdminDashboard
);

// User Dashboard
router.get(
  "/user",
  verifyToken,
  authorizeRoles("USER"),
  dashboardController.getUserDashboard
);

module.exports = router;
