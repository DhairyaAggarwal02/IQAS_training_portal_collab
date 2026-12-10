const express = require("express");
const controller = require("../controllers/blog.controller");
const { authorizeRoles, verifyToken } = require("../middleware/auth.middleware");

const router = express.Router();

router.get("/", controller.listPublished);
router.get("/admin", verifyToken, authorizeRoles("ADMIN", "SUPER_ADMIN"), controller.listAdmin);
router.get("/admin/reviews", verifyToken, authorizeRoles("ADMIN", "SUPER_ADMIN"), controller.listReviews);
router.post("/", verifyToken, authorizeRoles("ADMIN", "SUPER_ADMIN"), controller.create);
router.patch("/reviews/:id", verifyToken, authorizeRoles("ADMIN", "SUPER_ADMIN"), controller.moderateReview);
router.patch("/:id", verifyToken, authorizeRoles("ADMIN", "SUPER_ADMIN"), controller.update);
router.delete("/:id", verifyToken, authorizeRoles("ADMIN", "SUPER_ADMIN"), controller.remove);
router.post("/:id/like", verifyToken, authorizeRoles("USER", "TRAINER"), controller.toggleLike);
router.get("/:id/like", verifyToken, authorizeRoles("USER", "TRAINER"), controller.likeStatus);
router.post("/:id/reviews", verifyToken, authorizeRoles("USER", "TRAINER"), controller.createReview);
router.get("/:slug", controller.getPublished);

module.exports = router;
