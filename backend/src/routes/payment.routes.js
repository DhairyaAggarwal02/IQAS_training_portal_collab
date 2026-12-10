const express = require("express");

const router = express.Router();

const paymentController = require("../controllers/payment.controller");

const {
  verifyToken,
  authorizeRoles,
  requireRecentAdminLogin,
} = require("../middleware/auth.middleware");

const uploadPaymentScreenshot = require("../middleware/upload.middleware");

// User Routes
router.post(
  "/apply",
  verifyToken,
  authorizeRoles("USER"),
  uploadPaymentScreenshot.single("screenshot"),
  paymentController.applyWithPayment
);

router.post(
  "/",
  verifyToken,
  authorizeRoles("USER"),
  uploadPaymentScreenshot.single("screenshot"),
  paymentController.createPayment
);

router.get(
  "/my",
  verifyToken,
  authorizeRoles("USER"),
  paymentController.getMyPayments
);

router.patch(
  "/:id/retry",
  verifyToken,
  authorizeRoles("USER"),
  uploadPaymentScreenshot.single("screenshot"),
  paymentController.retryPayment
);

// Admin Routes
router.get(
  "/",
  verifyToken,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  paymentController.getAllPayments
);

router.get(
  "/:id",
  verifyToken,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  paymentController.getPaymentById
);

router.get(
  "/:id/screenshot",
  verifyToken,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  paymentController.getPaymentScreenshot
);

router.patch(
  "/:id/approve",
  verifyToken,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  requireRecentAdminLogin,
  paymentController.approvePayment
);

router.patch(
  "/:id/reject",
  verifyToken,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  requireRecentAdminLogin,
  paymentController.rejectPayment
);

module.exports = router;
