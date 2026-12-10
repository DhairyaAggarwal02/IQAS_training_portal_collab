const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { randomUUID } = require("node:crypto");
const prisma = require("../db/prisma");
const ApiError = require("../utils/apiError");
const { requireString, requireEnum, requirePositiveInteger, optionalUrl } = require("../utils/inputValidation");
const path = require("path");
const { persistTrainingMaterial, removeTrainingMaterial, resolveTrainingMaterial, persistAssessorDocument, removeAssessorDocument, resolveAssessorDocument } = require("../utils/certificateStorage");
const { suggestedEmail } = require("../utils/emailAddress");
const { uniqueRoles, hasPrivilegedRole } = require("../utils/userRoles");
const { validateTimeZone, localDateTimeToUtc } = require("../utils/timezone");
const { createAuditLog } = require("../utils/audit");
const { enrollmentWorkflow, scheduleState } = require('../utils/assessorWorkflow');

const APPLICATION_TYPES = ["TESTING_CALIBRATION", "MEDICAL_TESTING", "PROFICIENCY_TESTING_PROVIDER", "REFERENCE_MATERIAL_PRODUCER", "INSPECTION_BODY"];
const PATHWAYS = ["ASSESSOR_TRAINING", "INDUCTION"];
const SCHEDULE_TYPES = ["EXACT", "TO_BE_ANNOUNCED"];
const REGISTRATION_STATUSES = ["OPEN", "PAUSED", "CLOSED"];
const EXPERTISE_BY_TYPE = {
  TESTING_CALIBRATION: ["Testing — Biological", "Testing — Chemical", "Testing — Electrical", "Testing — Electronics", "Testing — Fluid Flow", "Testing — Forensic", "Testing — Mechanical", "Testing — Non-Destructive Testing (NDT)", "Testing — Photometry", "Testing — Radiological", "Testing — Diagnostic Radiology QA Testing", "Testing — Software & IT System Testing", "Calibration — Electro Technical", "Calibration — Fluid Flow", "Calibration — Mechanical", "Calibration — Optical", "Calibration — Radiological", "Calibration — Thermal", "Calibration — Medical Devices", "Calibration — Chemical"],
  MEDICAL_TESTING: ["Clinical Biochemistry", "Clinical Pathology", "Cytopathology", "Cytogenetics", "Flow Cytometry", "Hematology", "Histopathology", "Microbiology and Infectious Disease Serology", "Molecular Testing", "Medical Imaging"],
  REFERENCE_MATERIAL_PRODUCER: ["Chemical Composition", "Biological and Clinical Properties", "Physical Properties", "Engineering Properties", "Miscellaneous Properties"],
  PROFICIENCY_TESTING_PROVIDER: ["Calibration", "Testing", "Medical"],
  INSPECTION_BODY: ["Food products, beverages and tobacco", "Textiles and textile products", "Chemicals, chemical products and fibers", "Rubber and plastic products", "Basic metals and fabricated metal products", "Machinery and equipment", "Electrical and optical equipment", "Other transport equipment", "Manufacturing not elsewhere classified", "Water supply"],
};
const safeAccount = ({ password, ...account }) => account;
const auditReview = async (tx, adminId, entityType, entityId, oldValues, newValues, reason, action = 'ASSESSOR_REVIEWED') => {
  const actor = await tx.user.findUnique({ where: { id: adminId }, select: { id: true, role: true } });
  return createAuditLog(tx, { actor, action, entityType, entityId, oldValues: JSON.parse(JSON.stringify(oldValues)), newValues: JSON.parse(JSON.stringify(newValues)), reason });
};
const withScheduleState = course => ({ ...course, scheduleState: scheduleState(course) });
const courseAcceptsAssignment = course => course.status === "PUBLISHED" && course.registrationStatus === "OPEN" && ["TO_BE_ANNOUNCED", "UPCOMING"].includes(scheduleState(course));
const applicationTypesFrom = value => {
  const values = Array.isArray(value) ? value : value ? [value] : [];
  const unique = [...new Set(values)];
  if (!unique.length || unique.some(item => !APPLICATION_TYPES.includes(item))) throw new ApiError(400, "Choose at least one valid application type.");
  return unique;
};

