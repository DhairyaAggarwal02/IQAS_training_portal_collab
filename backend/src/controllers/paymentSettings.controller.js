const paymentSettingsService = require("../services/paymentSettings.service");
const asyncHandler = require("../utils/asyncHandler");
const ApiResponse = require("../utils/apiResponse");
const { getAuditMetadata } = require("../utils/audit");
const authSecurity = require("../services/authSecurity.service");

const getPaymentSettings = asyncHandler(async (req, res) => {
  const settings = await paymentSettingsService.getPaymentSettings(req.user);
  return res.status(200).json(
    new ApiResponse(200, settings, "Payment settings fetched successfully.")
  );
});

const getPaymentQr = asyncHandler(async (req, res) => {
  const filePath = await paymentSettingsService.getPaymentQrPath(req.user);
  res.set({
    "Cache-Control": "private, max-age=300",
    "X-Content-Type-Options": "nosniff",
  });
  return res.sendFile(filePath);
});

const updatePaymentSettings = asyncHandler(async (req, res) => {
  await authSecurity.verifyPaymentSettingsStepUp(req.user.id, req.body.totpCode);
  const settings = await paymentSettingsService.updatePaymentSettings(
    req.user,
    req.body,
    req.file,
    getAuditMetadata(req)
  );
  return res.status(200).json(
    new ApiResponse(200, settings, "Payment settings updated successfully.")
  );
});

module.exports = {
  getPaymentSettings,
  getPaymentQr,
  updatePaymentSettings,
};
