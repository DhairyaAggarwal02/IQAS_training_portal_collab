const service = require("../services/trainerOnboarding.service");
const asyncHandler = require("../utils/asyncHandler");
const ApiResponse = require("../utils/apiResponse");
const { getAuditMetadata } = require("../utils/audit");
const { verifyTurnstile } = require("../services/turnstile.service");

const invite = asyncHandler(async (req, res) => {
  const result = await service.inviteTrainer(req.body, req.user, getAuditMetadata(req));
  res.status(201).json(new ApiResponse(201, result, "Trainer invitation created."));
});
const invitation = asyncHandler(async (req, res) => {
  res.json(new ApiResponse(200, await service.getInvitation(req.params.token), "Invitation fetched."));
});
const emailInvitation = asyncHandler(async (req, res) => {
  const result = await service.emailTrainerInvitation(req.params.id);
  res.json(new ApiResponse(200, result, result.emailSent ? "Trainer invitation emailed." : "Invitation link refreshed, but SMTP delivery failed."));
});
const submit = asyncHandler(async (req, res) => {
  await verifyTurnstile(req.body?.turnstileToken, req.ip);
  const trainer = await service.submitInvitation(req.params.token, req.body, req.file, getAuditMetadata(req));
  res.status(201).json(new ApiResponse(201, trainer, "Verification submitted for review."));
});
const list = asyncHandler(async (_req, res) => {
  res.json(new ApiResponse(200, await service.listVerifications(), "Trainer verifications fetched."));
});
const review = asyncHandler(async (req, res) => {
  const trainer = await service.reviewVerification(req.params.id, req.body.decision, req.body.reason, req.user, getAuditMetadata(req));
  res.json(new ApiResponse(200, trainer, "Trainer verification reviewed."));
});
const resume = asyncHandler(async (req, res) => {
  const file = await service.getResumePath(req.params.id);
  res.download(file.absolutePath, file.originalName);
});
const correctionInvitation = asyncHandler(async (req, res) => {
  const result = await service.createCorrectionInvitation(req.params.id);
  res.json(new ApiResponse(200, result, "Correction invitation created."));
});
const ownCorrectionInvitation = asyncHandler(async (req, res) => {
  const result = await service.createCorrectionInvitation(req.user.id);
  res.json(new ApiResponse(200, result, "Correction form opened."));
});
const ownProfileChange = asyncHandler(async (req, res) => {
  res.json(new ApiResponse(200, await service.getOwnProfileChange(req.user.id), "Profile change request fetched."));
});
const submitProfileChange = asyncHandler(async (req, res) => {
  const result = await service.submitProfileChange(req.user.id, req.body, req.file, req.user, getAuditMetadata(req));
  res.status(201).json(new ApiResponse(201, result, "Profile changes submitted for administrator verification."));
});
const withdrawProfileChange = asyncHandler(async (req, res) => {
  await service.withdrawProfileChange(req.user.id, req.user, getAuditMetadata(req));
  res.json(new ApiResponse(200, null, "Profile change request withdrawn."));
});
const profileChanges = asyncHandler(async (_req, res) => {
  res.json(new ApiResponse(200, await service.listProfileChanges(), "Trainer profile changes fetched."));
});
const reviewProfileChange = asyncHandler(async (req, res) => {
  const result = await service.reviewProfileChange(req.params.id, req.body.decision, req.body.reason, req.user, getAuditMetadata(req));
  res.json(new ApiResponse(200, result, "Trainer profile change reviewed."));
});
const ownResume = asyncHandler(async (req, res) => {
  const file = await service.getOwnResumePath(req.user.id);
  res.download(file.absolutePath, file.originalName);
});
const pendingResume = asyncHandler(async (req, res) => {
  const file = await service.getPendingResumePath(req.params.id);
  res.download(file.absolutePath, file.originalName);
});

module.exports = {
  invite, invitation, submit, list, review, resume,
  correctionInvitation, ownCorrectionInvitation,
  emailInvitation,
  ownProfileChange, submitProfileChange, withdrawProfileChange,
  profileChanges, reviewProfileChange, ownResume, pendingResume,
};
