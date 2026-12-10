const asyncHandler = require("../utils/asyncHandler");
const ApiResponse = require("../utils/apiResponse");
const service = require("../services/operations.service");
const { getAuditMetadata } = require("../utils/audit");

exports.list = asyncHandler(async (_req, res) => res.json(new ApiResponse(200, await service.list(), "Operational health.")));
exports.clientError = asyncHandler(async (req, res) => {
  await service.reportClientError(req.body, getAuditMetadata(req));
  res.status(202).json(new ApiResponse(202, null, "Error report accepted."));
});
exports.suppress = asyncHandler(async (req, res) => res.status(201).json(new ApiResponse(201, await service.addSuppression(req.body), "Address suppressed.")));
exports.unsuppress = asyncHandler(async (req, res) => res.json(new ApiResponse(200, await service.removeSuppression(req.params.id), "Address removed from suppression.")));
exports.resolve = asyncHandler(async (req, res) => res.json(new ApiResponse(200, await service.resolveEvent(req.params.id), "Event resolved.")));
exports.emailWebhook = asyncHandler(async (req, res) => res.json(new ApiResponse(200, await service.recordEmailProviderEvent(req.body, req.get("x-iqas-email-secret")), "Email event recorded.")));
exports.testEmail = asyncHandler(async (req, res) => res.json(new ApiResponse(200, await service.sendTestEmail(req.body, req.user), "Test email processed.")));