const validateRegistration = body => {
  const data = {};
  for (const [key, label, max] of [
    ["firstName", "First name", 80], ["lastName", "Last name", 80], ["phone", "Phone number", 30],
    ["address", "Address", 300], ["city", "City", 100], ["state", "State", 100],
    ["country", "Country", 100], ["postalCode", "Postal code", 20],
  ]) data[key] = requireString(body[key], label, { max });
  data.email = requireString(body.email, "Email", { max: 254 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) throw new ApiError(400, "Enter a valid email address.");
  const emailSuggestion = suggestedEmail(data.email);
  if (emailSuggestion) throw new ApiError(400, `Check your email address. Did you mean ${emailSuggestion}?`);
  data.applicationTypes = applicationTypesFrom(body.applicationTypes || body.applicationType);
  data.pathway = requireEnum(body.pathway, "Programme", PATHWAYS);
  data.dateOfBirth = new Date(body.dateOfBirth);
  if (Number.isNaN(data.dateOfBirth.getTime()) || data.dateOfBirth >= new Date()) throw new ApiError(400, "Enter a valid date of birth.");
  return data;
};

const register = async body => {
  const managed = require('./managedContext').getStore();
  const data = validateRegistration(body);
  if (await prisma.assessorAccount.findUnique({ where: { email: data.email } })) {
    throw new ApiError(409, "An assessor programme account already exists for this email. Please sign in.");
  }
  const existingUser = await prisma.user.findUnique({ where: { email: data.email }, include: { roleGrants: { select: { role: true } } } });
  if (managed && (!existingUser || existingUser.id !== managed.targetId || existingUser.accountType !== 'INDIVIDUAL' || existingUser.managementMode !== 'ADMIN_MANAGED')) throw new ApiError(403, 'Programme access must belong to the managed individual account.');
  if (existingUser && hasPrivilegedRole(uniqueRoles(existingUser))) {
    throw new ApiError(409, "Administrator accounts cannot also hold participant, trainer, or assessor access. Use a separate non-administrator account.");
  }
  if (existingUser && !existingUser.isActive) throw new ApiError(403, 'This account is inactive. Contact support.');
  const password = existingUser?.password || await bcrypt.hash(require('node:crypto').randomBytes(48).toString('base64'), 10);
  const { pathway, ...accountData } = data;
  const account = await prisma.$transaction(async tx => {
    if (existingUser) {
      await require('./sessionSecurity.service').lockIdentity(tx, existingUser.id);
      const current = await tx.user.findUnique({ where: { id: existingUser.id }, include: { roleGrants: true } });
      if (!current?.isActive || current.email !== data.email || hasPrivilegedRole(uniqueRoles(current)) || current.password !== existingUser.password) throw new ApiError(409, 'Your account changed. Verify your email and try again.');
    }
    if (!managed) await require('./emailOtp.service').consumeProof(tx, body.emailProof, data.email, 'REGISTER_ASSESSOR');
    const user = existingUser || await tx.user.create({
      data: {
        firstName: accountData.firstName, lastName: accountData.lastName,
        email: accountData.email, password, phone: accountData.phone,
        role: "USER", accountType: "INDIVIDUAL", addressLine: accountData.address,
        city: accountData.city, state: accountData.state, addressCountry: accountData.country,
        postalCode: accountData.postalCode, emailVerifiedAt: new Date(), isVerified: true,
        roleGrants: { create: { role: "USER" } },
      },
    });
    if (existingUser) await tx.userRoleGrant.upsert({ where: { userId_role: { userId: user.id, role: user.role } }, create: { userId: user.id, role: user.role }, update: {} });
    return tx.assessorAccount.create({
      data: { ...accountData, emailVerifiedAt: managed ? user.emailVerifiedAt : new Date(), userId: user.id, certificateName: `${accountData.firstName} ${accountData.lastName}`.trim(), password, applications: { create: { pathway } } },
      include: { applications: true },
    });
  });
  return safeAccount(account);
};

const createSession = async (account, metadata = {}, emailProof) => {
  const id = randomUUID();
  const token = jwt.sign({ id: account.id, email: account.email, kind: "ASSESSOR", sid: id }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || "7d" });
  const decoded = jwt.decode(token);
  await prisma.$transaction(async tx => {
    await require("./sessionSecurity.service").lockIdentity(tx, account.userId);
    const current = await tx.assessorAccount.findUnique({ where: { id: account.id }, include: { user: true } });
    if (!current?.isActive || !current.user?.isActive || current.user.password !== (account.user?.password || account.password)) throw new ApiError(401, "Your account changed. Please sign in again.");
    if (!(await require('./emailOtp.service').eligible(tx, account.email, 'ASSESSOR'))) throw new ApiError(403, 'Account unavailable.');
    await require('./emailOtp.service').consumeProof(tx, emailProof, account.email, 'ASSESSOR');
    await tx.assessorAccount.update({ where: { id: account.id }, data: { emailVerifiedAt: new Date() } });
    await tx.user.update({ where: { id: account.userId }, data: { emailVerifiedAt: new Date(), isVerified: true } });
    await tx.assessorAuthSession.updateMany({ where: { accountId: account.id, revokedAt: null }, data: { revokedAt: new Date(), revocationReason: "NEW_LOGIN" } });
    await tx.assessorAuthSession.create({ data: { id, accountId: account.id, expiresAt: new Date(decoded.exp * 1000), ipAddress: metadata.ipAddress?.slice(0, 100), userAgent: metadata.userAgent?.slice(0, 500) } });
  });
  return token;
};

const login = async (email, emailProof, metadata) => {
  const normalized = String(email || "").trim().toLowerCase();
  if (!normalized || !emailProof) throw new ApiError(400, 'Email verification is required.');
  let account = await prisma.assessorAccount.findUnique({
    where: { email: normalized },
    include: {
      applications: true,
      user: { select: { id: true, password: true, isActive: true, role: true, roleGrants: { select: { role: true } } } },
    },
  });
  if (!account) throw new ApiError(401, 'Account unavailable.');
  if (!account.isActive) throw new ApiError(403, "This assessor programme account is inactive.");
  if (account.user && !account.user.isActive) throw new ApiError(403, "This IQAS account is inactive.");
  if (account.user && hasPrivilegedRole(uniqueRoles(account.user))) {
    throw new ApiError(403, "Administrator accounts are dedicated and cannot use assessor access. Contact a Super Admin to resolve it.");
  }
  if (!account.userId) {
    const linkedUser = await prisma.user.findUnique({ where: { email: normalized }, include: { roleGrants: { select: { role: true } } } });
    if (linkedUser && hasPrivilegedRole(uniqueRoles(linkedUser))) {
      throw new ApiError(403, "This assessor record conflicts with a dedicated administrator account. Contact a Super Admin to resolve it.");
    }
    const user = linkedUser || await prisma.user.create({
      data: {
        firstName: account.firstName, lastName: account.lastName, email: account.email,
        password: account.password, phone: account.phone, role: "USER", accountType: "INDIVIDUAL",
        addressLine: account.address, city: account.city, state: account.state,
        addressCountry: account.country, postalCode: account.postalCode,
        isVerified: true, emailVerifiedAt: account.emailVerifiedAt,
        roleGrants: { create: { role: "USER" } },
      },
    });
    account = await prisma.assessorAccount.update({ where: { id: account.id }, data: { userId: user.id }, include: { applications: true, user: true } });
  }
  const { user: _user, ...accountWithoutUser } = account;
  return { account: safeAccount(accountWithoutUser), token: await createSession(account, metadata, emailProof) };
};

const dashboard = async accountId => {
  const account = await prisma.assessorAccount.findUnique({
  where: { id: accountId },
  select: { id: true, firstName: true, lastName: true, certificateName: true, email: true, phone: true, address: true, city: true, state: true, country: true, postalCode: true, dateOfBirth: true, applicationTypes: true, isActive: true, isAssessor: true, promotedAt: true, createdAt: true, updatedAt: true,
    applications: { orderBy: { createdAt: "desc" }, include: { enrollments: { include: { feedbackSubmission: { select: { id: true, submittedAt: true } }, certificate: { select: { id: true, certificateNumber: true, type: true, status: true, issuedAt: true, printSnapshot: true, revisions: { where: { status: "ISSUED" }, select: { id: true } } } }, course: { select: { ...publicCourseSelect, meetingLink: true, materials: true, certificateApprovedAt: true } }, retestEnrollments: { select: { id: true, courseId: true } } }, orderBy: { createdAt: "desc" } } } },
    preRegistrations: { include: { course: { select: publicCourseSelect }, paymentSubmissions: { orderBy: { createdAt: "desc" } } }, orderBy: { createdAt: "desc" } },
    profileChange: true,
  },
  });
  if (!account) return null;
  account.applications.forEach(application => application.enrollments.forEach(enrollment => {
    enrollment.workflow = enrollmentWorkflow(enrollment, enrollment.course, account);
    if (enrollment.certificate) {
      enrollment.certificate.reissueRequired = enrollment.certificate.printSnapshot?.recipientName !== account.certificateName
        || !enrollment.course.certificateApprovedAt
        || new Date(enrollment.certificate.printSnapshot?.approvedAt || 0).getTime() !== new Date(enrollment.course.certificateApprovedAt || 0).getTime();
      enrollment.certificate.hasIssuedRevision = enrollment.certificate.revisions.length > 0;
      delete enrollment.certificate.revisions;
    }
  }));
  return account;
};

