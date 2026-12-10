const certificateService = require("../services/certificate.service");

const ApiResponse = require("../utils/apiResponse");
const asyncHandler = require("../utils/asyncHandler");
const { getAuditMetadata } = require("../utils/audit");
const { ZipArchive } = require("archiver");

const issueCertificate = asyncHandler(async (req, res) => {
  const certificate = await certificateService.issueCertificate(
    req.params.applicationId,
    req.user,
    getAuditMetadata(req),
    req.body?.reason
  );

  return res.status(201).json(
    new ApiResponse(
      201,
      certificate,
      "Certificate issued successfully."
    )
  );
});

const bulkIssueCertificates = asyncHandler(async (req, res) => {
  const certificates = await certificateService.bulkIssueCertificates(
    req.body.applicationIds,
    req.user,
    getAuditMetadata(req),
    req.body.reason
  );
  return res.status(201).json(
    new ApiResponse(201, certificates, `${certificates.length} certificates issued successfully.`)
  );
});

const withholdCertificate = asyncHandler(async (req, res) => {
  const application = await certificateService.withholdCertificate(
    req.params.applicationId,
    req.user,
    getAuditMetadata(req),
    req.body?.reason
  );
  return res.status(200).json(
    new ApiResponse(200, application, "Certificate withheld successfully.")
  );
});

const releaseCertificate = asyncHandler(async (req, res) => {
  const application = await certificateService.releaseCertificate(
    req.params.applicationId,
    req.user,
    getAuditMetadata(req),
    req.body.reason
  );
  return res.status(200).json(
    new ApiResponse(200, application, "Certificate released successfully.")
  );
});

const reissueCertificate = asyncHandler(async (req, res) => {
  const certificate = await certificateService.reissueCertificate(
    req.params.id,
    req.user,
    getAuditMetadata(req),
    req.body.reason
  );
  return res.status(200).json(
    new ApiResponse(200, certificate, "Certificate reissued successfully.")
  );
});

const previewCertificate = asyncHandler(async (req, res) => {
  const result = await certificateService.previewCertificate(req.params.applicationId, req.params.attendeeId);
  res.type("application/pdf");
  res.setHeader("Content-Disposition", `${req.query.download === "1" ? "attachment" : "inline"}; filename="${result.filename}"`);
  res.send(result.pdf);
});

const getMyCertificates = asyncHandler(async (req, res) => {
  const certificates = await certificateService.getMyCertificates(
    req.user.id
  );

  return res.status(200).json(
    new ApiResponse(
      200,
      certificates,
      "Certificates fetched successfully."
    )
  );
});

const getCertificateById = asyncHandler(async (req, res) => {
  const certificate = await certificateService.getCertificateById(
    req.params.id
  );

  return res.status(200).json(
    new ApiResponse(
      200,
      certificate,
      "Certificate fetched successfully."
    )
  );
});

const getAllCertificates = asyncHandler(async (req, res) => {
  const certificates = await certificateService.getAllCertificates(req.query.trainingId);

  return res.status(200).json(
    new ApiResponse(
      200,
      certificates,
      "Certificates fetched successfully."
    )
  );
});

const submitFeedback = asyncHandler(async (req, res) => {
  const feedback = await certificateService.submitFeedback(
    req.params.applicationId, req.user.id, req.body.rating, req.body.writtenFeedback
  );
  res.status(201).json(new ApiResponse(201, feedback, "Feedback submitted. Certificate access is now unlocked."));
});

const getCertificateFile = asyncHandler(async (req, res) => {
  const file = await certificateService.getCertificateFile(req.params.id, req.user);
  res.type("application/pdf");
  res.setHeader(
    "Content-Disposition",
    `${req.query.download === "1" ? "attachment" : "inline"}; filename="${file.filename}"`
  );
  res.sendFile(file.filePath);
});

const verifyCertificate = asyncHandler(async (req, res) => {
  const certificate = await certificateService.getPublicVerification(req.params.token);
  res.json(new ApiResponse(200, certificate, "Certificate verification fetched."));
});

const getPublicCertificateFile = asyncHandler(async (req, res) => {
  const file = await certificateService.getPublicCertificateFile(req.params.token);
  res.type("application/pdf");
  res.setHeader("Content-Disposition", `inline; filename="${file.filename}"`);
  res.sendFile(file.filePath);
});

const downloadTrainingZip = asyncHandler(async (req, res) => {
  const result = await certificateService.getTrainingCertificateFiles(req.params.trainingId);
  const safeTitle = result.trainingTitle.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");
  res.type("application/zip");
  res.setHeader("Content-Disposition", `attachment; filename="IQAS-${safeTitle}-Certificates.zip"`);
  const archive = new ZipArchive({ zlib: { level: 9 } });
  archive.on("error", error => res.destroy(error));
  archive.pipe(res);
  result.files.forEach(file => archive.file(file.path, { name: file.name }));
  await archive.finalize();
});

module.exports = {
  issueCertificate,
  bulkIssueCertificates,
  withholdCertificate,
  releaseCertificate,
  reissueCertificate,
  previewCertificate,
  getMyCertificates,
  getCertificateById,
  getAllCertificates,
  submitFeedback,
  getCertificateFile,
  verifyCertificate,
  getPublicCertificateFile,
  downloadTrainingZip,
};
