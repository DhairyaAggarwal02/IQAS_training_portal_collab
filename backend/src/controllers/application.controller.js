const applicationService = require("../services/application.service");
const asyncHandler = require("../utils/asyncHandler");
const ApiResponse = require("../utils/apiResponse");
const { getAuditMetadata } = require("../utils/audit");

const applyForTraining = asyncHandler(async (req, res) => {
  const { trainingId, memberIds } = req.body;

  const application = await applicationService.applyForTraining(
    req.user.id,
    trainingId,
    memberIds
  );

  return res.status(201).json(
    new ApiResponse(
      201,
      application,
      "Training application submitted successfully."
    )
  );
});

const getMyApplications = asyncHandler(async (req, res) => {
  const applications = await applicationService.getMyApplications(req.user.id);

  return res.status(200).json(
    new ApiResponse(
      200,
      applications,
      "Applications fetched successfully."
    )
  );
});

const registerUserWithPaymentWaiver = asyncHandler(async (req, res) => {
  const application = await applicationService.registerUserWithPaymentWaiver(
    req.user,
    req.body.userId,
    req.body.trainingId,
    getAuditMetadata(req),
    req.body.reason
  );

  return res.status(201).json(
    new ApiResponse(
      201,
      application,
      "User registered successfully with payment waived."
    )
  );
});

const adminEnrollUser = asyncHandler(async (req, res) => {
  const application = await applicationService.adminEnrollUser(
    req.user,
    req.body.userId,
    req.body.trainingId,
    req.body.currency,
    req.body.attendanceConfirmed,
    req.body.memberIds,
    getAuditMetadata(req),
    req.body.reason
  );
  return res.status(201).json(
    new ApiResponse(201, application, "Administrative enrollment created successfully.")
  );
});

const confirmAttendance = asyncHandler(async (req, res) => {
  const application = await applicationService.confirmAttendance(
    req.user,
    req.params.id,
    getAuditMetadata(req),
    req.body.reason
  );
  return res.status(200).json(
    new ApiResponse(200, application, "Attendance confirmed successfully.")
  );
});

const setFeedbackRequirement = asyncHandler(async (req, res) => {
  const application = await applicationService.setFeedbackRequirement(
    req.user,
    req.params.id,
    req.body.required,
    getAuditMetadata(req),
    req.body.reason
  );
  return res.status(200).json(new ApiResponse(
    200,
    application,
    application.feedbackRequired ? "Feedback is required." : "Feedback requirement waived."
  ));
});

const getApplicationById = asyncHandler(async (req, res) => {
  const application = await applicationService.getApplicationById(
    req.params.id
  );

  return res.status(200).json(
    new ApiResponse(
      200,
      application,
      "Application fetched successfully."
    )
  );
});

const getAllApplications = asyncHandler(async (req, res) => {
  const applications = await applicationService.getAllApplications(req.query.trainingId);

  return res.status(200).json(
    new ApiResponse(
      200,
      applications,
      "Applications fetched successfully."
    )
  );
});

module.exports = {
  applyForTraining,
  registerUserWithPaymentWaiver,
  adminEnrollUser,
  confirmAttendance,
  setFeedbackRequirement,
  getMyApplications,
  getApplicationById,
  getAllApplications,
};