const updateProfile = async (accountId, body) => {
  const data = {};
  for (const [key, label, max] of [
    ["firstName", "First name", 80], ["lastName", "Last name", 80], ["phone", "Phone number", 30],
    ["address", "Address", 300], ["city", "City", 100], ["state", "State", 100],
    ["country", "Country", 100], ["postalCode", "Postal code", 20],
  ]) data[key] = requireString(body[key], label, { max });
  data.dateOfBirth = new Date(body.dateOfBirth);
  if (Number.isNaN(data.dateOfBirth.getTime()) || data.dateOfBirth >= new Date()) throw new ApiError(400, "Enter a valid date of birth.");
  data.applicationTypes = applicationTypesFrom(body.applicationTypes || body.applicationType);
  data.certificateName = requireString(body.certificateName, "Certificate name", { max: 160 });
  const proposedData = { ...data, dateOfBirth: data.dateOfBirth.toISOString() };
  return prisma.assessorProfileChangeRequest.upsert({
    where: { accountId },
    create: { accountId, proposedData },
    update: { proposedData, status: "PENDING", reviewReason: null, reviewedById: null, reviewedAt: null },
  });
};

const availableCourses = async accountId => {
  const account = await prisma.assessorAccount.findUnique({ where: { id: accountId }, include: { applications: true } });
  if (!account) throw new ApiError(404, "Assessor programme account not found.");
  const visiblePathways = account.applications.map(item => item.pathway);
  if (!visiblePathways.length) return [];
  const courses = await prisma.assessorCourse.findMany({
    where: { pathway: { in: visiblePathways }, applicationType: { in: account.applicationTypes }, status: { in: ["PUBLISHED", "COMPLETED"] } },
    select: publicCourseSelect,
    orderBy: { startTime: "asc" },
  });
  return courses.map(withScheduleState);
};

const publicCourseSelect = {
  id: true, pathway: true, applicationType: true, title: true, description: true,
  scheduleType: true, registrationStatus: true, startTime: true, endTime: true,
  registrationDeadline: true, timezone: true, mode: true, location: true, imageUrl: true, price: true, priceUSD: true,
  capacity: true, status: true,
  trainer: { select: { firstName: true, lastName: true } },
  _count: { select: { enrollments: true } },
};

const publicCourses = async () => (await prisma.assessorCourse.findMany({
  where: { status: { in: ["PUBLISHED", "COMPLETED"] } },
  select: publicCourseSelect,
  orderBy: [{ status: "asc" }, { startTime: "asc" }, { createdAt: "desc" }],
})).map(withScheduleState);

const publicCourse = async id => {
  const course = await prisma.assessorCourse.findFirst({
    where: { id: requirePositiveInteger(id, "Course ID"), status: { in: ["PUBLISHED", "COMPLETED"] } },
    select: publicCourseSelect,
  });
  if (!course) throw new ApiError(404, "Published assessor programme course not found.");
  return withScheduleState(course);
};

const trainerCourses = async trainerId => (await prisma.assessorCourse.findMany({
  where: { trainerId: Number(trainerId) },
  select: {
    id: true, pathway: true, title: true, description: true, scheduleType: true,
    startTime: true, endTime: true, timezone: true, mode: true, location: true,
    meetingLink: true, status: true,
  },
  orderBy: [{ startTime: "asc" }, { createdAt: "desc" }],
})).map(withScheduleState);

const listAdmin = async (courseId, accountId) => {
  const selectedCourseId = require('../utils/queryId')(courseId);
  const accounts = await prisma.assessorAccount.findMany(require('./assessorAdminQuery')(selectedCourseId, require('../utils/queryId')(accountId)));
  for (const account of accounts) for (const application of account.applications) for (const enrollment of application.enrollments) {
    enrollment.workflow = enrollmentWorkflow(enrollment, enrollment.course, account);
    if (enrollment.certificate) enrollment.certificate.reissueRequired = enrollment.certificate.printSnapshot?.recipientName !== account.certificateName || !enrollment.course.certificateApprovedAt || new Date(enrollment.certificate.printSnapshot?.approvedAt || 0).getTime() !== new Date(enrollment.course.certificateApprovedAt || 0).getTime();
  }
  return {
    accounts: accounts.map(safeAccount),
    courses: (await prisma.assessorCourse.findMany({ include: { trainer: { select: { id: true, firstName: true, lastName: true, email: true } }, materials: true, _count: { select: { enrollments: true } } }, orderBy: { startTime: "desc" } })).map(withScheduleState),
  };
};

const review = async (id, body, adminId) => {
  const status = requireEnum(body.status, "Review status", ["APPROVED", "CHANGES_REQUESTED", "REJECTED"]);
  const reason = status === 'APPROVED' ? null : requireString(body.reason, 'Review reason', { max: 1000 });
  return prisma.$transaction(async tx => {
    const existing = await tx.assessorApplication.findUnique({ where: { id: Number(id) } });
    if (!existing || !['PENDING_REVIEW', 'CHANGES_REQUESTED'].includes(existing.status)) throw new ApiError(409, 'This application is not awaiting review.');
    const updated = await tx.assessorApplication.update({ where: { id: existing.id }, data: { status, reviewReason: reason, reviewedById: adminId, reviewedAt: new Date() } });
    await auditReview(tx, adminId, 'ASSESSOR_APPLICATION', existing.id, { status: existing.status }, { status }, reason);
    return updated;
  }, { isolationLevel: 'Serializable' });
};

