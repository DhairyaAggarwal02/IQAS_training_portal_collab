const asyncHandler = require("../utils/asyncHandler");
const ApiResponse = require("../utils/apiResponse");
const service = require("../services/notification.service");

exports.list = asyncHandler(async (req, res) => res.json(new ApiResponse(200, await service.list(req.user.id), "Notifications.")));
exports.read = asyncHandler(async (req, res) => res.json(new ApiResponse(200, await service.markRead(req.user.id, req.params.id), "Notification read.")));
exports.readAll = asyncHandler(async (req, res) => res.json(new ApiResponse(200, await service.markAllRead(req.user.id), "Notifications read.")));
