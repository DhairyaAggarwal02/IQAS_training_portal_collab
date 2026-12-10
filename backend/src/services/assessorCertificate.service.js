const crypto = require("crypto");
const fs = require('node:fs/promises');
const path = require('node:path');
const { PDFDocument } = require('pdf-lib');
const { createAuditLog } = require('../utils/audit');
const { feedbackReady, finalResult } = require('../utils/assessorWorkflow');
const prisma = require("../db/prisma");
const ApiError = require("../utils/apiError");
const { generateAssessorCertificatePdf } = require("../utils/assessorCertificatePdf");
const { persistAssessorCertificate, resolveAssessorCertificate, removeAssessorCertificate } = require("../utils/certificateStorage");

const publicUrl = () => String(process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/$/, "");
const tokenHash = token => crypto.createHash("sha256").update(token).digest("hex");
const documentIdentity = (number, revision, hash) => `IQAS:${number}:R${revision}:${hash}`;
const clean = (value, label, max = 500) => {
  const text = String(value || "").trim();
  if (!text) throw new ApiError(400, `${label} is required.`);
  if (text.length > max) throw new ApiError(400, `${label} is too long.`);
  return text;
};
const sameInstant = (first, second) => new Date(first || 0).getTime() === new Date(second || 0).getTime();
const certificateIsCurrent = certificate => Boolean(certificate.enrollment.course.certificateApprovedAt)
  && sameInstant(certificate.printSnapshot?.approvedAt, certificate.enrollment.course.certificateApprovedAt)
  && certificate.printSnapshot?.recipientName === certificate.enrollment.account.certificateName;
const courseYear = course => {
  const date = course.endTime || course.startTime || new Date();
  try { return new Intl.DateTimeFormat("en", { year: "numeric", timeZone: course.timezone || "UTC" }).format(new Date(date)); }
  catch { return String(new Date(date).getUTCFullYear()); }
};

const defaultDetails = course => ({
  printedTitle: course.pathway === "INDUCTION" ? "INDUCTION TRAINING COURSE" : "ASSESSOR TRAINING COURSE",
  applicableStandard: { TESTING_CALIBRATION: "ISO/IEC 17025:2017", MEDICAL_TESTING: "ISO 15189:2022", PROFICIENCY_TESTING_PROVIDER: "ISO/IEC 17043", REFERENCE_MATERIAL_PRODUCER: "ISO 17034", INSPECTION_BODY: "ISO/IEC 17020" }[course.applicationType],
  includeStandard: true,
  numberPrefix: course.pathway === "INDUCTION" ? "IQAS-IND" : "IQAS-AT",
  successfulWording: "has successfully completed", participationWording: "has participated in", inductionWording: "has successfully completed",
  dateText: course.startTime ? `from ${new Date(course.startTime).toLocaleDateString("en-GB", { timeZone: course.timezone || "UTC" })} to ${new Date(course.endTime).toLocaleDateString("en-GB", { timeZone: course.timezone || "UTC" })}` : "on dates confirmed by IQAS",
  modeText: course.mode === "ONLINE" ? "virtual mode" : course.mode.toLowerCase(), venueText: course.location || "",
  organisationName: "INTERNATIONAL QUALITY AND ACCREDITATION SERVICES", signatoryOneName: "Pooja Aggarwal", signatoryOneTitle: "Director, IQAS",
  signatoryTwoName: "R. S. Rana", signatoryTwoTitle: "Director, IQAS",
  officeAddress: "Registered Office: 611, 6th Floor, D-Mall, Netaji Subhash Place, New Delhi - 110034", website: "www.iqasglobal.com",
});