const reviewProfileChange = async (id, body, adminId) => {
  const status = requireEnum(body.status, "Review status", ["APPROVED", "CHANGES_REQUESTED", "REJECTED"]);
  if (status !== "APPROVED" && !String(body.reason || "").trim()) throw new ApiError(400, "A reason is required.");
  return prisma.$transaction(async tx => {
    const request = await tx.assessorProfileChangeRequest.findUnique({ where: { id: Number(id) } });
    if (!request) throw new ApiError(404, "Profile change request not found.");
    await auditReview(tx, adminId, 'ASSESSOR_PROFILE_CHANGE', request.accountId, { proposedData: request.proposedData, status: request.status }, { status }, body.reason);
    if (status === "APPROVED") {
      const oldProfile = await tx.assessorAccount.findUnique({ where: { id: request.accountId }, select: { firstName: true, lastName: true, certificateName: true, phone: true, address: true, city: true, state: true, country: true, postalCode: true, dateOfBirth: true, applicationTypes: true } });
      await auditReview(tx, adminId, 'ASSESSOR_PROFILE', request.accountId, oldProfile, request.proposedData, 'Verified profile changes');
      await tx.assessorAccount.update({ where: { id: request.accountId }, data: { ...request.proposedData, dateOfBirth: new Date(request.proposedData.dateOfBirth) } });
      const account = await tx.assessorAccount.findUnique({ where: { id: request.accountId }, select: { userId: true } });
      if (account?.userId) await tx.user.update({ where: { id: account.userId }, data: { firstName: request.proposedData.firstName, lastName: request.proposedData.lastName, phone: request.proposedData.phone, addressLine: request.proposedData.address, city: request.proposedData.city, state: request.proposedData.state, addressCountry: request.proposedData.country, postalCode: request.proposedData.postalCode } });
      await tx.assessorProfileChangeRequest.delete({ where: { id: request.id } });
      await tx.assessorApplication.updateMany({ where: { accountId: request.accountId, status: 'CHANGES_REQUESTED' }, data: { status: 'PENDING_REVIEW' } });
      return { approved: true };
    }
    return tx.assessorProfileChangeRequest.update({ where: { id: request.id }, data: { status, reviewReason: requireString(body.reason, "Reason", { max: 1000 }), reviewedById: adminId, reviewedAt: new Date() } });
  }, { isolationLevel: 'Serializable' });
};

const validateCourseTrainer = async trainerId => {
  if (!trainerId) return;
  requirePositiveInteger(trainerId, "Trainer ID");
  const trainer = await prisma.user.findFirst({
    where: {
      id: Number(trainerId),
      isActive: true,
      trainerVerificationStatus: "VERIFIED",
      OR: [{ role: "TRAINER" }, { roleGrants: { some: { role: "TRAINER" } } }],
    },
    select: { id: true },
  });
  if (!trainer) throw new ApiError(400, "Choose an active, verified trainer.");
};

const createCourse = async (body, adminId) => {
  const pathway = requireEnum(body.pathway, "Course type", PATHWAYS);
  const applicationType = requireEnum(body.applicationType, "Application type", APPLICATION_TYPES);
  const scheduleType = requireEnum(body.scheduleType || "EXACT", "Schedule type", SCHEDULE_TYPES);
  const registrationStatus = requireEnum(body.registrationStatus || "OPEN", "Registration status", REGISTRATION_STATUSES);
  const mode = requireEnum(body.mode, "Mode", ["ONLINE", "OFFLINE", "HYBRID"]);
  const status = "PUBLISHED";
  const timezone = validateTimeZone(body.timezone || "Asia/Kolkata");
  const startTime = scheduleType === "EXACT" ? localDateTimeToUtc(body.startTime, timezone, "Course start time") : null;
  const endTime = scheduleType === "EXACT" ? localDateTimeToUtc(body.endTime, timezone, "Course end time") : null;
  const registrationDeadline = scheduleType === "EXACT" && body.registrationDeadline ? localDateTimeToUtc(body.registrationDeadline, timezone, "Registration deadline") : null;
  if (scheduleType === "EXACT" && endTime <= startTime) throw new ApiError(400, "Course end time must be after its start time.");
  if (scheduleType === "EXACT" && registrationDeadline && registrationDeadline >= startTime) throw new ApiError(400, "Registration deadline must be before the course starts.");
  const capacity = Number(body.capacity ?? (pathway === "ASSESSOR_TRAINING" ? 25 : undefined));
  if (!Number.isInteger(capacity) || capacity < 1 || (pathway === "ASSESSOR_TRAINING" && capacity > 25)) throw new ApiError(400, pathway === "ASSESSOR_TRAINING" ? "Assessor training capacity must be between 1 and 25." : "Capacity must be at least 1.");
  const price = Number(body.price ?? 0);
  const priceUSD = Number(body.priceUSD ?? 0);
  if (!Number.isFinite(price) || price < 0 || price > 99999999.99) throw new ApiError(400, "INR price must be zero or a positive amount.");
  if (!Number.isFinite(priceUSD) || priceUSD < 0 || priceUSD > 99999999.99) throw new ApiError(400, "USD price must be zero or a positive amount.");
  const trainerId = body.trainerId ? Number(body.trainerId) : null;
  await validateCourseTrainer(trainerId);
  const trainerAmount = trainerId && body.trainerAmount !== "" && body.trainerAmount != null ? Number(body.trainerAmount) : null;
  if (trainerAmount != null && (!Number.isFinite(trainerAmount) || trainerAmount < 0 || trainerAmount > 99999999.99)) throw new ApiError(400, "Trainer compensation must be zero or a positive amount.");
  return prisma.$transaction(async tx => {
    const created = await tx.assessorCourse.create({ data: { pathway, applicationType, scheduleType, registrationStatus, mode, status, startTime, endTime, registrationDeadline, capacity, price, priceUSD, title: requireString(body.title, "Title", { max: 200 }), description: requireString(body.description, "Description", { max: 5000 }), timezone, meetingLink: optionalUrl(body.meetingLink, "Meeting link"), location: body.location ? requireString(body.location, "Location", { max: 300 }) : null, imageUrl: body.imageUrl || null, trainerId, trainerAmount, createdById: adminId } });
    if (trainerId && trainerAmount > 0) await tx.trainerPayout.create({ data: { assessorCourseId: created.id, trainerId, amount: trainerAmount } });
    return created;
  });
};

