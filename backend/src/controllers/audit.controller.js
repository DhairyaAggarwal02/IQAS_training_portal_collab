const auditService = require("../services/audit.service");
const ApiResponse = require("../utils/apiResponse");
const asyncHandler = require("../utils/asyncHandler");

const getAuditLogs = asyncHandler(async (req, res) => {
  const result = await auditService.getAuditLogs(req.query);
  return res.status(200).json(
    new ApiResponse(200, result, "Audit logs fetched successfully.")
  );
});

module.exports = {
  getAuditLogs,
};