const validateDetails = (body, course) => ({
  printedTitle: clean(body.printedTitle, "Printed course title", 200), applicableStandard: clean(body.applicableStandard, "Applicable ISO standard", 100),
  includeStandard: body.includeStandard !== false, numberPrefix: clean(body.numberPrefix, "Certificate number prefix", 30).replace(/[^A-Za-z0-9-]/g, ""),
  successfulWording: clean(body.successfulWording, "Successful completion wording", 160), participationWording: clean(body.participationWording, "Participation wording", 160),
  inductionWording: clean(body.inductionWording, "Induction wording", 160), dateText: clean(body.dateText, "Printed training dates", 300), modeText: clean(body.modeText, "Delivery mode", 100),
  venueText: String(body.venueText || "").trim().slice(0, 500), organisationName: clean(body.organisationName, "Organisation name", 200),
  signatoryOneName: clean(body.signatoryOneName, "First signatory name", 120), signatoryOneTitle: clean(body.signatoryOneTitle, "First signatory designation", 120),
  signatoryTwoName: clean(body.signatoryTwoName, "Second signatory name", 120), signatoryTwoTitle: clean(body.signatoryTwoTitle, "Second signatory designation", 120),
  officeAddress: clean(body.officeAddress, "Office address", 300), website: clean(body.website, "Website", 150),
  courseTitle: course.title, applicationType: course.applicationType, pathway: course.pathway,
});

const include = {
  enrollment: { include: { course: true, account: { select: { id: true, firstName: true, lastName: true, certificateName: true, email: true } }, application: true } },
  generatedBy: { select: { firstName: true, lastName: true } }, uploadedBy: { select: { firstName: true, lastName: true } }, issuedBy: { select: { firstName: true, lastName: true } },
  revisions: { orderBy: { revision: "desc" } },
};

const list = async () => (await prisma.assessorCertificate.findMany({ include, orderBy: { createdAt: "desc" } })).map(certificate => ({ ...certificate, reissueRequired: !certificateIsCurrent(certificate) }));

const generate = async (ids, actor) => {
  if (!Array.isArray(ids) || !ids.length) throw new ApiError(400, "Choose at least one participant.");
  const normalized = [...new Set(ids.map(Number))];
  if (normalized.length > 100 || normalized.some(id => !Number.isInteger(id) || id < 1)) throw new ApiError(400, "Choose between 1 and 100 valid enrolment IDs.");
  const enrollments = await prisma.assessorEnrollment.findMany({ where: { id: { in: normalized } }, include: { course: true, account: true, certificate: true, feedbackSubmission: true } });
  if (enrollments.length !== normalized.length) throw new ApiError(404, "One or more enrolments were not found.");
  const made = [];
  for (const enrollment of enrollments) {
    if (enrollment.certificate) {
      const current = { ...enrollment.certificate, enrollment: { course: enrollment.course, account: enrollment.account } };
      if (!certificateIsCurrent(current)) throw new ApiError(409, `${enrollment.account.certificateName}'s existing certificate is outdated. Use Reissue instead.`);
      made.push(enrollment.certificate); continue;
    }
    if (!["PROMOTED", "FAILED"].includes(enrollment.status)) throw new ApiError(400, "Certificates can only be generated after a pass or fail result.");
    if (enrollment.feedbackRequired && !enrollment.feedbackSubmission) throw new ApiError(400, `Feedback is still pending for ${enrollment.account.certificateName}. Complete or waive it before generating a certificate.`);
    if (!enrollment.course.certificateApprovedAt || !enrollment.course.certificateDetails) throw new ApiError(400, `Approve certificate details for ${enrollment.course.title} before generating certificates.`);
    const type = enrollment.course.pathway === "INDUCTION" ? "INDUCTION_INTERNAL" : enrollment.status === "PROMOTED" ? "ASSESSOR_PASSED" : "PARTICIPATION";
    const token = crypto.randomBytes(32).toString("hex");
    const number = `${enrollment.course.certificateDetails.numberPrefix}-${type === "PARTICIPATION" ? "P-" : ""}${courseYear(enrollment.course)}-${String(enrollment.id).padStart(6, "0")}`;
    const snapshot = { ...enrollment.course.certificateDetails, recipientName: enrollment.account.certificateName, outcome: type, approvedAt: enrollment.course.certificateApprovedAt };
    const pdf = await generateAssessorCertificatePdf({ certificateNumber: number, name: enrollment.account.certificateName, course: enrollment.course, type, printDetails: snapshot, verificationUrl: `${publicUrl()}/verify-assessor-certificate/${token}`, documentIdentity: documentIdentity(number, 1, tokenHash(token)) });
    const key = await persistAssessorCertificate(pdf);
    try { made.push(await prisma.$transaction(async tx => {
      const certificate = await tx.assessorCertificate.create({ data: { enrollmentId: enrollment.id, certificateNumber: number, type, verificationTokenHash: tokenHash(token), printSnapshot: snapshot, unsignedStorageKey: key, generatedById: actor.id }, include });
      await createAuditLog(tx, { actor, action: 'ASSESSOR_CERTIFICATE_PREPARED', entityType: 'ASSESSOR_CERTIFICATE', entityId: certificate.id, newValues: { revision: 1, recipientName: snapshot.recipientName } });
      return certificate;
    })); } catch (error) { await removeAssessorCertificate(key); throw error; }
  }
  return made;
};