const updateCourse = async (id, body) => {
  const existing = await prisma.assessorCourse.findUnique({ where: { id: Number(id) } });
  if (!existing) throw new ApiError(404, "Course not found.");
  const merged = { ...existing, ...body };
  const scheduleType = requireEnum(merged.scheduleType, "Schedule type", SCHEDULE_TYPES);
  const timezone = validateTimeZone(merged.timezone || "Asia/Kolkata");
  const startTime = scheduleType === "EXACT" ? localDateTimeToUtc(merged.startTime, timezone, "Course start time") : null;
  const endTime = scheduleType === "EXACT" ? localDateTimeToUtc(merged.endTime, timezone, "Course end time") : null;
  const registrationDeadline = scheduleType === "EXACT" && merged.registrationDeadline ? localDateTimeToUtc(merged.registrationDeadline, timezone, "Registration deadline") : null;
  if (scheduleType === "EXACT" && endTime <= startTime) throw new ApiError(400, "Course end time must be after its start time.");
  if (scheduleType === "EXACT" && registrationDeadline && registrationDeadline >= startTime) throw new ApiError(400, "Registration deadline must be before the course starts.");
  const price = Number(merged.price ?? 0);
  const priceUSD = Number(merged.priceUSD ?? 0);
  if (!Number.isFinite(price) || price < 0 || price > 99999999.99) throw new ApiError(400, "INR price must be zero or a positive amount.");
  if (!Number.isFinite(priceUSD) || priceUSD < 0 || priceUSD > 99999999.99) throw new ApiError(400, "USD price must be zero or a positive amount.");
  const capacity = Number(merged.capacity);
  if (!Number.isInteger(capacity) || capacity < 1 || (merged.pathway === "ASSESSOR_TRAINING" && capacity > 25)) throw new ApiError(400, merged.pathway === "ASSESSOR_TRAINING" ? "Assessor training capacity must be between 1 and 25." : "Capacity must be at least 1.");
  const registeredCount = await prisma.assessorEnrollment.count({ where: { courseId: existing.id } });
  if (capacity < registeredCount) throw new ApiError(400, `Capacity cannot be below the ${registeredCount} participants already registered.`);
  const title = requireString(merged.title, "Title", { max: 200 });
  const pathway = requireEnum(merged.pathway, "Course type", PATHWAYS);
  const applicationType = requireEnum(merged.applicationType, "Application type", APPLICATION_TYPES);
  const mode = requireEnum(merged.mode, "Mode", ["ONLINE", "OFFLINE", "HYBRID"]);
  const location = merged.location || null;
  const certificateInputsChanged = existing.title !== title || existing.pathway !== pathway || existing.applicationType !== applicationType || existing.scheduleType !== scheduleType || existing.mode !== mode || existing.location !== location || existing.timezone !== timezone || Number(existing.startTime) !== Number(startTime) || Number(existing.endTime) !== Number(endTime);
  const status = body.status === "CANCELLED" ? "CANCELLED" : "PUBLISHED";
  const trainerId = merged.trainerId ? Number(merged.trainerId) : null;
  await validateCourseTrainer(trainerId);
  const trainerAmount = trainerId && merged.trainerAmount !== "" && merged.trainerAmount != null ? Number(merged.trainerAmount) : null;
  if (trainerAmount != null && (!Number.isFinite(trainerAmount) || trainerAmount < 0 || trainerAmount > 99999999.99)) throw new ApiError(400, "Trainer compensation must be zero or a positive amount.");
  return prisma.$transaction(async tx => {
    const payout = await tx.trainerPayout.findUnique({ where: { assessorCourseId: existing.id } });
    if (payout?.status === "PAID" && (payout.trainerId !== trainerId || Number(payout.amount) !== Number(trainerAmount))) throw new ApiError(400, "A paid trainer record cannot be reassigned or changed.");
    const updated = await tx.assessorCourse.update({ where: { id: existing.id }, data: { title, description: requireString(merged.description, "Description", { max: 5000 }), pathway, applicationType, scheduleType, registrationStatus: requireEnum(merged.registrationStatus, "Registration status", REGISTRATION_STATUSES), mode, status, startTime, endTime, registrationDeadline, timezone, capacity, price, priceUSD, meetingLink: optionalUrl(merged.meetingLink, "Meeting link"), location, imageUrl: merged.imageUrl || null, trainerId, trainerAmount, ...(certificateInputsChanged ? { certificateApprovedAt: null, certificateApprovedById: null } : {}) } });
    if (trainerId && trainerAmount > 0) await tx.trainerPayout.upsert({ where: { assessorCourseId: existing.id }, create: { assessorCourseId: existing.id, trainerId, amount: trainerAmount }, update: { trainerId, amount: trainerAmount } });
    else if (payout && payout.status !== "PAID") await tx.trainerPayout.delete({ where: { id: payout.id } });
    return updated;
  });
};

const assign = async (applicationId, courseId) => {
  const application = await prisma.assessorApplication.findUnique({ where: { id: Number(applicationId) } });
  const course = await prisma.assessorCourse.findUnique({ where: { id: Number(courseId) }, include: { _count: { select: { enrollments: true } } } });
  if (!application || !course) throw new ApiError(404, "Application or course not found.");
  if (application.status !== "APPROVED") throw new ApiError(400, "Approve the application before assigning a course.");
  if (!courseAcceptsAssignment(course)) throw new ApiError(400, "Choose a published course with open registration that has not started.");
  if (application.pathway !== course.pathway) throw new ApiError(400, "The selected course does not match this candidate's programme.");
  const account = await prisma.assessorAccount.findUnique({ where: { id: application.accountId } });
  if (!account.applicationTypes.includes(course.applicationType)) throw new ApiError(400, "The selected course does not match this participant's application types.");
  if (course._count.enrollments >= course.capacity) throw new ApiError(409, "This course is full.");
  return prisma.$transaction(async tx => {
    const enrollment = await tx.assessorEnrollment.create({ data: { applicationId: application.id, accountId: application.accountId, courseId: course.id } });
    await tx.assessorApplication.update({ where: { id: application.id }, data: { status: "COURSE_ASSIGNED" } });
    return enrollment;
  });
};

