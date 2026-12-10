const express = require("express");
const auditController = require("../controllers/audit.controller");
const {
  verifyToken,
  authorizeRoles,
} = require("../middleware/auth.middleware");

const router = express.Router();

router.get(
  "/",
  verifyToken,
  authorizeRoles("SUPER_ADMIN"),
  auditController.getAuditLogs
);

module.exports = router;