const saveCourseDetails = async (courseId, body) => {
  const course = await prisma.assessorCourse.findUnique({ where: { id: Number(courseId) } });
  if (!course) throw new ApiError(404, "Course not found.");
  return prisma.assessorCourse.update({ where: { id: course.id }, data: { certificateDetails: validateDetails(body, course), certificateApprovedAt: null, certificateApprovedById: null } });
};
const approveCourseDetails = async (courseId, actor) => {
  const course = await prisma.assessorCourse.findUnique({ where: { id: Number(courseId) } });
  if (!course) throw new ApiError(404, "Course not found.");
  if (!course.certificateDetails) throw new ApiError(400, "Save the certificate details before approving them.");
  return prisma.assessorCourse.update({ where: { id: course.id }, data: { certificateApprovedAt: new Date(), certificateApprovedById: actor.id } });
};
const courseDetails = async courseId => {
  const course = await prisma.assessorCourse.findUnique({ where: { id: Number(courseId) }, include: { certificateApprovedBy: { select: { firstName: true, lastName: true } } } });
  if (!course) throw new ApiError(404, "Course not found.");
  return { details: course.certificateDetails || defaultDetails(course), approvedAt: course.certificateApprovedAt, approvedBy: course.certificateApprovedBy };
};

const archiveCurrent = (tx, certificate) => tx.assessorCertificateRevision.upsert({
  where: { certificateId_revision: { certificateId: certificate.id, revision: certificate.revision } },
  create: { certificateId: certificate.id, revision: certificate.revision, verificationTokenHash: certificate.verificationTokenHash, printSnapshot: certificate.printSnapshot, unsignedStorageKey: certificate.unsignedStorageKey, signedStorageKey: certificate.signedStorageKey, signedFileName: certificate.signedFileName, signedChecksum: certificate.signedChecksum, status: certificate.status, generatedById: certificate.generatedById, uploadedById: certificate.uploadedById, uploadedAt: certificate.uploadedAt, issuedById: certificate.issuedById, issuedAt: certificate.issuedAt },
  update: {},
});