const complimentaryRegister = async (actor, body) => prisma.$transaction(async tx => {
  const accountId = Number(body.accountId);
  const courseId = Number(body.courseId);
  const eligibilityOverride = Boolean(body.eligibilityOverride);
  if (eligibilityOverride && actor.role !== "SUPER_ADMIN") throw new ApiError(403, "Only a Super Admin can override course eligibility.");
  const reason = requireString(body.reason, eligibilityOverride ? "Eligibility override reason" : "Complimentary registration reason", { max: 1000 });
  const [account, course] = await Promise.all([
    tx.assessorAccount.findUnique({ where: { id: accountId }, include: { applications: true } }),
    tx.assessorCourse.findUnique({ where: { id: courseId }, include: { _count: { select: { enrollments: true } } } }),
  ]);
  if (!account || !course) throw new ApiError(404, "Participant or course not found.");
  if (!courseAcceptsAssignment(course)) throw new ApiError(400, "Choose a published course with open registration that has not started.");
  if (course._count.enrollments >= course.capacity) throw new ApiError(409, "This course is full.");
  if (!account.applicationTypes.includes(course.applicationType)) throw new ApiError(400, "The course does not match the participant's verified application types.");
  const application = account.applications.find(item => item.pathway === course.pathway);
  if (!application || !["APPROVED", "COURSE_ASSIGNED", "FAILED", "PASSED", "PROMOTED_TO_ASSESSOR"].includes(application.status)) throw new ApiError(400, "Approve the participant's programme application first.");
  const preRegistration = await tx.assessorCoursePreRegistration.findUnique({ where: { courseId_accountId: { courseId, accountId } } });
  if (!eligibilityOverride && !preRegistration) throw new ApiError(400, "Approve this participant's course pre-registration before granting complimentary registration.");
  if (!eligibilityOverride && !["PAYMENT_PENDING", "PAYMENT_UNDER_REVIEW", "APPROVED", "REGISTERED"].includes(preRegistration.status)) throw new ApiError(400, "The course pre-registration has not been approved.");
  const enrollment = await tx.assessorEnrollment.create({ data: {
    courseId, accountId, applicationId: application.id, preRegistrationId: preRegistration?.id || null,
    source: eligibilityOverride ? "ELIGIBILITY_OVERRIDE" : "COMPLIMENTARY", paymentWaived: true,
    waiverReason: reason, assignedById: actor.id, assignedAt: new Date(),
  } });
  if (preRegistration) await tx.assessorCoursePreRegistration.update({ where: { id: preRegistration.id }, data: { status: "REGISTERED", paymentRemarks: `Payment waived: ${reason}`, paymentReviewedById: actor.id, paymentReviewedAt: new Date() } });
  await tx.assessorApplication.update({ where: { id: application.id }, data: { status: "COURSE_ASSIGNED" } });
  return enrollment;
}, { isolationLevel: "Serializable" });

