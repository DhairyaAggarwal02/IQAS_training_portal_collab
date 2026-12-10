const express = require("express");

const router = express.Router();

const certificateController = require("../controllers/certificate.controller");
const asyncHandler = require('../utils/asyncHandler');
const batch = require('../services/certificateBatch.service');
const { getAuditMetadata } = require('../utils/audit');

const {
  verifyToken,
  authorizeRoles,
  requireRecentAdminLogin,
} = require("../middleware/auth.middleware");

router.post('/jobs', verifyToken, authorizeRoles('ADMIN', 'SUPER_ADMIN'), requireRecentAdminLogin, asyncHandler(async (req, res) => {
  res.status(202).json({ success: true, data: await batch.start(req.body, req.user, getAuditMetadata(req)) });
}));
router.get('/jobs/:jobId', verifyToken, authorizeRoles('ADMIN', 'SUPER_ADMIN'), asyncHandler(async (req, res) => {
  res.json({ success: true, data: await batch.get(req.params.jobId, req.user) });
}));

router.get("/verify/:token", certificateController.verifyCertificate);
router.get("/verify/:token/file", certificateController.getPublicCertificateFile);

// User Routes
router.get(
  "/my",
  verifyToken,
  authorizeRoles("USER"),
  certificateController.getMyCertificates
);

router.get(
  "/trainings/:trainingId/download-zip",
  verifyToken,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  certificateController.downloadTrainingZip
);

router.get(
  "/applications/:applicationId/attendees/:attendeeId/preview",
  verifyToken,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  certificateController.previewCertificate
);

router.get(
  "/:id/file",
  verifyToken,
  authorizeRoles("USER", "ADMIN", "SUPER_ADMIN"),
  certificateController.getCertificateFile
);

// Admin Routes
router.post(
  "/bulk",
  verifyToken,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  requireRecentAdminLogin,
  certificateController.bulkIssueCertificates
);

router.patch(
  "/applications/:applicationId/withhold",
  verifyToken,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  requireRecentAdminLogin,
  certificateController.withholdCertificate
);

router.patch(
  "/applications/:applicationId/release",
  verifyToken,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  requireRecentAdminLogin,
  certificateController.releaseCertificate
);

router.patch(
  "/:id/reissue",
  verifyToken,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  requireRecentAdminLogin,
  certificateController.reissueCertificate
);

router.post(
  "/:applicationId",
  verifyToken,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  requireRecentAdminLogin,
  certificateController.issueCertificate
);

router.get(
  "/",
  verifyToken,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  certificateController.getAllCertificates
);

router.get(
  "/:id",
  verifyToken,
  authorizeRoles("ADMIN", "SUPER_ADMIN"),
  certificateController.getCertificateById
);

module.exports = router;