const reissue = async (id, actor) => {
  const certificate = await prisma.assessorCertificate.findUnique({ where: { id: Number(id) }, include: { enrollment: { include: { course: true, account: true } } } });
  if (!certificate) throw new ApiError(404, "Certificate not found.");
  if (!certificate.enrollment.course.certificateApprovedAt || !certificate.enrollment.course.certificateDetails) throw new ApiError(400, "Approve the current certificate details before reissuing.");
  const token = crypto.randomBytes(32).toString("hex");
  const snapshot = { ...certificate.enrollment.course.certificateDetails, recipientName: certificate.enrollment.account.certificateName, outcome: certificate.type, approvedAt: certificate.enrollment.course.certificateApprovedAt };
  const pdf = await generateAssessorCertificatePdf({ certificateNumber: certificate.certificateNumber, name: certificate.enrollment.account.certificateName, course: certificate.enrollment.course, type: certificate.type, printDetails: snapshot, verificationUrl: `${publicUrl()}/verify-assessor-certificate/${token}`, documentIdentity: documentIdentity(certificate.certificateNumber, certificate.revision + 1, tokenHash(token)) });
  const key = await persistAssessorCertificate(pdf);
  try { return await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(1006, CAST(${certificate.id} AS INTEGER))::text`;
    const current = await tx.assessorCertificate.findUnique({ where: { id: certificate.id } });
    if (current.revision !== certificate.revision) throw new ApiError(409, 'This certificate was already reissued. Refresh before continuing.');
    await archiveCurrent(tx, current);
    await createAuditLog(tx, { actor, action: 'CERTIFICATE_REISSUED', entityType: 'ASSESSOR_CERTIFICATE', entityId: certificate.id, oldValues: { revision: certificate.revision }, newValues: { revision: certificate.revision + 1 } });
    return tx.assessorCertificate.update({ where: { id: certificate.id }, data: { verificationTokenHash: tokenHash(token), printSnapshot: snapshot, revision: { increment: 1 }, unsignedStorageKey: key, signedStorageKey: null, signedFileName: null, signedChecksum: null, status: "GENERATED", generatedById: actor.id, uploadedById: null, uploadedAt: null, issuedById: null, issuedAt: null } });
  }); } catch (error) { await removeAssessorCertificate(key); throw error; }
};

const file = async (id, signed = false, revision = null) => {
  const certificate = await prisma.assessorCertificate.findUnique({ where: { id: Number(id) } });
  if (!certificate) throw new ApiError(404, "Certificate not found.");
  let source = certificate;
  if (revision && Number(revision) !== certificate.revision) {
    source = await prisma.assessorCertificateRevision.findUnique({ where: { certificateId_revision: { certificateId: certificate.id, revision: Number(revision) } } });
    if (!source) throw new ApiError(404, "Certificate revision not found.");
  }
  const key = signed ? source.signedStorageKey : source.unsignedStorageKey;
  if (!key) throw new ApiError(404, "The requested certificate file is unavailable.");
  return { path: resolveAssessorCertificate(key), name: `${certificate.certificateNumber}-R${source.revision}${signed ? "-SIGNED" : ""}.pdf` };
};

const upload = async (files, actor, { preview = false, confirmations = [] } = {}) => {
  if (!files?.length) throw new ApiError(400, 'Choose at least one PDF.');
  const results = [];
  const matches = [];
  const seen = new Set();
  for (const uploaded of files) {
    await require('./uploadScan.service').scanUpload(uploaded.buffer);
    const filename = path.basename(uploaded.originalname);
    const match = /^(.*)-R([1-9][0-9]*)(?:-SIGNED)?\.pdf$/i.exec(filename);
    const reject = reason => results.push({ file: filename, matched: false, reason });
    if (!match) { reject('Keep the downloaded certificate number and revision in the filename: NUMBER-R1-SIGNED.pdf.'); continue; }
    const certificate = await prisma.assessorCertificate.findUnique({ where: { certificateNumber: match[1] }, include: { enrollment: { include: { course: true, account: true } } } });
    if (!certificate || !['GENERATED', 'SIGNED_UPLOADED'].includes(certificate.status)) { reject('No certificate awaiting upload matches this filename.'); continue; }
    if (Number(match[2]) !== certificate.revision || !certificateIsCurrent(certificate)) { reject('This revision is outdated. Download and sign the current revision.'); continue; }
    if (seen.has(certificate.id)) { reject('This batch contains more than one file for the same certificate.'); continue; }
    seen.add(certificate.id);
    let document;
    try { document = await PDFDocument.load(uploaded.buffer, { updateMetadata: false }); }
    catch { reject('This file could not be read as a PDF.'); continue; }
    const expected = documentIdentity(certificate.certificateNumber, certificate.revision, certificate.verificationTokenHash);
    const original = await fs.readFile(resolveAssessorCertificate(certificate.unsignedStorageKey));
    // Legacy PDFs can be signed incrementally without changing their original bytes.
    const preservesOriginal = uploaded.buffer.length > original.length && uploaded.buffer.subarray(0, original.length).equals(original);
    if (document.getSubject() !== expected && !preservesOriginal) { reject('PDF identity does not match this certificate revision. Reissue older certificates before signing, or retain PDF metadata when signing.'); continue; }
    const checksum = crypto.createHash('sha256').update(uploaded.buffer).digest('hex');
    if (uploaded.buffer.equals(original)) { reject('This is the original unsigned PDF. Upload the copy after applying DSC.'); continue; }
    const result = { file: filename, matched: true, certificateId: certificate.id, revision: certificate.revision, checksum, certificateNumber: certificate.certificateNumber, recipientName: certificate.enrollment.account.certificateName, courseTitle: certificate.enrollment.course.title };
    results.push(result);
    matches.push({ certificate, uploaded, result });
  }
  if (preview) return results;
  if (matches.some(({ result }) => !confirmations.some(item => item.certificateId === result.certificateId && item.revision === result.revision && item.checksum === result.checksum && item.signatureReviewed === true))) throw new ApiError(400, 'Confirm that you independently checked both expected DSC signatures and document integrity for every PDF. The portal does not validate signatures.');
  if (results.some(item => !item.matched)) throw new ApiError(400, 'Resolve every unmatched or duplicate file before confirming the batch.');
  if (matches.some(({ result }) => !confirmations.some(item => item.certificateId === result.certificateId && item.revision === result.revision && item.checksum === result.checksum))) throw new ApiError(409, 'Preview and confirm the exact files before uploading.');
  const stored = [];
  try {
    for (const item of matches) stored.push({ ...item, key: await persistAssessorCertificate(item.uploaded.buffer) });
    await prisma.$transaction(async tx => {
      for (const { certificate, uploaded, result, key } of stored.sort((a, b) => a.certificate.id - b.certificate.id)) {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(1006, CAST(${certificate.id} AS INTEGER))::text`;
        const current = await tx.assessorCertificate.findUnique({ where: { id: certificate.id }, include: { enrollment: { include: { course: true, account: true } } } });
        if (!current || current.revision !== result.revision || !['GENERATED', 'SIGNED_UPLOADED'].includes(current.status) || !certificateIsCurrent(current)) throw new ApiError(409, 'A certificate changed after preview. Preview this batch again.');
        await tx.assessorCertificate.update({ where: { id: current.id }, data: { signedStorageKey: key, signedFileName: uploaded.originalname, signedChecksum: result.checksum, status: 'SIGNED_UPLOADED', uploadedById: actor.id, uploadedAt: new Date() } });
        await createAuditLog(tx, { actor, action: 'ASSESSOR_CERTIFICATE_UPLOADED', entityType: 'ASSESSOR_CERTIFICATE', entityId: current.id, oldValues: { signedStorageKey: current.signedStorageKey, signedChecksum: current.signedChecksum }, newValues: { revision: current.revision, checksum: result.checksum, signedStorageKey: key, signatureVerification: 'ADMIN_ATTESTED', signatureReviewedAt: new Date().toISOString() } });
      }
    }, { isolationLevel: 'Serializable', timeout: 15000 });
  } catch (error) {
    await Promise.all(stored.map(item => fs.unlink(resolveAssessorCertificate(item.key)).catch(() => {})));
    throw error;
  }
  return results;
};

