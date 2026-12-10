const paymentService = require("../services/payment.service");

const ApiResponse = require("../utils/apiResponse");
const asyncHandler = require("../utils/asyncHandler");
const { resolvePaymentScreenshot } = require("../utils/uploadStorage");
const ApiError = require("../utils/apiError");
const { getAuditMetadata } = require("../utils/audit");

const applyWithPayment = asyncHandler(async (req, res) => {
  let memberIds = [];
  if (req.body.memberIds) {
    try {
      memberIds = JSON.parse(req.body.memberIds);
    } catch {
      throw new ApiError(400, "Organisation member selection is invalid.");
    }
  }
  const payment = await paymentService.applyWithPayment(
    req.user.id,
    req.body.trainingId,
    req.body.paymentMethod,
    req.body.transactionId,
    req.file,
    req.body.currency,
    req.body.gstNumber,
    memberIds
  );

  return res.status(201).json(
    new ApiResponse(
      201,
      payment,
      "Application and payment submitted successfully."
    )
  );
});

const createPayment = asyncHandler(async (req, res) => {
  const payment = await paymentService.createPayment(
    req.user.id,
    req.body.applicationId,
    req.body.paymentMethod,
    req.body.transactionId,
    req.file
  );

  return res.status(201).json(
    new ApiResponse(
      201,
      payment,
      "Payment submitted successfully."
    )
  );
});

const retryPayment = asyncHandler(async (req, res) => {
  const payment = await paymentService.retryPayment(
    req.params.id,
    req.user.id,
    req.body.paymentMethod,
    req.body.transactionId,
    req.file
  );

  return res.status(200).json(
    new ApiResponse(
      200,
      payment,
      "Payment resubmitted successfully."
    )
  );
});

const getMyPayments = asyncHandler(async (req, res) => {
  const payments = await paymentService.getMyPayments(req.user.id);

  return res.status(200).json(
    new ApiResponse(
      200,
      payments,
      "Payments fetched successfully."
    )
  );
});

const getPaymentById = asyncHandler(async (req, res) => {
  const payment = await paymentService.getPaymentById(req.params.id);

  return res.status(200).json(
    new ApiResponse(
      200,
      payment,
      "Payment fetched successfully."
    )
  );
});

const getAllPayments = asyncHandler(async (req, res) => {
  const payments = await paymentService.getAllPayments(req.query.trainingId);

  return res.status(200).json(
    new ApiResponse(
      200,
      payments,
      "Payments fetched successfully."
    )
  );
});

const approvePayment = asyncHandler(async (req, res) => {
  const payment = await paymentService.approvePayment(
    req.params.id,
    req.body.receivedAmount,
    req.user,
    getAuditMetadata(req),
    req.body.reason
  );

  return res.status(200).json(
    new ApiResponse(
      200,
      payment,
      "Payment approved successfully."
    )
  );
});

const rejectPayment = asyncHandler(async (req, res) => {
  const payment = await paymentService.rejectPayment(
    req.params.id,
    req.user,
    req.body.remarks,
    getAuditMetadata(req)
  );

  return res.status(200).json(
    new ApiResponse(
      200,
      payment,
      "Payment rejected successfully."
    )
  );
});

const getPaymentScreenshot = asyncHandler(async (req, res) => {
  const payment = await paymentService.getPaymentById(req.params.id);
  const screenshotPath = resolvePaymentScreenshot(payment.screenshotUrl);
  if (!screenshotPath) throw new ApiError(404, "Payment screenshot not found.");
  return res.sendFile(screenshotPath);
});

module.exports = {
  applyWithPayment,
  createPayment,
  retryPayment,
  getMyPayments,
  getPaymentById,
  getAllPayments,
  approvePayment,
  rejectPayment,
  getPaymentScreenshot,
};
