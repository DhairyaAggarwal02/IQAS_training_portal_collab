const crypto = require("crypto");
const prisma = require("../db/prisma");
const { notify } = require("./notification.service");
const ApiError = require("../utils/apiError");
const { createAuditLog } = require("../utils/audit");
const { validateApplication, validateCertificate } = require("../utils/certificateValidation");
const { requireString } = require("../utils/inputValidation");
const { generateCertificatePdf, TEMPLATE_VERSION } = require("../utils/certificatePdf");
const {
  persistCertificate,
  resolveCertificate,
  removeCertificate,
} = require("../utils/certificateStorage");

const hashToken = token => crypto.createHash("sha256").update(token).digest("hex");
const publicAppUrl = () => (
  process.env.PUBLIC_APP_URL
  || process.env.FRONTEND_URL
  || "http://localhost:3000"
).replace(/\/$/, "");

const generateCertificateNumber = (certificatePrefix) => {
  const year = new Date().getFullYear();
  const suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 10).toUpperCase();
  const prefix = String(certificatePrefix || "CERT")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 30) || "CERT";
  return `${prefix}-${year}-${suffix}`;
};

const certificateInclude = {
  attendee: { include: { organizationMember: true, feedbackSubmissions: true } },
  application: {
    include: {
      user: {
        select: {
          id: true, firstName: true, lastName: true, organizationName: true,
          accountType: true, certificateDisplayName: true, certificateTitle: true,
          certificateCustomTitle: true, email: true, phone: true,
        },
      },
      training: {
        include: {
          materials: {
            select: { id: true, originalName: true, mimeType: true, sizeBytes: true, uploadedAt: true },
            orderBy: { uploadedAt: "asc" },
          },
        },
      },
      payments: true,
      feedback: true,
      feedbackSubmissions: true,
    },
  },
  issuedBy: {
    select: { id: true, firstName: true, lastName: true, email: true },
  },
};

const recipientNameFor = (application, attendee) => {
  const identity = application.user.accountType === "ORGANISATION"
    ? attendee.organizationMember
    : application.user;
  const name = identity?.certificateDisplayName || attendee.certificateDisplayName;
  if (!name?.trim()) {
    throw new ApiError(400, "Certificate cannot be issued until the attendee has a Certificate Display Name.");
  }
  const title = identity?.certificateTitle === "Other"
    ? identity.certificateCustomTitle
    : identity?.certificateTitle;
  return [title, name.trim()].filter(Boolean).join(" ");
};

const createCertificateForAttendee = async (tx, application, attendee, actor, metadata, reason, cleanup) => {
  const existing = application.certificates?.find(
    certificate => certificate.attendeeId === attendee.id && certificate.status === "VALID"
  ) || await tx.certificate.findFirst({
    where: { attendeeId: attendee.id, status: "VALID" },
  });
  if (existing) return null;

  const certificateNumber = generateCertificateNumber(application.training.certificatePrefix);
  const token = crypto.randomBytes(32).toString("base64url");
  const issuedAt = new Date();
  const recipientName = recipientNameFor(application, attendee);
  const verificationUrl = `${publicAppUrl()}/verify-certificate/${token}`;
  const pdf = await generateCertificatePdf({
    certificateNumber,
    recipientName,
    trainingTitle: application.training.title,
    startTime: application.training.startTime,
    endTime: application.training.endTime,
    timezone: application.training.timezone,
    issuedAt,
    verificationUrl,
  });
  const storageKey = await persistCertificate(pdf);
  cleanup.push(storageKey);

  const certificate = await tx.certificate.create({
    data: {
      applicationId: application.id,
      attendeeId: attendee.id,
      certificateNumber,
      storageKey,
      verificationTokenHash: hashToken(token),
      status: "VALID",
      recipientName,
      trainingTitle: application.training.title,
      trainingStartTime: application.training.startTime,
      trainingEndTime: application.training.endTime,
      trainingTimezone: application.training.timezone,
      templateVersion: TEMPLATE_VERSION,
      issuedAt,
      issuedById: Number(actor.id),
    },
    include: certificateInclude,
  });
  await createAuditLog(tx, {
    action: "CERTIFICATE_ISSUED",
    entityType: "CERTIFICATE",
    entityId: certificate.id,
    actor,
    targetUserId: application.user.id,
    newValues: {
      certificateNumber, applicationId: application.id, attendeeId: attendee.id,
      recipientName, trainingId: application.training.id,
    },
    reason,
    metadata,
  });
  await notify(tx, application.user.id, {
    title: "Certificate ready",
    message: `Your certificate for ${application.training.title} is ready to download.`,
    link: "/dashboard/user/certificates", category: "CERTIFICATE",
  });
  return certificate;
};