const issue = async (ids, actor) => prisma.$transaction(async tx => {
  if (!Array.isArray(ids) || !ids.length) throw new ApiError(400, "Choose at least one certificate.");
  const normalized = [...new Set(ids.map(Number))];
  if (normalized.some(id => !Number.isInteger(id) || id <= 0) || normalized.length > 100) throw new ApiError(400, 'Choose between 1 and 100 valid certificates.');
  for (const id of [...normalized].sort((a, b) => a - b)) await tx.$queryRaw`SELECT pg_advisory_xact_lock(1006, CAST(${id} AS INTEGER))::text`;
  const certificates = await tx.assessorCertificate.findMany({ where: { id: { in: normalized } }, include: { enrollment: { include: { course: true, account: true, feedbackSubmission: true } } } });
  if (certificates.length !== normalized.length) throw new ApiError(404, "One or more certificates were not found.");
  if (certificates.some(certificate => certificate.type === "INDUCTION_INTERNAL")) throw new ApiError(400, "Induction certificates are internal records and cannot be issued.");
  if (certificates.some(certificate => certificate.status !== "SIGNED_UPLOADED")) throw new ApiError(400, "Every certificate must have a signed PDF before issue.");
  for (const certificate of certificates) {
    const reviewed = await tx.auditLog.findFirst({ where: { action: 'ASSESSOR_CERTIFICATE_UPLOADED', entityId: String(certificate.id), AND: [
      { newValues: { path: ['signatureVerification'], equals: 'ADMIN_ATTESTED' } },
      { newValues: { path: ['checksum'], equals: certificate.signedChecksum } },
      { newValues: { path: ['revision'], equals: certificate.revision } },
    ] }, select: { id: true } });
    if (!reviewed) throw new ApiError(409, 'Re-upload and attest the DSC review for this signed revision before issuing it.');
  }
  if (certificates.some(certificate => !certificateIsCurrent(certificate))) throw new ApiError(409, "One or more signed certificates are outdated. Reissue them before issuing.");
  if (certificates.some(certificate => !finalResult(certificate.enrollment) || !feedbackReady(certificate.enrollment))) throw new ApiError(409, 'Results and feedback must be resolved before issuing every certificate.');
  await tx.assessorCertificate.updateMany({ where: { id: { in: normalized } }, data: { status: "ISSUED", issuedById: actor.id, issuedAt: new Date() } });
  await tx.assessorCertificateRevision.updateMany({ where: { certificateId: { in: normalized }, status: "ISSUED" }, data: { status: "REVOKED", revokedById: actor.id, revokedAt: new Date(), revocationReason: "Superseded by a newly issued revision" } });
  for (const certificate of certificates) await createAuditLog(tx, { actor, action: 'CERTIFICATE_ISSUED', entityType: 'ASSESSOR_CERTIFICATE', entityId: certificate.id, newValues: { revision: certificate.revision, signedChecksum: certificate.signedChecksum } });
  return normalized.length;
}, { isolationLevel: 'Serializable' });

