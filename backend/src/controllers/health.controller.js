const asyncHandler = require("../utils/asyncHandler");
const service = require("../services/health.service");

exports.live = (_req, res) => res.json({ success: true, data: service.live() });

exports.ready = asyncHandler(async (_req, res) => {
  const data = await service.ready();
  res.json({ success: true, data });
});

exports.worker = asyncHandler(async (_req, res) => {
  const data = await service.worker();
  res.status(data.healthy ? 200 : 503).json({ success: data.healthy, data });
});
