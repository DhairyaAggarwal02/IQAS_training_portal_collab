const trainerPayoutService = require("../services/trainerPayout.service");
const ApiResponse = require("../utils/apiResponse");
const asyncHandler = require("../utils/asyncHandler");
const { getAuditMetadata } = require("../utils/audit");
const { resolveTrainerPayoutProof } = require("../utils/uploadStorage");

const getAllTrainerPayouts = asyncHandler(async (req, res) => {
  const payouts = await trainerPayoutService.getAllTrainerPayouts();
  return res.status(200).json(
    new ApiResponse(200, payouts, "Trainer payouts fetched successfully.")
  );
});

const getMyTrainerPayouts = asyncHandler(async (req, res) => {
  const payouts = await trainerPayoutService.getMyTrainerPayouts(req.user.id);
  return res.status(200).json(
    new ApiResponse(200, payouts, "Trainer payouts fetched successfully.")
  );
});

const recordTrainerPayout = asyncHandler(async (req, res) => {
  const payout = await trainerPayoutService.recordTrainerPayout(
    req.params.id,
    req.user,
    req.file,
    getAuditMetadata(req),
    req.body.remarks
  );
  return res.status(200).json(
    new ApiResponse(200, payout, "Trainer payment recorded successfully.")
  );
});

const getTrainerPayoutProof = asyncHandler(async (req, res) => {
  const payout = await trainerPayoutService.getTrainerPayoutForProof(
    req.params.id,
    req.user
  );
  return res.sendFile(resolveTrainerPayoutProof(payout.proofUrl));
});

module.exports = {
  getAllTrainerPayouts,
  getMyTrainerPayouts,
  recordTrainerPayout,
  getTrainerPayoutProof,
};