const verify = async token => {
  const hash = tokenHash(token);
  const current = await prisma.assessorCertificate.findUnique({ where: { verificationTokenHash: hash }, include });
  if (current) return { certificateNumber: current.certificateNumber, revision: current.revision, type: current.type, status: current.status, recipientName: current.printSnapshot?.recipientName || `${current.enrollment.account.firstName} ${current.enrollment.account.lastName}`, courseTitle: current.enrollment.course.title, applicationType: current.enrollment.course.applicationType, issuedAt: current.issuedAt, internal: current.type === "INDUCTION_INTERNAL" };
  const archived = await prisma.assessorCertificateRevision.findUnique({ where: { verificationTokenHash: hash }, include: { certificate: { include: { enrollment: { include: { course: true, account: true } } } } } });
  if (!archived) throw new ApiError(404, "Certificate record not found.");
  return { certificateNumber: archived.certificate.certificateNumber, revision: archived.revision, type: archived.certificate.type, status: archived.status, recipientName: archived.printSnapshot?.recipientName || archived.certificate.enrollment.account.certificateName, courseTitle: archived.certificate.enrollment.course.title, applicationType: archived.certificate.enrollment.course.applicationType, issuedAt: archived.issuedAt, revokedAt: archived.revokedAt, revocationReason: archived.revocationReason, internal: archived.certificate.type === "INDUCTION_INTERNAL" };
};

const participantFile = async (id, accountId) => {
  const certificate = await prisma.assessorCertificate.findFirst({ where: { id: Number(id), type: { not: "INDUCTION_INTERNAL" }, enrollment: { accountId } } });
  if (!certificate) throw new ApiError(404, "Issued certificate not found.");
  if (certificate.status === "ISSUED") return file(certificate.id, true);
  const previous = await prisma.assessorCertificateRevision.findFirst({ where: { certificateId: certificate.id, status: "ISSUED" }, orderBy: { revision: "desc" } });
  if (!previous) throw new ApiError(404, "Issued certificate not found.");
  return file(certificate.id, true, previous.revision);
};

module.exports = { list, generate, file, upload, issue, verify, participantFile, saveCourseDetails, approveCourseDetails, courseDetails, reissue };