const assignRetest = async (actor, body) => prisma.$transaction(async tx => {
  const failedEnrollmentId = Number(body.failedEnrollmentId);
  const courseId = Number(body.courseId);
  const reason = requireString(body.reason, "Retest reason", { max: 1000 });
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(1004, CAST(${failedEnrollmentId} AS INTEGER))::text`;
  if (await tx.assessorEnrollment.findFirst({ where: { previousEnrollmentId: failedEnrollmentId } })) throw new ApiError(409, 'A retest has already been assigned for this attempt.');
  const failed = await tx.assessorEnrollment.findUnique({ where: { id: failedEnrollmentId }, include: { course: true, account: true, application: true } });
  const course = await tx.assessorCourse.findUnique({ where: { id: courseId }, include: { _count: { select: { enrollments: true } } } });
  if (!failed || !course) throw new ApiError(404, "Failed attempt or replacement course not found.");
  if (failed.status !== "FAILED") throw new ApiError(400, "Only a failed attempt can be assigned a free retest.");
  if (failed.courseId === course.id) throw new ApiError(400, "Choose a different course for the retest.");
  if (failed.course.pathway !== course.pathway || failed.course.applicationType !== course.applicationType) throw new ApiError(400, "The retest course must use the same programme and application type.");
  if (!courseAcceptsAssignment(course)) throw new ApiError(400, "Choose a published course with open registration that has not started.");
  if (course._count.enrollments >= course.capacity) throw new ApiError(409, "This course is full.");
  const enrollment = await tx.assessorEnrollment.create({ data: {
    courseId: course.id, accountId: failed.accountId, applicationId: failed.applicationId,
    preRegistrationId: failed.preRegistrationId, source: "RETEST", paymentWaived: true,
    waiverReason: reason, assignedById: actor.id, assignedAt: new Date(),
    attemptNumber: failed.attemptNumber + 1, previousEnrollmentId: failed.id,
  } });
  await tx.assessorApplication.update({ where: { id: failed.applicationId }, data: { status: "COURSE_ASSIGNED" } });
  await createAuditLog(tx, { actor, action: 'ASSESSOR_RETEST_ASSIGNED', entityType: 'ASSESSOR_ENROLLMENT', entityId: enrollment.id, newValues: { previousEnrollmentId: failed.id, courseId: course.id }, reason });
  return enrollment;
}, { isolationLevel: "Serializable" });

const selfEnroll = async (accountId, courseId) => {
  void accountId;
  void courseId;
  throw new ApiError(400, "Complete course pre-registration before registration.");
};

const validateCourseAccess = async (accountId, courseId) => {
  const course = await prisma.assessorCourse.findUnique({ where: { id: Number(courseId) }, include: { _count: { select: { enrollments: true } } } });
  const account = await prisma.assessorAccount.findUnique({ where: { id: accountId }, include: { applications: true } });
  if (!course || !account) throw new ApiError(404, "Course not found.");
  const application = account.applications.find(item => item.pathway === course.pathway);
  if (!application || !["APPROVED", "COURSE_ASSIGNED", "PASSED", "PROMOTED_TO_ASSESSOR"].includes(application.status)) throw new ApiError(403, "Your programme application must be approved first.");
  if (!account.applicationTypes.includes(course.applicationType)) throw new ApiError(403, "Add this application type to your profile before pre-registering.");
  if (course.status !== "PUBLISHED" || course.registrationStatus !== "OPEN") throw new ApiError(400, "Registration is not open for this course.");
  if (course.scheduleType === "EXACT" && ((course.registrationDeadline && course.registrationDeadline <= new Date()) || course.startTime <= new Date())) throw new ApiError(400, "Registration is not open for this course.");
  if (course._count.enrollments >= course.capacity) throw new ApiError(409, "This course is full.");
  return { course, account, application };
};

const submitPreRegistration = async (accountId, courseId, body, files) => {
  const { course } = await validateCourseAccess(accountId, courseId);
  const existing = await prisma.assessorCoursePreRegistration.findUnique({ where: { courseId_accountId: { courseId: course.id, accountId } } });
  if (existing && !["CHANGES_REQUESTED", "REJECTED"].includes(existing.status)) throw new ApiError(409, "A pre-registration already exists for this course.");
  const expertiseAreas = (() => { try { return JSON.parse(body.expertiseAreas || "[]"); } catch { return []; } })();
  const permittedExpertise = EXPERTISE_BY_TYPE[course.applicationType];
  if (!Array.isArray(expertiseAreas) || !expertiseAreas.length || expertiseAreas.some(value => !permittedExpertise.includes(value))) throw new ApiError(400, "Choose at least one valid field of expertise for this course.");
  const years = Number(body.relevantExperienceYears);
  if (!Number.isFinite(years) || years < 0 || years > 99) throw new ApiError(400, "Relevant experience must be between 0 and 99 years.");
  const qualification = files?.qualification?.[0];
  const cv = files?.cv?.[0];
  const qadx = files?.qadx?.[0];
  if (!existing && (!qualification || !cv)) throw new ApiError(400, "Highest qualification certificate and CV are required.");
  const stored = [];
  try {
    for (const [kind, file] of [["qualification", qualification], ["cv", cv], ["qadx", qadx]]) if (file) stored.push({ kind, file, key: await persistAssessorDocument(file) });
    const find = kind => stored.find(item => item.kind === kind);
    const data = {
      currentOrganizationName: requireString(body.currentOrganizationName, "Current organisation name", { max: 200 }),
      designation: requireString(body.designation, "Designation", { max: 150 }), expertiseAreas: [...new Set(expertiseAreas)], relevantExperienceYears: years,
      permanentAddress: requireString(body.permanentAddress, "Permanent address", { max: 500 }), state: requireString(body.state, "State", { max: 100 }), postalCode: requireString(body.postalCode, "PIN/postal code", { max: 20 }),
      status: "SUBMITTED", reviewReason: null, reviewedById: null, reviewedAt: null,
      ...(find("qualification") ? { qualificationStorageKey: find("qualification").key, qualificationOriginalName: find("qualification").file.originalname.slice(0, 255) } : {}),
      ...(find("cv") ? { cvStorageKey: find("cv").key, cvOriginalName: find("cv").file.originalname.slice(0, 255) } : {}),
      ...(find("qadx") ? { qadxStorageKey: find("qadx").key, qadxOriginalName: find("qadx").file.originalname.slice(0, 255) } : {}),
    };
    const saved = existing
      ? await prisma.assessorCoursePreRegistration.update({ where: { id: existing.id }, data })
      : await prisma.assessorCoursePreRegistration.create({ data: { ...data, courseId: course.id, accountId } });
    for (const [kind, oldKey] of [["qualification", existing?.qualificationStorageKey], ["cv", existing?.cvStorageKey], ["qadx", existing?.qadxStorageKey]]) {
      if (find(kind) && oldKey) await removeAssessorDocument(oldKey).catch(error => console.error("Old assessor document cleanup failed:", error.message));
    }
    return saved;
  } catch (error) { await Promise.all(stored.map(item => removeAssessorDocument(item.key))); throw error; }
};

const registerApproved = async (tx, preRegistration) => {
  const occupied = await tx.assessorEnrollment.count({ where: { courseId: preRegistration.courseId } });
  if (occupied >= preRegistration.course.capacity) throw new ApiError(409, "This course became full before registration could be completed.");
  const enrollment = await tx.assessorEnrollment.create({ data: { courseId: preRegistration.courseId, accountId: preRegistration.accountId, applicationId: preRegistration.applicationId || preRegistration.application.id, preRegistrationId: preRegistration.id } });
  await tx.assessorApplication.update({ where: { id: enrollment.applicationId }, data: { status: "COURSE_ASSIGNED" } });
  await tx.assessorCoursePreRegistration.update({ where: { id: preRegistration.id }, data: { status: "REGISTERED" } });
  return enrollment;
};

const reviewPreRegistration = async (id, body, adminId) => {
  const status = requireEnum(body.status, "Review status", ["APPROVED", "CHANGES_REQUESTED", "REJECTED"]);
  if (status !== "APPROVED" && !String(body.reason || "").trim()) throw new ApiError(400, "A reason is required.");
  return prisma.$transaction(async tx => {
    const item = await tx.assessorCoursePreRegistration.findUnique({ where: { id: Number(id) }, include: { course: true, account: { include: { applications: true } } } });
    if (!item) throw new ApiError(404, "Pre-registration not found.");
    if (!["SUBMITTED", "CHANGES_REQUESTED"].includes(item.status)) throw new ApiError(400, "This pre-registration is not awaiting review.");
    const application = item.account.applications.find(app => app.pathway === item.course.pathway);
    const courseIsFree = Number(item.course.price) === 0 && Number(item.course.priceUSD) === 0;
    const nextStatus = status === "APPROVED" ? (courseIsFree ? "APPROVED" : "PAYMENT_PENDING") : status;
    const updated = await tx.assessorCoursePreRegistration.update({ where: { id: item.id }, data: { status: nextStatus, reviewReason: body.reason ? requireString(body.reason, "Reason", { max: 1000 }) : null, reviewedById: adminId, reviewedAt: new Date() } });
    await auditReview(tx, adminId, 'ASSESSOR_PRE_REGISTRATION', item.id, { status: item.status }, { status: nextStatus }, body.reason);
    if (status === "APPROVED" && courseIsFree) return registerApproved(tx, { ...item, application, applicationId: application.id });
    return updated;
  }, { isolationLevel: "Serializable" });
};

const assessorPayments = require('./assessorPayment.service');
const submitAssessorPayment = assessorPayments.submit;
const reviewAssessorPayment = (id, body, adminId) => assessorPayments.review(id, body, adminId, registerApproved);

const getPreRegistrationDocument = async (actor, id, kind, isAdmin = false, submissionId = null) => {
  const where = isAdmin ? { id: Number(id) } : { id: Number(id), accountId: actor.id };
  const item = await prisma.assessorCoursePreRegistration.findFirst({ where });
  if (!item) throw new ApiError(404, "Pre-registration not found.");
  if (kind === 'payment' && submissionId) {
    const submission = await prisma.assessorPaymentSubmission.findFirst({ where: { id: Number(submissionId), preRegistrationId: item.id } });
    if (!submission?.proofStorageKey) throw new ApiError(404, 'Payment evidence is unavailable for this submission.');
    return { filePath: resolveAssessorDocument(submission.proofStorageKey), filename: submission.proofOriginalName };
  }
  const fields = { qualification: [item.qualificationStorageKey, item.qualificationOriginalName], qadx: [item.qadxStorageKey, item.qadxOriginalName], cv: [item.cvStorageKey, item.cvOriginalName], payment: [item.paymentProofStorageKey, item.paymentProofOriginalName] };
  const selected = fields[kind];
  if (!selected?.[0]) throw new ApiError(404, "Document not found.");
  return { filePath: resolveAssessorDocument(selected[0]), filename: selected[1] };
};

const addMaterials = async (courseId, files) => {
  if (!files?.length) return [];
  const stored = [];
  try {
    for (const file of files) stored.push({ file, storageKey: await persistTrainingMaterial(file) });
    return await prisma.$transaction(stored.map(item => prisma.assessorCourseMaterial.create({ data: { courseId: Number(courseId), storageKey: item.storageKey, originalName: path.basename(item.file.originalname).slice(0, 255), mimeType: item.file.mimetype || "application/octet-stream", sizeBytes: item.file.size || item.file.buffer.length } })));
  } catch (error) {
    await Promise.all(stored.map(item => removeTrainingMaterial(item.storageKey)));
    throw error;
  }
};

const getMaterial = async (accountId, courseId, materialId) => {
  const enrollment = await prisma.assessorEnrollment.findFirst({ where: { accountId, courseId: Number(courseId) } });
  if (!enrollment) throw new ApiError(403, "Register in this course before downloading its materials.");
  const material = await prisma.assessorCourseMaterial.findFirst({ where: { id: Number(materialId), courseId: Number(courseId) } });
  if (!material) throw new ApiError(404, "Course material not found.");
  const filePath = resolveTrainingMaterial(material.storageKey);
  if (!filePath) throw new ApiError(404, "The course material file is unavailable.");
  return { filePath, filename: material.originalName, mimeType: material.mimeType };
};

const recordResult = async (id, body, adminId) => {
  const result = requireEnum(body.result, "Result", ["PASSED", "FAILED"]);
  const enrollment = await prisma.assessorEnrollment.findUnique({ where: { id: Number(id) }, include: { application: true, course: true } });
  if (!enrollment) throw new ApiError(404, "Enrollment not found.");
  if (scheduleState(enrollment.course) !== "COMPLETED") throw new ApiError(400, "Results can only be recorded after the course has ended.");
  if (!body.attendanceConfirmed) throw new ApiError(400, "Confirm attendance before recording the result.");
  if (["PROMOTED", "FAILED"].includes(enrollment.status)) throw new ApiError(409, "This result has already been finalized.");
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(1005, CAST(${enrollment.id} AS INTEGER))::text`;
    const current = await tx.assessorEnrollment.findUnique({ where: { id: enrollment.id } });
    if (['PROMOTED', 'FAILED'].includes(current.status)) throw new ApiError(409, 'This result has already been finalized.');
    await tx.assessorEnrollment.update({ where: { id: enrollment.id }, data: { status: result === "PASSED" ? "PROMOTED" : "FAILED", attendanceConfirmed: Boolean(body.attendanceConfirmed), resultNotes: body.notes ? requireString(body.notes, "Result notes", { max: 1000 }) : null, confirmedById: adminId, confirmedAt: new Date() } });
    await auditReview(tx, adminId, 'ASSESSOR_ENROLLMENT', enrollment.id, { status: current.status }, { result, attendanceConfirmed: true }, body.notes, 'ASSESSOR_RESULT_RECORDED');
    await tx.assessorApplication.update({ where: { id: enrollment.applicationId }, data: { status: result === "PASSED" ? "PROMOTED_TO_ASSESSOR" : "FAILED" } });
    if (result === "PASSED") await tx.assessorAccount.update({ where: { id: enrollment.accountId }, data: { isAssessor: true, promotedAt: new Date() } });
    return { result, promoted: result === "PASSED", completed: result === "PASSED" && enrollment.course.pathway === "INDUCTION" };
  });
};

