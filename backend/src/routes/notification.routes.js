const express = require("express");
const controller = require("../controllers/notification.controller");
const { verifyToken } = require("../middleware/auth.middleware");
const router = express.Router();
router.use(verifyToken);
router.get("/", controller.list);
router.patch("/read-all", controller.readAll);
router.patch("/:id/read", controller.read);
module.exports = router;
