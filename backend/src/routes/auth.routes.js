const express = require("express");

const router = express.Router();

const authController = require("../controllers/auth.controller");
const emailOtpController = require('../controllers/emailOtp.controller');
const { verifyToken, authorizeRoles } = require("../middleware/auth.middleware");
const support = require('../services/participantSupport.service');
const asyncHandler = require('../utils/asyncHandler');
const { createRateLimiter } = require("../middleware/security.middleware");

const sensitiveAuthLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
});

router.post("/register", sensitiveAuthLimiter, authController.register);
router.post('/email-otp/request', sensitiveAuthLimiter, emailOtpController.request);
router.post('/email-otp/verify', sensitiveAuthLimiter, emailOtpController.verify);
router.get('/support/users/:userId/deliveries', verifyToken, authorizeRoles('ADMIN', 'SUPER_ADMIN'), asyncHandler(async (req, res) => res.json({ data: await support.deliveries(req.params.userId) })));
router.post('/support/users/:userId/resend', verifyToken, authorizeRoles('ADMIN', 'SUPER_ADMIN'), sensitiveAuthLimiter, asyncHandler(async (req, res) => { await support.resend(req); res.json({ message: 'A code has been requested for the participant. Cooldown and delivery restrictions still apply.' }); }));
router.post('/support/users/:userId/start', verifyToken, authorizeRoles('ADMIN', 'SUPER_ADMIN'), sensitiveAuthLimiter, asyncHandler(async (req, res) => res.json({ data: await support.start(req) })));
router.get('/support/sessions/:supportId', verifyToken, authorizeRoles('ADMIN', 'SUPER_ADMIN'), asyncHandler(async (req, res) => { res.set('Cache-Control', 'no-store'); res.json({ data: await support.view(req) }); }));
router.post('/support/sessions/:supportId/end', verifyToken, authorizeRoles('ADMIN', 'SUPER_ADMIN'), asyncHandler(async (req, res) => { await support.end(req); res.json({ message: 'Support access ended.' }); }));
router.get("/email/verify/:kind/:token", sensitiveAuthLimiter, authController.verifyEmail);
router.post("/email/resend", sensitiveAuthLimiter, authController.resendVerification);
router.get("/config", authController.config);
router.post("/login/challenge-status", authController.loginChallengeStatus);
router.post("/password/reset/challenge-status", authController.recoveryChallengeStatus);

router.post("/login", sensitiveAuthLimiter, authController.login);
router.post("/logout", verifyToken, authController.logout);
router.get("/me", verifyToken, authController.me);
router.post("/switch-role", verifyToken, authController.switchRole);
router.post("/totp/enroll", sensitiveAuthLimiter, authController.totpEnrollmentStart);
router.post("/totp/enroll/verify", sensitiveAuthLimiter, authController.totpEnrollmentVerify);
router.post("/totp/verify", sensitiveAuthLimiter, authController.totpVerify);
router.post("/password/forgot", sensitiveAuthLimiter, authController.requestPasswordReset);
router.post("/password/reset", sensitiveAuthLimiter, authController.resetPassword);
router.post("/password/change", verifyToken, authController.changePassword);

module.exports = router;
