const express = require("express");
const paymentSettingsController = require("../controllers/paymentSettings.controller");
const { verifyToken, authorizeRoles } = require("../middleware/auth.middleware");
const { uploadPaymentQr } = require("../middleware/upload.middleware");

const router = express.Router();

router.get(
  "/",
  verifyToken,
  authorizeRoles("USER", "ADMIN", "SUPER_ADMIN"),
  paymentSettingsController.getPaymentSettings
);

router.get(
  "/qr",
  verifyToken,
  authorizeRoles("USER", "ADMIN", "SUPER_ADMIN"),
  paymentSettingsController.getPaymentQr
);

router.patch(
  "/",
  verifyToken,
  authorizeRoles("SUPER_ADMIN"),
  uploadPaymentQr.single("qr"),
  paymentSettingsController.updatePaymentSettings
);

module.exports = router;
