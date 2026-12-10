const express = require("express");
const controller = require("../controllers/operations.controller");
const { verifyToken, authorizeRoles } = require("../middleware/auth.middleware");
const { createRateLimiter } = require("../middleware/security.middleware");
const router = express.Router();

router.post("/client-error", createRateLimiter({ windowMs: 15 * 60 * 1000, max: 20 }), controller.clientError);
router.post("/email-webhook", createRateLimiter({ windowMs: 60 * 1000, max: 120 }), controller.emailWebhook);
router.get("/", verifyToken, authorizeRoles("ADMIN", "SUPER_ADMIN"), controller.list);
router.post("/suppressions", verifyToken, authorizeRoles("ADMIN", "SUPER_ADMIN"), controller.suppress);
router.post("/test-email", verifyToken, authorizeRoles("ADMIN", "SUPER_ADMIN"), controller.testEmail);
router.delete("/suppressions/:id", verifyToken, authorizeRoles("SUPER_ADMIN"), controller.unsuppress);
router.patch("/events/:id/resolve", verifyToken, authorizeRoles("ADMIN", "SUPER_ADMIN"), controller.resolve);

module.exports = router;
