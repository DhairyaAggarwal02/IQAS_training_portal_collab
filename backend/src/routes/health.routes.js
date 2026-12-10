const express = require("express");
const controller = require("../controllers/health.controller");

const router = express.Router();

router.get("/live", controller.live);
router.get("/ready", controller.ready);
router.get("/worker", controller.worker);

module.exports = router;