const issueApplications = async (applicationIds, actor, metadata, reason) => {
  const ids = [...new Set(applicationIds.map(Number))];
  if (!ids.length || ids.length > 250 || ids.some(id => !Number.isSafeInteger(id) || id <= 0)) {
    throw new ApiError(400, "Select between 1 and 250 valid applications.");
  }
  const cleanup = [];
  try {
    const certificates = await prisma.$transaction(async tx => {
      const generated = [];
      for (const applicationId of [...ids].sort((a, b) => a - b)) {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(1001, CAST(${applicationId} AS INTEGER))::text`;
        const application = await validateApplication(applicationId, tx);
        for (const attendee of application.attendees) {
          const certificate = await createCertificateForAttendee(
            tx, application, attendee, actor, metadata, reason, cleanup
          );
          if (certificate) generated.push(certificate);
        }
      }
      if (!generated.length) throw new ApiError(400, "All selected attendees already have certificates.");
      return generated;
    }, { timeout: 30000 });
    cleanup.length = 0;
    return certificates;
  } catch (error) {
    await Promise.all(cleanup.map(removeCertificate));
    throw error;
  }
};

const issueCertificate = async (applicationId, actor, metadata, reason) => (
  issueApplications([applicationId], actor, metadata, reason)
);

const bulkIssueCertificates = async (applicationIds, actor, metadata, reason) => {
  if (!Array.isArray(applicationIds)) throw new ApiError(400, "Select at least one application.");
  return issueApplications(applicationIds, actor, metadata, reason);
};

const withholdCertificate = async (applicationId, actor, metadata, reason) => {
  const normalizedReason = requireString(reason, "Withholding reason", { max: 1000 });
  return prisma.$transaction(async tx => {
    const application = await tx.application.findUnique({
      where: { id: Number(applicationId) },
      include: { certificates: { where: { status: "VALID" } }, user: true, training: true },
    });
    if (!application) throw new ApiError(404, "Application not found.");
    if (application.status !== "APPROVED") throw new ApiError(400, "Only approved applications can have certificates withheld.");
    if (application.certificates.length) throw new ApiError(400, "Issued certificates cannot be withheld; reissue or revoke the affected certificate.");
    if (application.certificateWithheld) throw new ApiError(400, "Certificate is already withheld.");
    const updated = await tx.application.update({
      where: { id: application.id },
      data: {
        certificateWithheld: true,
        certificateWithheldReason: normalizedReason,
        certificateWithheldAt: new Date(),
        certificateWithheldById: Number(actor.id),
      },
      include: { user: true, training: true, certificates: true },
    });
    await createAuditLog(tx, {
      action: "CERTIFICATE_WITHHELD", entityType: "APPLICATION", entityId: application.id,
      actor, targetUserId: application.userId, oldValues: { certificateWithheld: false },
      newValues: { certificateWithheld: true }, reason: normalizedReason, metadata,
    });
    return updated;
  });
};

const releaseCertificate = async (applicationId, actor, metadata, reason) => prisma.$transaction(async tx => {
  const application = await tx.application.findUnique({ where: { id: Number(applicationId) } });
  if (!application) throw new ApiError(404, "Application not found.");
  if (!application.certificateWithheld) throw new ApiError(400, "Certificate is not currently withheld.");
  const updated = await tx.application.update({
    where: { id: application.id },
    data: {
      certificateWithheld: false, certificateWithheldReason: null,
      certificateWithheldAt: null, certificateWithheldById: null,
    },
    include: { user: true, training: true, certificates: true },
  });
  await createAuditLog(tx, {
    action: "CERTIFICATE_RELEASED", entityType: "APPLICATION", entityId: application.id,
    actor, targetUserId: application.userId,
    oldValues: { certificateWithheld: true, reason: application.certificateWithheldReason },
    newValues: { certificateWithheld: false }, reason, metadata,
  });
  return updated;
});

const reissueCertificate = async (certificateId, actor, metadata, reason) => {
  const normalizedReason = requireString(reason, "Reissue reason", { max: 1000 });
  const oldCertificate = await prisma.certificate.findUnique({
    where: { id: Number(certificateId) },
    include: certificateInclude,
  });
  validateCertificate(oldCertificate);
  if (!["VALID", "LEGACY"].includes(oldCertificate.status)) {
    throw new ApiError(400, "Only a current or legacy certificate can be reissued.");
  }

  const application = await validateApplication(oldCertificate.applicationId, prisma, { requireFeedback: false });
  const attendee = application.attendees.find(item => item.id === oldCertificate.attendeeId);
  if (!attendee) throw new ApiError(400, "The certificate attendee could not be resolved.");
  const cleanup = [];
  try {
    const created = await prisma.$transaction(async tx => {
      await tx.certificate.update({
        where: { id: oldCertificate.id },
        data: { status: "REISSUED", revokedAt: new Date() },
      });
      const certificateNumber = generateCertificateNumber(application.training.certificatePrefix);
      const token = crypto.randomBytes(32).toString("base64url");
      const issuedAt = new Date();
      const recipientName = recipientNameFor(application, attendee);
      const pdf = await generateCertificatePdf({
        certificateNumber, recipientName, trainingTitle: application.training.title,
        startTime: application.training.startTime, endTime: application.training.endTime,
        timezone: application.training.timezone, issuedAt,
        verificationUrl: `${publicAppUrl()}/verify-certificate/${token}`,
      });
      const storageKey = await persistCertificate(pdf);
      cleanup.push(storageKey);
      const certificate = await tx.certificate.create({
        data: {
          applicationId: application.id, attendeeId: attendee.id, certificateNumber,
          storageKey, verificationTokenHash: hashToken(token), status: "VALID",
          recipientName, trainingTitle: application.training.title,
          trainingStartTime: application.training.startTime,
          trainingEndTime: application.training.endTime,
          trainingTimezone: application.training.timezone,
          templateVersion: TEMPLATE_VERSION, issuedAt, issuedById: Number(actor.id),
          replacesCertificateId: oldCertificate.id,
        },
        include: certificateInclude,
      });
      await createAuditLog(tx, {
        action: "CERTIFICATE_REISSUED", entityType: "CERTIFICATE", entityId: certificate.id,
        actor, targetUserId: application.user.id,
        oldValues: { certificateNumber: oldCertificate.certificateNumber },
        newValues: { certificateNumber, replacesCertificateId: oldCertificate.id },
        reason: normalizedReason, metadata,
      });
      return certificate;
    }, { timeout: 30000 });
    cleanup.length = 0;
    return created;
  } catch (error) {
    await Promise.all(cleanup.map(removeCertificate));
    throw error;
  }
};

const previewCertificate = async (applicationId, attendeeId) => {
  const application = await prisma.application.findUnique({
    where: { id: Number(applicationId) },
    include: {
      training: true,
      user: true,
      attendees: { include: { organizationMember: true } },
    },
  });
  if (!application) throw new ApiError(404, "Application not found.");
  if (application.status !== "APPROVED") throw new ApiError(400, "Only approved participants can have a certificate preview.");
  if (new Date(application.training.endTime).getTime() > Date.now()) {
    throw new ApiError(400, "Certificate previews are available after the training is completed.");
  }
  const attendee = application.attendees.find(item => item.id === Number(attendeeId));
  if (!attendee) throw new ApiError(404, "Participant not found for this application.");
  const recipientName = recipientNameFor(application, attendee);
  const prefix = String(application.training.certificatePrefix || "CERT").trim().toUpperCase();
  const pdf = await generateCertificatePdf({
    certificateNumber: `${prefix}-PREVIEW`, recipientName,
    trainingTitle: application.training.title,
    startTime: application.training.startTime, endTime: application.training.endTime,
    timezone: application.training.timezone, issuedAt: new Date(),
    verificationUrl: "", preview: true,
  });
  return {
    pdf,
    filename: `IQAS-${recipientName.replace(/[^a-z0-9]+/gi, "-")}-Certificate-Preview.pdf`,
  };
};

const submitFeedback = async (applicationId, userId, rating, writtenFeedback) => {
  const normalizedRating = Number(rating);
  if (!Number.isInteger(normalizedRating) || normalizedRating < 1 || normalizedRating > 5) {
    throw new ApiError(400, "Choose a rating from 1 to 5 stars.");
  }
  const text = requireString(writtenFeedback, "Written feedback", { min: 5, max: 5000 });
  const application = await prisma.application.findFirst({
    where: {
      id: Number(applicationId), userId: Number(userId),
      certificates: { some: { status: "VALID" } },
    },
    include: { feedback: true },
  });
  if (!application) throw new ApiError(404, "An issued certificate was not found for this application.");
  if (application.feedback) throw new ApiError(409, "Feedback has already been submitted for this training.");
  return prisma.trainingFeedback.create({
    data: { applicationId: application.id, rating: normalizedRating, writtenFeedback: text },
  });
};

const getMyCertificates = async userId => {
  const certificates = await prisma.certificate.findMany({
    where: { status: "VALID", application: { userId: Number(userId) } },
    include: certificateInclude,
    orderBy: { issuedAt: "desc" },
  });
  return certificates.map(certificate => {
    const accessUnlocked = !certificate.application.feedbackRequired
      || Boolean(certificate.application.feedback || certificate.application.feedbackSubmissions?.length);
    return ({
    ...certificate,
    storageKey: undefined,
    verificationTokenHash: undefined,
    application: {
      ...certificate.application,
      training: {
        ...certificate.application.training,
        materialStorageKey: undefined,
      },
    },
    accessUnlocked,
    certificateUrl: accessUnlocked ? `/api/certificates/${certificate.id}/file` : null,
    materials: accessUnlocked
      ? certificate.application.training.materials.map(material => ({
        ...material,
        url: `/api/v1/trainings/${certificate.application.training.id}/materials/${material.id}`,
      }))
      : [],
    materialAvailable: Boolean(
      accessUnlocked && certificate.application.training.materials.length
    ),
  });
  });
};

const getCertificateFile = async (certificateId, actor) => {
  const certificate = await prisma.certificate.findUnique({
    where: { id: Number(certificateId) },
    include: { attendee: { include: { feedbackSubmissions: true } }, application: { include: { feedback: true, feedbackSubmissions: true } } },
  });
  validateCertificate(certificate);
  if (certificate.status !== "VALID") throw new ApiError(410, "This certificate is no longer valid.");
  if (actor.role === "USER") {
    if (certificate.application.userId !== Number(actor.id)) throw new ApiError(403, "You cannot access this certificate.");
    if (certificate.application.feedbackRequired && !certificate.application.feedback && !certificate.application.feedbackSubmissions?.length) throw new ApiError(403, "Submit training feedback to unlock this certificate.");
  }
  const filePath = resolveCertificate(certificate.storageKey);
  if (!filePath) throw new ApiError(404, "The generated certificate file is unavailable.");
  return { filePath, filename: `IQAS-${certificate.certificateNumber}.pdf` };
};

const getPublicVerification = async token => {
  const certificate = await prisma.certificate.findUnique({
    where: { verificationTokenHash: hashToken(requireString(token, "Verification token", { max: 200 })) },
  });
  validateCertificate(certificate);
  return {
    certificateNumber: certificate.certificateNumber,
    recipientName: certificate.recipientName,
    trainingTitle: certificate.trainingTitle,
    trainingStartTime: certificate.trainingStartTime,
    trainingEndTime: certificate.trainingEndTime,
    trainingTimezone: certificate.trainingTimezone,
    issuedAt: certificate.issuedAt,
    status: certificate.status,
    certificateUrl: null,
  };
};

const getPublicCertificateFile = async token => {
  throw new ApiError(403, 'Public verification does not provide a certificate download. Sign in as the owner to download it.');
};

const getCertificateById = async certificateId => {
  const certificate = await prisma.certificate.findUnique({
    where: { id: Number(certificateId) }, include: certificateInclude,
  });
  validateCertificate(certificate);
  return certificate;
};

const getAllCertificates = (trainingId) => prisma.certificate.findMany({
  where: { status: { in: ["VALID", "LEGACY"] }, application: { trainingId: require('../utils/queryId')(trainingId) } },
  include: certificateInclude,
  orderBy: { issuedAt: "desc" },
});

const getTrainingCertificateFiles = async trainingId => {
  const certificates = await prisma.certificate.findMany({
    where: { status: "VALID", application: { trainingId: Number(trainingId) } },
    include: { application: { select: { training: { select: { title: true } } } } },
    orderBy: [{ recipientName: "asc" }, { certificateNumber: "asc" }],
  });
  if (!certificates.length) throw new ApiError(404, "No issued certificates were found for this training.");
  return {
    trainingTitle: certificates[0].application.training.title,
    files: certificates.map(certificate => ({
      path: resolveCertificate(certificate.storageKey),
      name: `${certificate.recipientName.replace(/[^a-z0-9]+/gi, "-")}-${certificate.certificateNumber}.pdf`,
    })).filter(file => file.path),
  };
};

module.exports = {
  issueCertificate,
  bulkIssueCertificates,
  withholdCertificate,
  releaseCertificate,
  reissueCertificate,
  previewCertificate,
  submitFeedback,
  getMyCertificates,
  getCertificateFile,
  getPublicVerification,
  getPublicCertificateFile,
  getCertificateById,
  getAllCertificates,
  getTrainingCertificateFiles,
};