const setFeedbackRequirement = async (actor, enrollmentId, required, metadata, reason) => {
  const id = requirePositiveInteger(enrollmentId, "Enrollment ID");
  const feedbackRequired = required !== false;
  const normalizedReason = feedbackRequired
    ? null
    : requireString(reason, "Feedback waiver reason", { min: 3, max: 1000 });
  return prisma.$transaction(async tx => {
    const enrollment = await tx.assessorEnrollment.findUnique({
      where: { id },
      include: { account: true, feedbackSubmission: true },
    });
    if (!enrollment) throw new ApiError(404, "Enrollment not found.");
    if (!feedbackRequired && enrollment.feedbackSubmission) {
      throw new ApiError(409, "Feedback has already been submitted for this course.");
    }
    const updated = await tx.assessorEnrollment.update({
      where: { id },
      data: feedbackRequired ? {
        feedbackRequired: true,
        feedbackWaiverReason: null,
        feedbackWaivedById: null,
        feedbackWaivedAt: null,
      } : {
        feedbackRequired: false,
        feedbackWaiverReason: normalizedReason,
        feedbackWaivedById: Number(actor.id),
        feedbackWaivedAt: new Date(),
      },
    });
    await createAuditLog(tx, {
      action: feedbackRequired ? "FEEDBACK_REQUIREMENT_RESTORED" : "FEEDBACK_REQUIREMENT_WAIVED",
      entityType: "ASSESSOR_ENROLLMENT",
      entityId: id,
      actor,
      oldValues: { feedbackRequired: enrollment.feedbackRequired },
      newValues: { feedbackRequired },
      reason: normalizedReason || reason,
      metadata,
    });
    return updated;
  });
};

module.exports = { EXPERTISE_BY_TYPE, register, login, dashboard, updateProfile, availableCourses, publicCourses, publicCourse, trainerCourses, listAdmin, review, reviewProfileChange, createCourse, updateCourse, assign, complimentaryRegister, assignRetest, selfEnroll, submitPreRegistration, reviewPreRegistration, submitAssessorPayment, reviewAssessorPayment, getPreRegistrationDocument, addMaterials, getMaterial, recordResult, setFeedbackRequirement };
