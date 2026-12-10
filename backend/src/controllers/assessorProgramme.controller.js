const service = require("../services/assessorProgramme.service");
const turnstile = require("../services/turnstile.service");
const ApiResponse = require("../utils/apiResponse");
const asyncHandler = require("../utils/asyncHandler");
const { getAuditMetadata } = require("../utils/audit");
const prisma = require("../db/prisma");
const trainingImageService = require("../services/trainingImage.service");
const { resolvePaymentQr } = require("../utils/uploadStorage");
const ApiError = require("../utils/apiError");
const assessorCertificates = require("../services/assessorCertificate.service");
const { ZipArchive } = require("archiver");


exports.register = asyncHandler(async (req, res) => {
  await turnstile.verifyTurnstile(req.body.turnstileToken, req.ip);
  const account = await service.register(req.body);
  res.status(201).json(new ApiResponse(201, account, "Application submitted. Sign in with an email code."));
});
exports.login = asyncHandler(async (req, res) => {
  throw new ApiError(400, 'Use an email verification code to sign in.');
});
exports.logout = asyncHandler(async (req, res) => {
  await prisma.assessorAuthSession.update({ where: { id: req.assessorSession.id }, data: { revokedAt: new Date(), revocationReason: "LOGOUT" } });
  res.clearCookie("iqas_assessor_token", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/" });
  res.json(new ApiResponse(200, null, "Logged out."));
});
exports.me = asyncHandler(async (req, res) => res.json(new ApiResponse(200, await service.dashboard(req.assessor.id), "Assessor programme account.")));
exports.updateProfile = asyncHandler(async (req, res) => res.json(new ApiResponse(200, await service.updateProfile(req.assessor.id, req.body), "Profile updated.")));
exports.publicCourses = asyncHandler(async (_req, res) => res.json(new ApiResponse(200, await service.publicCourses(), "Published assessor programme courses.")));
exports.publicCourse = asyncHandler(async (req, res) => res.json(new ApiResponse(200, await service.publicCourse(req.params.id), "Published assessor programme course.")));
exports.trainerCourses = asyncHandler(async (req, res) => res.json(new ApiResponse(200, await service.trainerCourses(req.user.id), "Assigned assessor programme courses.")));
exports.availableCourses = asyncHandler(async (req, res) => res.json(new ApiResponse(200, await service.availableCourses(req.assessor.id), "Matching courses.")));
exports.selfEnroll = asyncHandler(async (req, res) => res.status(201).json(new ApiResponse(201, await service.selfEnroll(req.assessor.id, req.params.id), "Course registration successful.")));
exports.preRegister = asyncHandler(async (req, res) => res.status(201).json(new ApiResponse(201, await service.submitPreRegistration(req.assessor.id, req.params.id, req.body, req.files), "Pre-registration submitted for admin review.")));
exports.submitPayment = asyncHandler(async (req, res) => res.json(new ApiResponse(200, await service.submitAssessorPayment(req.assessor.id, req.params.id, req.body, req.file), "Payment submitted for review.")));
exports.downloadPreRegistrationDocument = asyncHandler(async (req, res) => {
  const file = await service.getPreRegistrationDocument(req.assessor, req.params.id, req.params.kind, false, req.query.submission);
  res.download(file.filePath, file.filename);
});
exports.assessorPaymentSettings = asyncHandler(async (_req, res) => {
  const settings = await prisma.paymentSettings.findUnique({ where: { id: 1 } });
  res.json(new ApiResponse(200, { recipientName: settings?.recipientName || null, upiId: settings?.upiId || null, instructions: settings?.instructions || null, isEnabled: settings?.isEnabled || false, bankAccountName: settings?.bankAccountName || null, bankAddress: settings?.bankAddress || null, bankAccountNumber: settings?.bankAccountNumber || null, bankIfsc: settings?.bankIfsc || null, bankDetailsEnabled: settings?.bankDetailsEnabled || false, qrUrl: settings?.isEnabled && settings?.qrStorageKey ? "/api/assessor-programme/payment-settings/qr" : null }, "Payment settings."));
});
exports.assessorPaymentQr = asyncHandler(async (_req, res) => {
  const settings = await prisma.paymentSettings.findUnique({ where: { id: 1 } });
  if (!settings?.isEnabled || !settings.qrStorageKey) throw new ApiError(404, "Payment QR is unavailable.");
  const filePath = resolvePaymentQr(settings.qrStorageKey);
  if (!filePath) throw new ApiError(404, "Payment QR is unavailable.");
  res.sendFile(filePath);
});
exports.downloadMaterial = asyncHandler(async (req, res) => {
  const file = await service.getMaterial(req.assessor.id, req.params.id, req.params.materialId);
  res.type(file.mimeType || "application/octet-stream");
  res.download(file.filePath, file.filename);
});
exports.adminList = asyncHandler(async (req, res) => res.json(new ApiResponse(200, await service.listAdmin(req.query.courseId, req.query.accountId), "Assessor programme management.")));
exports.review = asyncHandler(async (req, res) => res.json(new ApiResponse(200, await service.review(req.params.id, req.body, req.user.id), "Application review saved.")));
exports.reviewProfileChange = asyncHandler(async (req, res) => res.json(new ApiResponse(200, await service.reviewProfileChange(req.params.id, req.body, req.user.id), "Profile change review saved.")));
exports.reviewPreRegistration = asyncHandler(async (req, res) => res.json(new ApiResponse(200, await service.reviewPreRegistration(req.params.id, req.body, req.user.id), "Pre-registration review saved.")));
exports.reviewPayment = asyncHandler(async (req, res) => res.json(new ApiResponse(200, await service.reviewAssessorPayment(req.params.id, req.body, req.user.id), "Payment review saved.")));
exports.adminDownloadPreRegistrationDocument = asyncHandler(async (req, res) => {
  const file = await service.getPreRegistrationDocument(req.user, req.params.id, req.params.kind, true, req.query.submission);
  res.download(file.filePath, file.filename);
});
exports.createCourse = asyncHandler(async (req, res) => {
  const imageUrl = await trainingImageService.saveTrainingImage(req.files?.image?.[0]);
  let course;
  try {
    course = await service.createCourse({ ...req.body, imageUrl }, req.user.id);
    await service.addMaterials(course.id, req.files?.materials);
  } catch (error) {
    if (imageUrl) await trainingImageService.removeTrainingImage(imageUrl);
    throw error;
  }
  res.status(201).json(new ApiResponse(201, course, "Course created."));
});
exports.updateCourse = asyncHandler(async (req, res) => {
  const imageUrl = await trainingImageService.saveTrainingImage(req.files?.image?.[0]);
  const body = { ...req.body };
  if (imageUrl) body.imageUrl = imageUrl;
  if (body.removeImage === "true") body.imageUrl = null;
  const course = await service.updateCourse(req.params.id, body);
  await service.addMaterials(course.id, req.files?.materials);
  res.json(new ApiResponse(200, course, "Course updated."));
});
exports.assign = asyncHandler(async (req, res) => res.status(201).json(new ApiResponse(201, await service.assign(req.body.applicationId, req.body.courseId), "Candidate assigned to course.")));
exports.complimentaryRegister = asyncHandler(async (req, res) => res.status(201).json(new ApiResponse(201, await service.complimentaryRegister(req.user, req.body), "Complimentary registration completed.")));
exports.assignRetest = asyncHandler(async (req, res) => res.status(201).json(new ApiResponse(201, await service.assignRetest(req.user, req.body), "Free retest assigned.")));
exports.result = asyncHandler(async (req, res) => res.json(new ApiResponse(200, await service.recordResult(req.params.id, req.body, req.user.id), "Course result recorded.")));
exports.setFeedbackRequirement = asyncHandler(async (req, res) => {
  const enrollment = await service.setFeedbackRequirement(req.user, req.params.id, req.body.required, getAuditMetadata(req), req.body.reason);
  res.json(new ApiResponse(200, enrollment, enrollment.feedbackRequired ? "Feedback is required." : "Feedback requirement waived."));
});
exports.certificateList = asyncHandler(async (_req,res)=>res.json(new ApiResponse(200,await assessorCertificates.list(),"Assessor certificates.")));
exports.certificateGenerate = asyncHandler(async (req,res)=>res.status(201).json(new ApiResponse(201,await assessorCertificates.generate(req.body.enrollmentIds||[],req.user),"Certificates generated.")));
exports.certificateFile = asyncHandler(async (req,res)=>{const f=await assessorCertificates.file(req.params.id,req.query.signed==="1",req.query.revision);res.download(f.path,f.name)});
exports.certificateUpload = asyncHandler(async (req, res) => {
  let confirmations = [];
  try { confirmations = JSON.parse(req.body.confirmations || '[]'); } catch { throw new ApiError(400, 'Invalid upload confirmation.'); }
  if (!Array.isArray(confirmations)) throw new ApiError(400, 'Invalid upload confirmation.');
  res.json(new ApiResponse(200, await assessorCertificates.upload(req.files, req.user, { preview: req.body.preview === 'true', confirmations }), 'Certificate upload checked.'));
});
exports.certificateIssue = asyncHandler(async (req,res)=>res.json(new ApiResponse(200,await assessorCertificates.issue(req.body.certificateIds||[],req.user),"Certificates issued.")));
exports.certificateCourseDetails = asyncHandler(async (req,res)=>res.json(new ApiResponse(200,await assessorCertificates.courseDetails(req.params.id),"Certificate print details.")));
exports.certificateCourseDetailsSave = asyncHandler(async (req,res)=>res.json(new ApiResponse(200,await assessorCertificates.saveCourseDetails(req.params.id,req.body),"Certificate details saved. Approval is now required.")));
exports.certificateCourseDetailsApprove = asyncHandler(async (req,res)=>res.json(new ApiResponse(200,await assessorCertificates.approveCourseDetails(req.params.id,req.user),"Certificate details approved.")));
exports.certificateReissue = asyncHandler(async (req,res)=>res.json(new ApiResponse(200,await assessorCertificates.reissue(req.params.id,req.user),"Certificate prepared for reissue.")));
exports.certificateZip = asyncHandler(async (req,res)=>{const ids=String(req.query.ids||"").split(",").filter(Boolean);if(!ids.length)throw new ApiError(400,"Choose at least one certificate.");res.attachment("IQAS-assessor-certificates.zip");const zip=new ZipArchive({zlib:{level:9}});zip.pipe(res);for(const id of ids){const f=await assessorCertificates.file(id,false);zip.file(f.path,{name:f.name})}await zip.finalize()});
exports.verifyCertificate = asyncHandler(async (req,res)=>res.json(new ApiResponse(200,await assessorCertificates.verify(req.params.token),"Certificate verification.")));
exports.participantCertificateFile = asyncHandler(async (req,res)=>{const f=await assessorCertificates.participantFile(req.params.id,req.assessor.id);res.download(f.path,f.name)});
