const feedbackService = require("../services/feedback.service");
const asyncHandler = require("../utils/asyncHandler");
const ApiResponse = require("../utils/apiResponse");

const getLibrary = asyncHandler(async (_req, res) => res.json(new ApiResponse(200, await feedbackService.getLibrary(), "Feedback form library fetched.")));
const createTemplate = asyncHandler(async (req, res) => res.status(201).json(new ApiResponse(201, await feedbackService.createTemplate(req.body.name, req.body.questions), "Feedback form created.")));
const updateTemplate = asyncHandler(async (req, res) => res.json(new ApiResponse(200, await feedbackService.updateTemplate(req.params.id, req.body.name, req.body.questions), "Feedback form updated for future training forms.")));
const deleteTemplate = asyncHandler(async (req, res) => res.json(new ApiResponse(200, await feedbackService.deleteTemplate(req.params.id), "Feedback form deleted.")));
const assignTemplate = asyncHandler(async (req, res) => res.json(new ApiResponse(200, await feedbackService.assignTemplate(req.params.programmeType, req.body.templateId), "Feedback form assignment updated.")));
const getCertificateForm = asyncHandler(async (req, res) => res.json(new ApiResponse(200, await feedbackService.getFormForCertificate(req.params.certificateId, req.user.id), "Feedback form fetched.")));
const submitCertificateFeedback = asyncHandler(async (req, res) => res.status(201).json(new ApiResponse(201, await feedbackService.submitForCertificate(req.params.certificateId, req.user.id, req.body.answers), "Feedback submitted. Certificate access is now unlocked.")));
const getApplicationFeedback = asyncHandler(async (req, res) => res.json(new ApiResponse(200, await feedbackService.getApplicationFeedback(req.params.applicationId, req.user.id), "Training feedback form fetched.")));
const submitApplicationFeedback = asyncHandler(async (req, res) => res.status(201).json(new ApiResponse(201, await feedbackService.submitApplicationFeedback(req.params.applicationId, req.user.id, req.body.answers), "Feedback submitted.")));
const getAssessorFeedback = asyncHandler(async (req, res) => res.json(new ApiResponse(200, await feedbackService.getAssessorFeedback(req.params.enrollmentId, req.assessor.id), "Course feedback form fetched.")));
const submitAssessorFeedback = asyncHandler(async (req, res) => res.status(201).json(new ApiResponse(201, await feedbackService.submitAssessorFeedback(req.params.enrollmentId, req.assessor.id, req.body.answers), "Feedback submitted.")));
const getCompletedAssessorCourses = asyncHandler(async (_req, res) => res.json(new ApiResponse(200, await feedbackService.getCompletedAssessorCourses(), "Special programme feedback status fetched.")));
const getAssessorCourseReport = asyncHandler(async (req, res) => res.json(new ApiResponse(200, await feedbackService.getAssessorCourseReport(req.params.courseId), "Special programme feedback report fetched.")));
const exportAssessorCourseCsv = asyncHandler(async (req, res) => {
  const result = await feedbackService.getAssessorCourseCsv(req.params.courseId);
  res.type("text/csv");
  res.setHeader("Content-Disposition", `attachment; filename="${result.filename}"`);
  res.send(result.csv);
});
const getCompletedTrainings = asyncHandler(async (req, res) => res.json(new ApiResponse(200, await feedbackService.getCompletedTrainings(), "Feedback training status fetched.")));
const getTrainingReport = asyncHandler(async (req, res) => res.json(new ApiResponse(200, await feedbackService.getTrainingReport(req.params.trainingId), "Feedback report fetched.")));
const exportTrainingCsv = asyncHandler(async (req, res) => {
  const result = await feedbackService.getTrainingCsv(req.params.trainingId);
  res.type("text/csv");
  res.setHeader("Content-Disposition", `attachment; filename="${result.filename}"`);
  res.send(result.csv);
});

module.exports = { getLibrary, createTemplate, updateTemplate, deleteTemplate, assignTemplate, getCertificateForm, submitCertificateFeedback, getApplicationFeedback, submitApplicationFeedback, getAssessorFeedback, submitAssessorFeedback, getCompletedTrainings, getTrainingReport, exportTrainingCsv, getCompletedAssessorCourses, getAssessorCourseReport, exportAssessorCourseCsv };
