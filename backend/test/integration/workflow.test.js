const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const bcrypt = require("bcryptjs");
require("dotenv").config();

const developmentUrl = new URL(process.env.DATABASE_URL);
const developmentDatabase = developmentUrl.pathname.slice(1);
if (!developmentDatabase || developmentDatabase.endsWith("_test")) {
  throw new Error("Integration tests must derive from a non-test DATABASE_URL.");
}

const testDatabase = `${developmentDatabase}_test`;
if (!/^[a-zA-Z0-9_]+$/.test(testDatabase)) {
  throw new Error("Derived test database name is unsafe.");
}

developmentUrl.pathname = `/${testDatabase}`;
const testDatabaseUrl = developmentUrl.toString();

const createResult = spawnSync("createdb", [
  "-h", developmentUrl.hostname,
  "-p", developmentUrl.port || "5432",
  "-U", decodeURIComponent(developmentUrl.username),
  testDatabase,
], {
  encoding: "utf8",
  env: {
    ...process.env,
    PGPASSWORD: decodeURIComponent(developmentUrl.password),
  },
});

if (
  createResult.status !== 0 &&
  !`${createResult.stderr}${createResult.stdout}`.includes("already exists")
) {
  throw new Error(`Unable to create isolated test database: ${createResult.stderr}`);
}

const migrateResult = spawnSync(
  process.platform === "win32" ? "npx.cmd" : "npx",
  ["prisma", "migrate", "deploy"],
  {
    cwd: require("node:path").resolve(__dirname, "../.."),
    env: {
      ...process.env,
      DATABASE_URL: testDatabaseUrl,
    },
    encoding: "utf8",
  }
);
if (migrateResult.status !== 0) {
  throw new Error(`Unable to migrate isolated test database: ${migrateResult.stderr}`);
}

process.env.DATABASE_URL = testDatabaseUrl;
process.env.JWT_SECRET = "integration-test-secret-that-is-longer-than-32-characters";
process.env.JWT_EXPIRES_IN = "1h";
process.env.NODE_ENV = "test";
process.env.CORS_ORIGINS = "http://localhost:3000";
process.env.TURNSTILE_TEST_BYPASS = "true";
process.env.TOTP_ENCRYPTION_KEY = "integration-test-totp-key-that-is-longer-than-32-characters";

const prisma = require("../../src/db/prisma");
const app = require("../../src/app");
const authService = require("../../src/services/auth.service");
const authSecurity = require("../../src/services/authSecurity.service");
const emailOtp = require('../../src/services/emailOtp.service');
const otpProof = async (email, purpose) => {
  const id = require('node:crypto').randomUUID();
  await prisma.emailLoginChallenge.create({ data: { id, email, purpose, codeHash: emailOtp.digest(id, '123456'), expiresAt: new Date(Date.now() + 300000) } });
  return emailOtp.verify(id, '123456', purpose);
};
const seedOtp = async (email, purpose = 'USER', code = '246810', expiresAt = new Date(Date.now() + 300000)) => {
  const id = require('node:crypto').randomUUID();
  return prisma.emailLoginChallenge.create({ data: { id, email, purpose, codeHash: emailOtp.digest(id, code), expiresAt } });
};
const assessorProgrammeService = require("../../src/services/assessorProgramme.service");
const trainerPayoutService = require("../../src/services/trainerPayout.service");
const backgroundJobs = require("../../src/services/backgroundJob.service");
const healthService = require("../../src/services/health.service");
authSecurity.verifyPaymentSettingsStepUp = async () => {};
const {
  removePaymentScreenshot,
  removeTrainerPayoutProof,
  removePaymentQr,
} = require("../../src/utils/uploadStorage");
const { removeCertificate, removeTrainingMaterial } = require("../../src/utils/certificateStorage");

let server;
let baseUrl;
const testUploads = [];
const testPayoutProofs = [];

const request = async (path, {
  method = "GET",
  body,
  cookie,
  form,
  managedGrant,
} = {}) => {
  const headers = {};
  if (managedGrant) headers['x-managed-access'] = managedGrant;
  if (cookie) headers.Cookie = cookie;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: form || (body === undefined ? undefined : JSON.stringify(body)),
  });
  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json")
    ? await response.json()
    : await response.text();
  return {
    status: response.status,
    data,
    cookie: response.headers.get("set-cookie")?.split(";")[0],
  };
};

const login = async (email, password = "StrongPass123!", portal = "USER") => {
  const account = await prisma.user.findUnique({ where: { email } });
  if (portal === "ADMIN") {
    const token = await authService.createLoginSession(account, { ipAddress: "127.0.0.1", userAgent: "integration-test" });
    return `iqas_token=${encodeURIComponent(token)}`;
  }
  if (portal === 'USER') {
    const token = await authService.createLoginSession(account, {}, 'USER', null, await otpProof(email, 'USER'));
    return `iqas_token=${encodeURIComponent(token)}`;
  }
  if (!account.emailVerifiedAt || !account.isVerified) {
    await prisma.user.update({ where: { id: account.id }, data: { emailVerifiedAt: new Date(), isVerified: true } });
  }
  const response = await request("/api/v1/auth/login", {
    method: "POST",
    body: { email, password, portal },
  });
  assert.equal(response.status, 200, JSON.stringify(response.data));
  assert.ok(response.cookie);
  return response.cookie;
};

const futureSchedule = (daysAhead) => {
  const date = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(
    parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value])
  );
  const day = `${values.year}-${values.month}-${values.day}`;
  const deadlineDate = new Date(date.getTime() - 24 * 60 * 60 * 1000);
  const deadlineParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(deadlineDate);
  const deadlineValues = Object.fromEntries(
    deadlineParts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value])
  );
  return {
    day,
    deadline: `${deadlineValues.year}-${deadlineValues.month}-${deadlineValues.day}`,
  };
};

const trainingPayload = (title, daysAhead, overrides = {}) => {
  const schedule = futureSchedule(daysAhead);
  return {
    title,
    description: `${title} integration test`,
    trainingDate: schedule.day,
    registrationDeadline: `${schedule.deadline}T23:59`,
    startTime: `${schedule.day}T10:00`,
    endTime: `${schedule.day}T12:00`,
    timezone: "Asia/Kolkata",
    mode: "ONLINE",
    price: 1000,
    priceUSD: 25,
    capacity: 10,
    meetingLink: "https://meet.example.com/private-room",
    certificatePrefix: "TEST",
    imageUrl: "",
    trainerId: null,
    trainerFee: 2500,
    ...overrides,
  };
};

test.before(async () => {
  await prisma.managedAccessSession.deleteMany();
  await prisma.emailLoginChallenge.deleteMany();
  await prisma.participantSupportSession.deleteMany();
  await prisma.backgroundJob.deleteMany();
  await prisma.serviceHeartbeat.deleteMany();
  await prisma.rateLimitBucket.deleteMany();
  await prisma.paymentSettings.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.certificate.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.application.deleteMany();
  await prisma.training.deleteMany();
  await prisma.assessorPaymentSubmission.deleteMany();
  await prisma.assessorCourse.deleteMany();
  await prisma.assessorAccount.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.user.deleteMany();

  const password = await bcrypt.hash("StrongPass123!", 4);
  await prisma.user.createMany({
    data: [
      { firstName: "Super", lastName: "Admin", email: "super@test.local", password, role: "SUPER_ADMIN", isVerified: true, emailVerifiedAt: new Date() },
      { firstName: "Operations", lastName: "Admin", email: "admin@test.local", password, role: "ADMIN", isVerified: true, emailVerifiedAt: new Date() },
      {
        firstName: "Spare", lastName: "Trainer", email: "spare-trainer@test.local",
        password, role: "TRAINER", isVerified: true, emailVerifiedAt: new Date(), trainerVerificationStatus: "VERIFIED",
      },
    ],
  });

  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const address = server.address();
  baseUrl = `http://127.0.0.1:${address.port}`;
});

test.after(async () => {
  await prisma.backgroundJob.deleteMany();
  await prisma.serviceHeartbeat.deleteMany();
  await prisma.rateLimitBucket.deleteMany();
  const paymentSettings = await prisma.paymentSettings.findUnique({ where: { id: 1 } });
  if (paymentSettings?.qrStorageKey) await removePaymentQr(paymentSettings.qrStorageKey);
  await prisma.paymentSettings.deleteMany();
  for (const filename of testUploads) await removePaymentScreenshot(filename);
  for (const filename of testPayoutProofs) await removeTrainerPayoutProof(filename);
  const generatedCertificates = await prisma.certificate.findMany({
    where: { storageKey: { not: null } },
    select: { storageKey: true },
  });
  for (const certificate of generatedCertificates) await removeCertificate(certificate.storageKey);
  const uploadedMaterials = await prisma.trainingMaterial.findMany({ select: { storageKey: true } });
  for (const material of uploadedMaterials) await removeTrainingMaterial(material.storageKey);
  await prisma.assessorPaymentSubmission.deleteMany();
  if (server) await new Promise((resolve) => server.close(resolve));
  await prisma.auditLog.deleteMany();
  await prisma.certificate.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.application.deleteMany();
  await prisma.training.deleteMany();
  await prisma.assessorCourse.deleteMany();
  await prisma.assessorAccount.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

test("complete role, training, payment, waiver, cancellation and audit workflow", async () => {
  const superCookie = await login("super@test.local", "StrongPass123!", "ADMIN");
  const firstAdminCookie = await login("admin@test.local", "StrongPass123!", "ADMIN");
  const adminAccount = await prisma.user.findUnique({ where: { email: "admin@test.local" } });
  const replacementAdminToken = await authService.createLoginSession(adminAccount, { ipAddress: "127.0.0.1", userAgent: "integration-test" });
  const adminCookie = `iqas_token=${encodeURIComponent(replacementAdminToken)}`;
  const replacedAdminSession = await request("/api/dashboard/admin", {
    cookie: firstAdminCookie,
  });
  assert.equal(replacedAdminSession.status, 401);
  assert.match(replacedAdminSession.data.message, /signed in somewhere else/i);

  const initialPaymentSettings = await request("/api/payment-settings", {
    cookie: adminCookie,
  });
  assert.equal(initialPaymentSettings.status, 200);
  assert.equal(initialPaymentSettings.data.data.isEnabled, false);

  const forbiddenPaymentSettingsForm = new FormData();
  forbiddenPaymentSettingsForm.append("recipientName", "Forbidden Recipient");
  forbiddenPaymentSettingsForm.append("upiId", "forbidden@upi");
  forbiddenPaymentSettingsForm.append("isEnabled", "true");
  forbiddenPaymentSettingsForm.append("reason", "Admin must not update global payment settings");
  forbiddenPaymentSettingsForm.append(
    "qr",
    new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: "image/png" }),
    "forbidden-qr.png"
  );
  const forbiddenPaymentSettings = await request("/api/payment-settings", {
    method: "PATCH",
    cookie: adminCookie,
    form: forbiddenPaymentSettingsForm,
  });
  assert.equal(forbiddenPaymentSettings.status, 403);

  const paymentSettingsForm = new FormData();
  paymentSettingsForm.append("recipientName", "IQAS Integration");
  paymentSettingsForm.append("upiId", "iqas.integration@upi");
  paymentSettingsForm.append("instructions", "Verify the recipient before submitting payment.");
  paymentSettingsForm.append("isEnabled", "true");
  paymentSettingsForm.append("reason", "Configure the global integration payment QR");
  paymentSettingsForm.append(
    "qr",
    new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: "image/png" }),
    "payment-qr.png"
  );
  const configuredPaymentSettings = await request("/api/payment-settings", {
    method: "PATCH",
    cookie: superCookie,
    form: paymentSettingsForm,
  });
  assert.equal(configuredPaymentSettings.status, 200, JSON.stringify(configuredPaymentSettings.data));
  assert.equal(configuredPaymentSettings.data.data.isEnabled, true);
  assert.equal(configuredPaymentSettings.data.data.upiId, "iqas.integration@upi");
  assert.match(configuredPaymentSettings.data.data.qrUrl, /payment-settings\/qr/);
  const paymentQrResponse = await request("/api/payment-settings/qr", {
    cookie: superCookie,
  });
  assert.equal(paymentQrResponse.status, 200);

  const unauthenticated = await request("/api/v1/users");
  assert.equal(unauthenticated.status, 401);

  const missingPhoneRegistration = await request("/api/v1/auth/register", {
    method: "POST",
    body: {
      firstName: "Missing",
      lastName: "Phone",
      email: "missing-phone@test.local",
      password: "StrongPass123!",
    },
  });
  assert.equal(missingPhoneRegistration.status, 400);

  for (const [firstName, email] of [
    ["Applicant", "applicant@test.local"],
    ["Second", "second@test.local"],
    ["Candidate", "candidate@test.local"],
    ["FutureSuper", "future-super@test.local"],
    ["Rejected", "rejected@test.local"],
    ["CapacityOne", "capacity-one@test.local"],
    ["CapacityTwo", "capacity-two@test.local"],
  ]) {
    const registered = await request("/api/v1/auth/register", {
      method: "POST",
      body: {
        firstName,
        lastName: "Test",
        email,
        emailProof: await otpProof(email, 'REGISTER_USER'),
        password: "StrongPass123!",
        country: "IN",
        phone: "9876543210",
        certificateDisplayName: `${firstName} Test`,
        accountType: "INDIVIDUAL",
        designation: "Test Participant",
        addressLine: "1 Integration Test Road",
        city: "Delhi",
        state: "Delhi",
        addressCountry: "India",
        postalCode: "110001",
      },
    });
    assert.equal(registered.status, 201, JSON.stringify(registered.data));
  }

  const unverifiedLogin = await request("/api/v1/auth/login", {
    method: "POST",
    body: { email: "applicant@test.local", password: "StrongPass123!", portal: "USER" },
  });
  assert.equal(unverifiedLogin.status, 400);
  assert.match(unverifiedLogin.data.message, /email verification code/i);

  const usersResponse = await request("/api/v1/users", { cookie: adminCookie });
  assert.equal(usersResponse.status, 200);
  const users = usersResponse.data.data;
  const applicant = users.find((user) => user.email === "applicant@test.local");
  const second = users.find((user) => user.email === "second@test.local");
  const candidate = users.find((user) => user.email === "candidate@test.local");
  const futureSuper = users.find((user) => user.email === "future-super@test.local");
  const rejectedUser = users.find((user) => user.email === "rejected@test.local");
  const capacityOne = users.find((user) => user.email === "capacity-one@test.local");
  const capacityTwo = users.find((user) => user.email === "capacity-two@test.local");
  const operationsAdmin = users.find((user) => user.email === "admin@test.local");
  assert.equal(applicant.certificateDisplayName, "Applicant Test");
  assert.equal(applicant.accountType, "INDIVIDUAL");

  const applicantCookie = await login("applicant@test.local");
  const ownProfile = await request("/api/v1/users/me/profile", { cookie: applicantCookie });
  assert.equal(ownProfile.status, 200);
  assert.equal(ownProfile.data.data.addressLine, "1 Integration Test Road");
  const editedProfile = await request("/api/v1/users/me/profile", {
    method: "PATCH",
    cookie: applicantCookie,
    body: {
      accountType: "INDIVIDUAL",
      firstName: "Applicant",
      lastName: "Updated",
      phone: "+919876543210",
      addressLine: "",
      city: "",
      state: "Delhi",
      addressCountry: "India",
      postalCode: "",
    },
  });
  assert.equal(editedProfile.status, 200, JSON.stringify(editedProfile.data));
  assert.equal(editedProfile.data.data.lastName, "Updated");

  const blockedAccountTypeChange = await request("/api/v1/users/me/profile", {
    method: "PATCH",
    cookie: applicantCookie,
    body: {
      accountType: "ORGANISATION",
    },
  });
  assert.equal(blockedAccountTypeChange.status, 403);
  assert.match(blockedAccountTypeChange.data.message, /Account Type is locked/i);

  const secondSelfEdit = await request(
    "/api/v1/users/me/certificate-display-name",
    {
      method: "PATCH",
      cookie: applicantCookie,
      body: { certificateDisplayName: "Applicant Tries Again" },
    }
  );
  assert.equal(secondSelfEdit.status, 403);

  const certificateNameCorrection = await request(
    `/api/v1/users/${applicant.id}/certificate-display-name`,
    {
      method: "PATCH",
      cookie: superCookie,
      body: {
        certificateDisplayName: "Applicant Corrected Name",
        reason: "Verified identity correction in integration test",
      },
    }
  );
  assert.equal(certificateNameCorrection.status, 200, JSON.stringify(certificateNameCorrection.data));
  assert.equal(certificateNameCorrection.data.data.certificateDisplayName, "Applicant Corrected Name");
  await prisma.user.updateMany({
    where: { certificateDisplayName: null },
    data: { certificateDisplayName: "Integration Participant" },
  });

  const promoteTrainer = await request(`/api/v1/users/${candidate.id}/role`, {
    method: "PATCH",
    cookie: adminCookie,
    body: { role: "TRAINER", reason: "Integration test promotion" },
  });
  assert.equal(promoteTrainer.status, 403, JSON.stringify(promoteTrainer.data));
  assert.match(promoteTrainer.data.message, /invitation and verification/i);

  const combineParticipantAndTrainer = await request(`/api/v1/users/${candidate.id}/roles`, {
    method: "PUT",
    cookie: superCookie,
    body: { roles: ["USER", "TRAINER"], reason: "Verify permitted shared identity" },
  });
  assert.equal(combineParticipantAndTrainer.status, 200, JSON.stringify(combineParticipantAndTrainer.data));
  assert.deepEqual(combineParticipantAndTrainer.data.data.roles, ["USER", "TRAINER"]);

  const rejectMixedAdministrator = await request(`/api/v1/users/${second.id}/roles`, {
    method: "PUT",
    cookie: superCookie,
    body: { roles: ["USER", "ADMIN"], reason: "Verify dedicated administrator policy" },
  });
  assert.equal(rejectMixedAdministrator.status, 400, JSON.stringify(rejectMixedAdministrator.data));
  assert.match(rejectMixedAdministrator.data.message, /must be dedicated/i);

  // Downstream trainer-assignment coverage uses the permitted shared identity
  // after its trainer verification is marked complete.
  await prisma.user.update({
    where: { id: candidate.id },
    data: { trainerVerificationStatus: "VERIFIED" },
  });

  const forbiddenAdminPromotion = await request(`/api/v1/users/${candidate.id}/role`, {
    method: "PATCH",
    cookie: adminCookie,
    body: { role: "ADMIN" },
  });
  assert.equal(forbiddenAdminPromotion.status, 403);

  const createSuper = await request(`/api/v1/users/${futureSuper.id}/role`, {
    method: "PATCH",
    cookie: superCookie,
    body: { role: "SUPER_ADMIN", reason: "Additional Super Admin integration test" },
  });
  assert.equal(createSuper.status, 200);

  const trainingResponse = await request("/api/v1/trainings", {
    method: "POST",
    cookie: adminCookie,
    body: trainingPayload("Paid timezone training", 30, { trainerId: candidate.id }),
  });
  assert.equal(trainingResponse.status, 201, JSON.stringify(trainingResponse.data));
  const training = trainingResponse.data.data;
  assert.equal(training.timezone, "Asia/Kolkata");
  assert.equal(training.trainerId, null);
  assert.equal(training.pendingTrainerInvitation.trainerId, candidate.id);

  const publicTraining = await request(`/api/v1/trainings/${training.id}`);
  assert.equal(publicTraining.status, 200, JSON.stringify(publicTraining.data));
  assert.equal(publicTraining.data.data.meetingLink, undefined);

  // Newly promoted trainers establish a password via trainer recovery/onboarding.
  await prisma.user.update({ where: { email: 'candidate@test.local' }, data: { password: await bcrypt.hash('StrongPass123!', 4) } });
  const trainerCookie = await login("candidate@test.local", "StrongPass123!", "TRAINER");
  const assessorCourseStart = new Date(Date.now() + 21 * 24 * 60 * 60 * 1000);
  const assignedAssessorCourse = await prisma.assessorCourse.create({
    data: {
      pathway: "ASSESSOR_TRAINING",
      applicationType: "TESTING_CALIBRATION",
      title: "Assigned assessor trainer course",
      description: "Visible only to its assigned trainer.",
      startTime: assessorCourseStart,
      endTime: new Date(assessorCourseStart.getTime() + 3 * 60 * 60 * 1000),
      timezone: "Asia/Kolkata",
      mode: "ONLINE",
      meetingLink: "https://meet.example.test/assigned-assessor-course",
      capacity: 20,
      status: "PUBLISHED",
      createdById: operationsAdmin.id,
      trainerId: candidate.id,
    },
  });
  await prisma.assessorCourse.create({
    data: {
      pathway: "INDUCTION",
      applicationType: "MEDICAL_TESTING",
      title: "Unassigned induction course",
      description: "Must not appear in this trainer's dashboard.",
      scheduleType: "TO_BE_ANNOUNCED",
      mode: "ONLINE",
      capacity: 20,
      status: "PUBLISHED",
      createdById: operationsAdmin.id,
    },
  });
  const trainerAssessorCourses = await request("/api/assessor-programme/trainer/courses", {
    cookie: trainerCookie,
  });
  assert.equal(trainerAssessorCourses.status, 200, JSON.stringify(trainerAssessorCourses.data));
  assert.deepEqual(trainerAssessorCourses.data.data.map((course) => course.id), [assignedAssessorCourse.id]);
  assert.equal(trainerAssessorCourses.data.data[0].meetingLink, "https://meet.example.test/assigned-assessor-course");
  const publicAssessorCourse = await request(`/api/assessor-programme/public/courses/${assignedAssessorCourse.id}`);
  assert.equal(publicAssessorCourse.status, 200, JSON.stringify(publicAssessorCourse.data));
  assert.equal(publicAssessorCourse.data.data.title, "Assigned assessor trainer course");
  assert.equal(publicAssessorCourse.data.data.meetingLink, undefined);
  const participantCannotReadTrainerCourses = await request("/api/assessor-programme/trainer/courses", {
    cookie: applicantCookie,
  });
  assert.equal(participantCannotReadTrainerCourses.status, 403);
  const pendingInvitations = await request("/api/v1/trainings/trainer/invitations", {
    cookie: trainerCookie,
  });
  assert.equal(pendingInvitations.status, 200);
  assert.equal(pendingInvitations.data.data.length, 1);

  const beforeAcceptance = await request("/api/v1/trainings/trainer", {
    cookie: trainerCookie,
  });
  assert.equal(beforeAcceptance.status, 200);
  assert.equal(beforeAcceptance.data.data.length, 0);

  const acceptInvitation = await request(
    `/api/v1/trainings/trainer/invitations/${pendingInvitations.data.data[0].id}/respond`,
    {
      method: "PATCH",
      cookie: trainerCookie,
      body: {
        accepted: true,
        reason: "Schedule confirmed",
        termsAccepted: true,
        termsVersion: pendingInvitations.data.data[0].acceptanceTerms.version,
      },
    }
  );
  assert.equal(acceptInvitation.status, 200, JSON.stringify(acceptInvitation.data));
  assert.equal(acceptInvitation.data.data.status, "ACCEPTED");
  assert.equal(Number(acceptInvitation.data.data.offeredAmount), 2500);
  const upcomingPayouts = await request("/api/trainer-payouts", { cookie: adminCookie });
  assert.equal(upcomingPayouts.status, 200);
  assert.ok(upcomingPayouts.data.data.some(
    (payout) => payout.trainingId === training.id
      && Number(payout.amount) === 2500
      && payout.paymentEligible === false
  ));

  const trainerTrainings = await request("/api/v1/trainings/trainer", {
    cookie: trainerCookie,
  });
  assert.equal(trainerTrainings.status, 200);
  assert.equal(trainerTrainings.data.data.length, 1);
  assert.equal(
    trainerTrainings.data.data[0].meetingLink,
    "https://meet.example.com/private-room"
  );
  const forbiddenTrainerEdit = await request(`/api/v1/trainings/${training.id}/content`, {
    method: "PATCH",
    cookie: trainerCookie,
    body: { price: 0 },
  });
  assert.equal(forbiddenTrainerEdit.status, 403);
  const trainerEdit = await request(`/api/v1/trainings/${training.id}/content`, {
    method: "PATCH",
    cookie: trainerCookie,
    body: { title: "Trainer-updated title", description: "Updated by assigned trainer" },
  });
  assert.equal(trainerEdit.status, 200);

  const organisationRegistration = await request("/api/v1/auth/register", {
    method: "POST",
    body: {
      organizationName: "Integration Organisation",
      email: "organisation@test.local",
      emailProof: await otpProof('organisation@test.local', 'REGISTER_USER'),
      password: "StrongPass123!",
      country: "IN",
      phone: "9876543210",
      accountType: "ORGANISATION",
      state: "Delhi",
      addressCountry: "India",
    },
  });
  assert.equal(organisationRegistration.status, 201, JSON.stringify(organisationRegistration.data));
  const organisationCookie = await login("organisation@test.local");
  const organisationMembers = [];
  for (const memberName of ["Member One", "Member Two"]) {
    const memberResponse = await request("/api/v1/users/me/organization-members", {
      method: "POST",
      cookie: organisationCookie,
      body: {
        fullName: memberName,
        certificateDisplayName: `${memberName} Certificate`,
        email: memberName === "Member One" ? "member.one@test.local" : "",
      },
    });
    assert.equal(memberResponse.status, 201, JSON.stringify(memberResponse.data));
    organisationMembers.push(memberResponse.data.data);
  }
  const usersWithOrganisation = await request("/api/v1/users", { cookie: adminCookie });
  const organisationUser = usersWithOrganisation.data.data.find(
    (user) => user.email === "organisation@test.local"
  );
  const adminOrganisationProfile = await request(
    `/api/v1/users/${organisationUser.id}`,
    { cookie: adminCookie }
  );
  assert.equal(adminOrganisationProfile.status, 200);
  assert.deepEqual(
    adminOrganisationProfile.data.data.organizationMembers.map((member) => member.fullName),
    ["Member One", "Member Two"]
  );
  assert.deepEqual(
    adminOrganisationProfile.data.data.organizationMembers.map((member) => member.email),
    ["member.one@test.local", null]
  );
  assert.equal(adminOrganisationProfile.data.data.certificateDisplayName, null);
  const blockedOrganisationCertificateIdentity = await request(
    "/api/v1/users/me/certificate-display-name",
    {
      method: "PATCH",
      cookie: organisationCookie,
      body: { certificateDisplayName: "Organisation Certificate Name" },
    }
  );
  assert.equal(blockedOrganisationCertificateIdentity.status, 403);

  const blockedAdminMemberNameCorrection = await request(
    `/api/v1/users/${organisationUser.id}/organization-members/${organisationMembers[0].id}/certificate-display-name`,
    {
      method: "PATCH",
      cookie: adminCookie,
      body: {
        certificateDisplayName: "Corrected Member One",
        reason: "Integration test correction",
      },
    }
  );
  assert.equal(blockedAdminMemberNameCorrection.status, 403);
  const correctedMemberName = await request(
    `/api/v1/users/${organisationUser.id}/organization-members/${organisationMembers[0].id}/certificate-display-name`,
    {
      method: "PATCH",
      cookie: superCookie,
      body: {
        certificateDisplayName: "Corrected Member One",
        reason: "Integration test correction",
      },
    }
  );
  assert.equal(correctedMemberName.status, 200, JSON.stringify(correctedMemberName.data));
  assert.equal(correctedMemberName.data.data.certificateDisplayName, "Corrected Member One");
  const organisationTrainingResponse = await request("/api/v1/trainings", {
    method: "POST",
    cookie: adminCookie,
    body: trainingPayload("Organisation priced training", 35),
  });
  assert.equal(organisationTrainingResponse.status, 201, JSON.stringify(organisationTrainingResponse.data));
  const organisationPaymentForm = new FormData();
  organisationPaymentForm.append("trainingId", String(organisationTrainingResponse.data.data.id));
  organisationPaymentForm.append("paymentMethod", "UPI");
  organisationPaymentForm.append("currency", "INR");
  organisationPaymentForm.append("memberIds", JSON.stringify(organisationMembers.map(member => member.id)));
  organisationPaymentForm.append("transactionId", "INTEGRATION-TXN-ORGANISATION");
  organisationPaymentForm.append(
    "screenshot",
    new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: "image/png" }),
    "organisation-payment.png"
  );
  const organisationPayment = await request("/api/payments/apply", {
    method: "POST",
    cookie: organisationCookie,
    form: organisationPaymentForm,
  });
  assert.equal(organisationPayment.status, 201, JSON.stringify(organisationPayment.data));
  testUploads.push(organisationPayment.data.data.screenshotUrl);
  assert.equal(organisationPayment.data.data.application.seatCount, 2);
  assert.equal(Number(organisationPayment.data.data.application.baseFeeAmount), 2000);
  assert.equal(Number(organisationPayment.data.data.application.feeAmount), 2360);
  const blockedMemberDelete = await request(
    `/api/v1/users/me/organization-members/${organisationMembers[0].id}`,
    { method: "DELETE", cookie: organisationCookie }
  );
  assert.equal(blockedMemberDelete.status, 400);

  const thirdMemberResponse = await request("/api/v1/users/me/organization-members", {
    method: "POST",
    cookie: organisationCookie,
    body: {
      fullName: "Member Three",
      certificateDisplayName: "Member Three Certificate",
    },
  });
  assert.equal(thirdMemberResponse.status, 201, JSON.stringify(thirdMemberResponse.data));
  const additionalPaymentForm = new FormData();
  additionalPaymentForm.append("trainingId", String(organisationTrainingResponse.data.data.id));
  additionalPaymentForm.append("paymentMethod", "UPI");
  additionalPaymentForm.append("currency", "INR");
  additionalPaymentForm.append("memberIds", JSON.stringify([thirdMemberResponse.data.data.id]));
  additionalPaymentForm.append("transactionId", "INTEGRATION-TXN-ORGANISATION-ADDITIONAL");
  additionalPaymentForm.append(
    "screenshot",
    new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: "image/png" }),
    "organisation-additional-payment.png"
  );
  const additionalPayment = await request("/api/payments/apply", {
    method: "POST",
    cookie: organisationCookie,
    form: additionalPaymentForm,
  });
  assert.equal(additionalPayment.status, 201, JSON.stringify(additionalPayment.data));
  testUploads.push(additionalPayment.data.data.screenshotUrl);
  assert.equal(additionalPayment.data.data.application.seatCount, 3);
  assert.equal(Number(additionalPayment.data.data.application.feeAmount), 3540);
  assert.equal(Number(additionalPayment.data.data.amount), 1180);

  const paymentForm = new FormData();
  paymentForm.append("trainingId", String(training.id));
  paymentForm.append("paymentMethod", "UPI");
  paymentForm.append("currency", "INR");
  paymentForm.append("gstNumber", "27ABCDE1234F1Z5");
  paymentForm.append("transactionId", "INTEGRATION-TXN-APPROVE");
  paymentForm.append(
    "screenshot",
    new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: "image/png" }),
    "payment.png"
  );
  const paymentApplication = await request("/api/payments/apply", {
    method: "POST",
    cookie: applicantCookie,
    form: paymentForm,
  });
  assert.equal(paymentApplication.status, 201, JSON.stringify(paymentApplication.data));
  const payment = paymentApplication.data.data;
  assert.equal(payment.application.gstNumber, "27ABCDE1234F1Z5");
  testUploads.push(payment.screenshotUrl);

  const beforeApproval = await request("/api/dashboard/user", { cookie: applicantCookie });
  assert.equal(beforeApproval.status, 200);
  assert.equal(beforeApproval.data.data.meetings.length, 0);

  const approvalRequest = () => request(`/api/payments/${payment.id}/approve`, {
    method: "PATCH",
    cookie: adminCookie,
    body: { receivedAmount: 1000, reason: "Bank received less than the submitted total" },
  });
  const concurrentApprovals = await Promise.all([approvalRequest(), approvalRequest()]);
  assert.deepEqual(concurrentApprovals.map(result => result.status).sort(), [200, 400]);
  const approve = concurrentApprovals.find(result => result.status === 200);
  assert.equal(approve.status, 200);

  const afterPartialApproval = await request("/api/dashboard/user", { cookie: applicantCookie });
  assert.equal(afterPartialApproval.status, 200);
  assert.equal(afterPartialApproval.data.data.meetings.length, 0);
  assert.equal(approve.data.data.application.paymentSummary.baseFee, 1000);
  assert.equal(approve.data.data.application.paymentSummary.gstAmount, 180);
  assert.equal(approve.data.data.application.paymentSummary.fee, 1180);
  assert.equal(approve.data.data.application.paymentSummary.approved, 1000);
  assert.equal(approve.data.data.application.paymentSummary.remaining, 180);

  const secondInstallmentForm = new FormData();
  secondInstallmentForm.append("applicationId", String(payment.application.id));
  secondInstallmentForm.append("paymentMethod", "UPI");
  secondInstallmentForm.append("transactionId", "INTEGRATION-TXN-APPROVE-SECOND");
  secondInstallmentForm.append(
    "screenshot",
    new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: "image/png" }),
    "second-installment.png"
  );
  const secondInstallmentResponse = await request("/api/payments", {
    method: "POST",
    cookie: applicantCookie,
    form: secondInstallmentForm,
  });
  assert.equal(secondInstallmentResponse.status, 201, JSON.stringify(secondInstallmentResponse.data));
  testUploads.push(secondInstallmentResponse.data.data.screenshotUrl);
  const secondApproval = await request(
    `/api/payments/${secondInstallmentResponse.data.data.id}/approve`,
    {
      method: "PATCH",
      cookie: adminCookie,
      body: { receivedAmount: 180, reason: "Final GST balance verified" },
    }
  );
  assert.equal(secondApproval.status, 200, JSON.stringify(secondApproval.data));
  assert.equal(secondApproval.data.data.application.paymentSummary.fullyPaid, true);
  assert.equal(secondApproval.data.data.application.paymentSummary.remaining, 0);

  const afterApproval = await request("/api/dashboard/user", { cookie: applicantCookie });
  assert.equal(afterApproval.status, 200);
  assert.equal(afterApproval.data.data.meetings.length, 1);
  assert.equal(afterApproval.data.data.meetings[0].meetingLink, "https://meet.example.com/private-room");

  const now = Date.now();
  const ongoingLateTraining = await prisma.training.create({
    data: {
      title: "Ongoing late enrollment training",
      description: "Administrative late enrollment integration test",
      createdById: operationsAdmin.id,
      trainingDate: new Date(now - 60 * 60 * 1000),
      registrationDeadline: new Date(now - 2 * 60 * 60 * 1000),
      startTime: new Date(now - 60 * 60 * 1000),
      endTime: new Date(now + 60 * 60 * 1000),
      timezone: "Asia/Kolkata",
      mode: "ONLINE",
      price: 1000,
      priceUSD: 25,
      capacity: 10,
      meetingLink: "https://meet.example.com/late",
      certificatePrefix: "LATE",
    },
  });
  const lateEnrollment = await request("/api/v1/applications/admin-enroll", {
    method: "POST",
    cookie: adminCookie,
    body: {
      userId: second.id,
      trainingId: ongoingLateTraining.id,
      currency: "INR",
      reason: "User joined after the live session started",
      attendanceConfirmed: false,
    },
  });
  assert.equal(lateEnrollment.status, 201, JSON.stringify(lateEnrollment.data));
  assert.equal(lateEnrollment.data.data.enrollmentSource, "ADMIN_LATE");
  assert.equal(lateEnrollment.data.data.paymentSummary.state, "UNPAID");
  const secondCookie = await login("second@test.local");
  const secondApplications = await request("/api/v1/applications/my", { cookie: secondCookie });
  assert.equal(secondApplications.status, 200, JSON.stringify(secondApplications.data));
  assert.ok(secondApplications.data.data.some(
    (application) => application.id === lateEnrollment.data.data.id
  ));
  await prisma.training.update({
    where: { id: ongoingLateTraining.id },
    data: { endTime: new Date(now - 1000) },
  });
  const attendanceConfirmation = await request(
    `/api/v1/applications/${lateEnrollment.data.data.id}/attendance`,
    {
      method: "PATCH",
      cookie: adminCookie,
      body: { reason: "Attendance checked against the live attendee record" },
    }
  );
  assert.equal(attendanceConfirmation.status, 200, JSON.stringify(attendanceConfirmation.data));
  assert.equal(attendanceConfirmation.data.data.attendanceConfirmed, true);

  const completedRetroactiveTraining = await prisma.training.create({
    data: {
      title: "Completed retroactive enrollment training",
      description: "Super Admin retroactive enrollment integration test",
      createdById: operationsAdmin.id,
      trainingDate: new Date(now - 3 * 60 * 60 * 1000),
      registrationDeadline: new Date(now - 4 * 60 * 60 * 1000),
      startTime: new Date(now - 3 * 60 * 60 * 1000),
      endTime: new Date(now - 2 * 60 * 60 * 1000),
      timezone: "Asia/Kolkata",
      mode: "ONLINE",
      price: 1000,
      priceUSD: 25,
      capacity: 10,
      meetingLink: "https://meet.example.com/retroactive",
      certificatePrefix: "RETRO",
    },
  });
  const forbiddenRetroactiveEnrollment = await request("/api/v1/applications/admin-enroll", {
    method: "POST",
    cookie: adminCookie,
    body: {
      userId: applicant.id,
      trainingId: completedRetroactiveTraining.id,
      currency: "INR",
      reason: "Admin should not have retroactive authority",
      attendanceConfirmed: true,
    },
  });
  assert.equal(forbiddenRetroactiveEnrollment.status, 403);
  const retroactiveEnrollment = await request("/api/v1/applications/admin-enroll", {
    method: "POST",
    cookie: superCookie,
    body: {
      userId: applicant.id,
      trainingId: completedRetroactiveTraining.id,
      currency: "INR",
      reason: "Attendance was recorded outside the portal",
      attendanceConfirmed: true,
    },
  });
  assert.equal(retroactiveEnrollment.status, 201, JSON.stringify(retroactiveEnrollment.data));
  assert.equal(retroactiveEnrollment.data.data.enrollmentSource, "SUPER_ADMIN_RETROACTIVE");
  assert.equal(retroactiveEnrollment.data.data.attendanceConfirmed, true);
  const retroactivePaymentForm = new FormData();
  retroactivePaymentForm.append("applicationId", String(retroactiveEnrollment.data.data.id));
  retroactivePaymentForm.append("paymentMethod", "UPI");
  retroactivePaymentForm.append("transactionId", "INTEGRATION-TXN-RETROACTIVE");
  retroactivePaymentForm.append(
    "screenshot",
    new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: "image/png" }),
    "retroactive-payment.png"
  );
  const retroactivePayment = await request("/api/payments", {
    method: "POST",
    cookie: applicantCookie,
    form: retroactivePaymentForm,
  });
  assert.equal(retroactivePayment.status, 201, JSON.stringify(retroactivePayment.data));
  testUploads.push(retroactivePayment.data.data.screenshotUrl);
  const retroactiveApproval = await request(
    `/api/payments/${retroactivePayment.data.data.id}/approve`,
    {
      method: "PATCH",
      cookie: adminCookie,
      body: { receivedAmount: 1180, reason: "Retroactive enrollment payment verified" },
    }
  );
  assert.equal(retroactiveApproval.status, 200, JSON.stringify(retroactiveApproval.data));
  const retroactiveFeedbackWaiver = await request(
    `/api/v1/applications/${retroactiveEnrollment.data.data.id}/feedback-requirement`,
    {
      method: "PATCH",
      cookie: adminCookie,
      body: { required: false, reason: "Historical attendee feedback is not required" },
    }
  );
  assert.equal(retroactiveFeedbackWaiver.status, 200, JSON.stringify(retroactiveFeedbackWaiver.data));
  const retroactiveCertificate = await request(
    `/api/certificates/${retroactiveEnrollment.data.data.id}`,
    {
      method: "POST",
      cookie: adminCookie,
    }
  );
  assert.equal(retroactiveCertificate.status, 201, JSON.stringify(retroactiveCertificate.data));

  const waiverTrainingResponse = await request("/api/v1/trainings", {
    method: "POST",
    cookie: adminCookie,
    body: trainingPayload("Complimentary training", 40),
  });
  const waiverTraining = waiverTrainingResponse.data.data;
  const waived = await request("/api/v1/applications/admin-register", {
    method: "POST",
    cookie: adminCookie,
    body: {
      userId: second.id,
      trainingId: waiverTraining.id,
      reason: "Scholarship approved",
    },
  });
  assert.equal(waived.status, 201, JSON.stringify(waived.data));
  assert.equal(waived.data.data.paymentWaived, true);

  const rejectedTrainingResponse = await request("/api/v1/trainings", {
    method: "POST",
    cookie: adminCookie,
    body: trainingPayload("Rejected payment training", 45),
  });
  const rejectedTraining = rejectedTrainingResponse.data.data;
  const rejectedCookie = await login("rejected@test.local");
  const rejectedPaymentForm = new FormData();
  rejectedPaymentForm.append("trainingId", String(rejectedTraining.id));
  rejectedPaymentForm.append("paymentMethod", "UPI");
  rejectedPaymentForm.append("transactionId", "INTEGRATION-TXN-REJECT");
  rejectedPaymentForm.append(
    "screenshot",
    new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: "image/png" }),
    "rejected-payment.png"
  );
  const rejectedPaymentResponse = await request("/api/payments/apply", {
    method: "POST",
    cookie: rejectedCookie,
    form: rejectedPaymentForm,
  });
  assert.equal(rejectedPaymentResponse.status, 201);
  testUploads.push(rejectedPaymentResponse.data.data.screenshotUrl);
  const rejectPayment = await request(`/api/payments/${rejectedPaymentResponse.data.data.id}/reject`, {
    method: "PATCH",
    cookie: adminCookie,
    body: { remarks: "Reference could not be verified" },
  });
  assert.equal(rejectPayment.status, 200);

  const capacityTrainingResponse = await request("/api/v1/trainings", {
    method: "POST",
    cookie: adminCookie,
    body: trainingPayload("One seat free training", 50, { price: 0, priceUSD: 0, capacity: 1 }),
  });
  const capacityTraining = capacityTrainingResponse.data.data;
  const [capacityOneCookie, capacityTwoCookie] = await Promise.all([
    login("capacity-one@test.local"),
    login("capacity-two@test.local"),
  ]);
  const capacityResults = await Promise.all([
    request("/api/v1/applications", {
      method: "POST",
      cookie: capacityOneCookie,
      body: { trainingId: capacityTraining.id },
    }),
    request("/api/v1/applications", {
      method: "POST",
      cookie: capacityTwoCookie,
      body: { trainingId: capacityTraining.id },
    }),
  ]);
  assert.deepEqual(capacityResults.map((result) => result.status).sort(), [201, 400]);

  const adminUser = users.find((user) => user.email === "admin@test.local");
  const completedTraining = await prisma.training.create({
    data: {
      title: "Completed free training",
      description: "Certificate integration test",
      createdById: adminUser.id,
      trainerId: candidate.id,
      trainingDate: new Date(Date.now() - 2 * 60 * 60 * 1000),
      registrationDeadline: new Date(Date.now() - 4 * 60 * 60 * 1000),
      startTime: new Date(Date.now() - 2 * 60 * 60 * 1000),
      endTime: new Date(Date.now() - 60 * 60 * 1000),
      timezone: "UTC",
      mode: "ONLINE",
      price: 0,
      capacity: 5,
      certificatePrefix: "FREE",
    },
  });
  const completedApplication = await prisma.application.create({
    data: {
      applicationNumber: "APP-INTEGRATION-FREE",
      userId: rejectedUser.id,
      trainingId: completedTraining.id,
      status: "APPROVED",
      approvedAt: new Date(),
      approvedById: adminUser.id,
      attendees: {
        create: {
          fullName: "Rejected Test",
          certificateDisplayName: "Integration Participant",
        },
      },
    },
  });
  const completedTrainerPayout = await prisma.trainerPayout.create({
    data: {
      trainingId: completedTraining.id,
      trainerId: candidate.id,
      amount: 3200,
    },
  });
  const feedbackForm = await request(`/api/feedback/applications/${completedApplication.id}`, { cookie: rejectedCookie });
  assert.equal(feedbackForm.status, 200, JSON.stringify(feedbackForm.data));
  const feedback = await request(`/api/feedback/applications/${completedApplication.id}`, {
    method: "POST",
    cookie: rejectedCookie,
    body: {
      answers: feedbackForm.data.data.form.questions.map(question => ({
        questionId: question.id,
        value: question.type === "STAR_RATING"
          ? 5
          : question.type === "SINGLE_CHOICE"
            ? question.options[0]
            : "A useful and clearly delivered training.",
      })),
    },
  });
  assert.equal(feedback.status, 201, JSON.stringify(feedback.data));
  const certificate = await request(`/api/certificates/${completedApplication.id}`, {
    method: "POST",
    cookie: adminCookie,
    body: { reason: "Successfully completed free training" },
  });
  assert.equal(certificate.status, 201, JSON.stringify(certificate.data));
  const issuedFreeCertificate = certificate.data.data[0];
  assert.ok(issuedFreeCertificate.storageKey);

  const lockedCertificates = await request("/api/certificates/my", { cookie: rejectedCookie });
  assert.equal(lockedCertificates.status, 200);
  assert.equal(lockedCertificates.data.data[0].accessUnlocked, true);
  const unlockedCertificateFile = await request(
    `/api/certificates/${issuedFreeCertificate.id}/file`,
    { cookie: rejectedCookie }
  );
  assert.equal(unlockedCertificateFile.status, 200);

  const participantMaterial = new FormData();
  participantMaterial.append(
    "materials",
    new Blob([Buffer.from("%PDF-1.4\n%%EOF")], { type: "application/pdf" }),
    "participant-material.pdf"
  );
  const uploadedMaterial = await request(`/api/v1/trainings/${completedTraining.id}/material`, {
    method: "PUT",
    cookie: adminCookie,
    form: participantMaterial,
  });
  assert.equal(uploadedMaterial.status, 201, JSON.stringify(uploadedMaterial.data));
  const uploadedMaterialId = uploadedMaterial.data.data[0].id;
  const accessibleMaterial = await request(
    `/api/v1/trainings/${completedTraining.id}/materials/${uploadedMaterialId}`,
    { cookie: rejectedCookie }
  );
  assert.equal(accessibleMaterial.status, 200);

  const organisationCertificateApplication = await prisma.application.create({
    data: {
      applicationNumber: "APP-INTEGRATION-ORG-CERTIFICATES",
      userId: organisationUser.id,
      trainingId: completedTraining.id,
      status: "APPROVED",
      approvedAt: new Date(),
      approvedById: adminUser.id,
      seatCount: 2,
      attendees: {
        create: organisationMembers.slice(0, 2).map(member => ({
          organizationMemberId: member.id,
          fullName: member.fullName,
          certificateDisplayName: member.certificateDisplayName,
        })),
      },
    },
  });
  const organisationFeedbackForm = await request(`/api/feedback/applications/${organisationCertificateApplication.id}`, { cookie: organisationCookie });
  assert.equal(organisationFeedbackForm.status, 200, JSON.stringify(organisationFeedbackForm.data));
  const organisationFeedback = await request(`/api/feedback/applications/${organisationCertificateApplication.id}`, {
    method: "POST",
    cookie: organisationCookie,
    body: {
      answers: organisationFeedbackForm.data.data.form.questions.map(question => ({
        questionId: question.id,
        value: question.type === "STAR_RATING" ? 5 : question.type === "SINGLE_CHOICE" ? question.options[0] : "Organisation feedback response.",
      })),
    },
  });
  assert.equal(organisationFeedback.status, 201, JSON.stringify(organisationFeedback.data));
  const organisationCertificates = await request(
    `/api/certificates/${organisationCertificateApplication.id}`,
    {
      method: "POST",
      cookie: adminCookie,
      body: { reason: "Issue separate certificates for organisation attendees" },
    }
  );
  assert.equal(organisationCertificates.status, 201, JSON.stringify(organisationCertificates.data));
  assert.equal(organisationCertificates.data.data.length, 2);
  assert.notEqual(
    organisationCertificates.data.data[0].certificateNumber,
    organisationCertificates.data.data[1].certificateNumber
  );

  const certificateZip = await request(
    `/api/certificates/trainings/${completedTraining.id}/download-zip`,
    { cookie: adminCookie }
  );
  assert.equal(certificateZip.status, 200, String(certificateZip.data));

  const payoutProofForm = new FormData();
  payoutProofForm.append("remarks", "Bank transfer completed");
  payoutProofForm.append(
    "proof",
    new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: "image/png" }),
    "trainer-payout-proof.png"
  );
  const paidTrainerPayout = await request(
    `/api/trainer-payouts/${completedTrainerPayout.id}/pay`,
    {
      method: "PATCH",
      cookie: adminCookie,
      form: payoutProofForm,
    }
  );
  assert.equal(paidTrainerPayout.status, 200, JSON.stringify(paidTrainerPayout.data));
  assert.equal(paidTrainerPayout.data.data.status, "PAID");
  testPayoutProofs.push(paidTrainerPayout.data.data.proofUrl);

  const trainerPayouts = await request("/api/trainer-payouts/my", {
    cookie: trainerCookie,
  });
  assert.equal(trainerPayouts.status, 200);
  assert.ok(trainerPayouts.data.data.some(
    (payout) => payout.id === completedTrainerPayout.id && payout.status === "PAID"
  ));
  const trainerProof = await request(
    `/api/trainer-payouts/${completedTrainerPayout.id}/proof`,
    { cookie: trainerCookie }
  );
  assert.equal(trainerProof.status, 200);
  const unauthorizedPayoutProof = await request(
    `/api/trainer-payouts/${completedTrainerPayout.id}/proof`,
    { cookie: applicantCookie }
  );
  assert.equal(unauthorizedPayoutProof.status, 403);

  const certificateApplications = await Promise.all([
    prisma.application.create({
      data: {
        applicationNumber: "APP-INTEGRATION-CERT-ONE",
        userId: capacityOne.id,
        trainingId: completedTraining.id,
        status: "APPROVED",
        feedbackRequired: false,
        approvedAt: new Date(),
        approvedById: adminUser.id,
        attendees: {
          create: {
            fullName: "CapacityOne Test",
            certificateDisplayName: "Integration Participant",
          },
        },
      },
    }),
    prisma.application.create({
      data: {
        applicationNumber: "APP-INTEGRATION-CERT-TWO",
        userId: capacityTwo.id,
        trainingId: completedTraining.id,
        status: "APPROVED",
        feedbackRequired: false,
        approvedAt: new Date(),
        approvedById: adminUser.id,
        attendees: {
          create: {
            fullName: "CapacityTwo Test",
            certificateDisplayName: "Integration Participant",
          },
        },
      },
    }),
  ]);
  const withheld = await request(
    `/api/certificates/applications/${certificateApplications[0].id}/withhold`,
    {
      method: "PATCH",
      cookie: adminCookie,
      body: { reason: "Attendance evidence is incomplete" },
    }
  );
  assert.equal(withheld.status, 200, JSON.stringify(withheld.data));
  assert.equal(withheld.data.data.certificateWithheld, true);

  const blockedIssue = await request(`/api/certificates/${certificateApplications[0].id}`, {
    method: "POST",
    cookie: adminCookie,
    body: { reason: "Should remain blocked" },
  });
  assert.equal(blockedIssue.status, 400);

  const released = await request(
    `/api/certificates/applications/${certificateApplications[0].id}/release`,
    {
      method: "PATCH",
      cookie: adminCookie,
      body: { reason: "Attendance evidence received" },
    }
  );
  assert.equal(released.status, 200, JSON.stringify(released.data));
  assert.equal(released.data.data.certificateWithheld, false);

  const bulkCertificates = await request("/api/certificates/bulk", {
    method: "POST",
    cookie: adminCookie,
    body: {
      applicationIds: certificateApplications.map((application) => application.id),
      reason: "Batch issuance after completion review",
    },
  });
  assert.equal(bulkCertificates.status, 201, JSON.stringify(bulkCertificates.data));
  assert.equal(bulkCertificates.data.data.length, 2);

  const originalCertificateNumber = bulkCertificates.data.data[0].certificateNumber;
  const reissued = await request(
    `/api/certificates/${bulkCertificates.data.data[0].id}/reissue`,
    {
      method: "PATCH",
      cookie: adminCookie,
      body: { reason: "Recipient name correction" },
    }
  );
  assert.equal(reissued.status, 200, JSON.stringify(reissued.data));
  assert.notEqual(reissued.data.data.certificateNumber, originalCertificateNumber);

  const cancellation = await request(`/api/v1/trainings/${training.id}`, {
    method: "DELETE",
    cookie: adminCookie,
    body: { reason: "Integration cancellation" },
  });
  assert.equal(cancellation.status, 200);
  assert.equal(cancellation.data.data.action, "cancelled");
  const hiddenAfterCancellation = await request(`/api/v1/trainings/${training.id}`);
  assert.equal(hiddenAfterCancellation.status, 404);
  const meetingsAfterCancellation = await request("/api/dashboard/user", { cookie: applicantCookie });
  assert.equal(meetingsAfterCancellation.data.data.meetings.length, 0);

  const spareTrainer = users.find((user) => user.email === "spare-trainer@test.local");
  const rejectedInvitationTrainingResponse = await request("/api/v1/trainings", {
    method: "POST",
    cookie: adminCookie,
    body: trainingPayload("Declined trainer invitation", 55, { trainerId: spareTrainer.id }),
  });
  assert.equal(rejectedInvitationTrainingResponse.status, 201);
  const spareTrainerCookie = await login("spare-trainer@test.local", "StrongPass123!", "TRAINER");
  const spareInvitations = await request("/api/v1/trainings/trainer/invitations", {
    cookie: spareTrainerCookie,
  });
  assert.equal(spareInvitations.data.data.length, 1);
  const rejectInvitation = await request(
    `/api/v1/trainings/trainer/invitations/${spareInvitations.data.data[0].id}/respond`,
    {
      method: "PATCH",
      cookie: spareTrainerCookie,
      body: { accepted: false, reason: "Unavailable on this date" },
    }
  );
  assert.equal(rejectInvitation.status, 200);
  assert.equal(rejectInvitation.data.data.status, "REJECTED");

  const deactivate = await request(`/api/v1/users/${spareTrainer.id}/activation`, {
    method: "PATCH",
    cookie: superCookie,
    body: { isActive: false, reason: "Integration deactivation" },
  });
  assert.equal(deactivate.status, 200);
  const deactivatedLogin = await request("/api/v1/auth/login", {
    method: "POST",
    body: { email: "spare-trainer@test.local", password: "StrongPass123!", portal: 'TRAINER' },
  });
  assert.equal(deactivatedLogin.status, 403);
  const reactivate = await request(`/api/v1/users/${spareTrainer.id}/activation`, {
    method: "PATCH",
    cookie: superCookie,
    body: { isActive: true, reason: "Integration reactivation" },
  });
  assert.equal(reactivate.status, 200);

  const normalAdminAuditAccess = await request("/api/v1/audit-logs", { cookie: adminCookie });
  assert.equal(normalAdminAuditAccess.status, 403);
  const auditResponse = await request("/api/v1/audit-logs?limit=100", { cookie: superCookie });
  assert.equal(auditResponse.status, 200);
  const searchedAuditResponse = await request(
    "/api/v1/audit-logs?search=Integration%20test%20correction",
    { cookie: superCookie }
  );
  assert.equal(searchedAuditResponse.status, 200);
  assert.ok(searchedAuditResponse.data.data.logs.length > 0);
  const actions = new Set(auditResponse.data.data.logs.map((log) => log.action));
  for (const action of [
    "SUPER_ADMIN_CREATED",
    "PAYMENT_APPROVED",
    "PAYMENT_REJECTED",
    "PAYMENT_WAIVED",
    "COMPLIMENTARY_REGISTRATION",
    "TRAINING_CANCELLED",
    "TRAINER_DEACTIVATED",
    "TRAINER_ACTIVATED",
    "CERTIFICATE_ISSUED",
    "CERTIFICATE_WITHHELD",
    "CERTIFICATE_RELEASED",
    "CERTIFICATE_REISSUED",
    "TRAINER_INVITED",
    "TRAINER_INVITATION_ACCEPTED",
    "TRAINER_INVITATION_REJECTED",
    "TRAINER_PAYOUT_RECORDED",
    "ADMIN_LATE_ENROLLMENT",
    "RETROACTIVE_ENROLLMENT",
    "ATTENDANCE_CONFIRMED",
    "PAYMENT_SETTINGS_UPDATED",
  ]) {
    assert.ok(actions.has(action), `Missing audit action ${action}`);
  }
});

test("induction completion promotes the approved participant to assessor", async () => {
  const admin = await prisma.user.findUnique({ where: { email: "admin@test.local" } });
  const account = await prisma.assessorAccount.create({
    data: {
      firstName: "Induction",
      lastName: "Participant",
      certificateName: "Induction Participant",
      email: "induction-participant@test.local",
      password: "not-used-in-this-test",
      phone: "+919876543210",
      address: "1 Integration Road",
      city: "Delhi",
      state: "Delhi",
      country: "India",
      postalCode: "110001",
      dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
      applicationTypes: ["TESTING_CALIBRATION"],
    },
  });
  const application = await prisma.assessorApplication.create({
    data: { accountId: account.id, pathway: "INDUCTION", status: "COURSE_ASSIGNED" },
  });
  const course = await prisma.assessorCourse.create({
    data: {
      pathway: "INDUCTION",
      applicationType: "TESTING_CALIBRATION",
      title: "Induction completion safety test",
      description: "Verifies that successful induction completion grants assessor status.",
      scheduleType: "EXACT",
      startTime: new Date(Date.now() - 2 * 60 * 60 * 1000),
      endTime: new Date(Date.now() - 60 * 60 * 1000),
      mode: "ONLINE",
      capacity: 5,
      status: "PUBLISHED",
      createdById: admin.id,
    },
  });
  const enrollment = await prisma.assessorEnrollment.create({
    data: { accountId: account.id, applicationId: application.id, courseId: course.id },
  });

  const outcome = await assessorProgrammeService.recordResult(enrollment.id, { result: "PASSED", attendanceConfirmed: true }, admin.id);
  const [updatedAccount, updatedApplication, updatedEnrollment] = await Promise.all([
    prisma.assessorAccount.findUnique({ where: { id: account.id } }),
    prisma.assessorApplication.findUnique({ where: { id: application.id } }),
    prisma.assessorEnrollment.findUnique({ where: { id: enrollment.id } }),
  ]);

  assert.deepEqual(outcome, { result: "PASSED", promoted: true, completed: true });
  assert.equal(updatedAccount.isAssessor, true);
  assert.equal(updatedApplication.status, "PROMOTED_TO_ASSESSOR");
  assert.equal(updatedEnrollment.status, "PROMOTED");
});

test("assessor and induction trainer compensation appears in the consolidated payout workflow", async () => {
  const [admin, trainer] = await Promise.all([
    prisma.user.findUnique({ where: { email: "admin@test.local" } }),
    prisma.user.findUnique({ where: { email: "spare-trainer@test.local" } }),
  ]);
  const startTime = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 16);
  const endTime = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString().slice(0, 16);
  const course = await assessorProgrammeService.createCourse({
    pathway: "INDUCTION",
    applicationType: "TESTING_CALIBRATION",
    scheduleType: "EXACT",
    registrationStatus: "OPEN",
    title: "Induction trainer payout integration test",
    description: "Verifies cross-programme trainer compensation.",
    startTime,
    endTime,
    timezone: "UTC",
    mode: "ONLINE",
    capacity: 10,
    price: 0,
    priceUSD: 0,
    trainerId: trainer.id,
    trainerAmount: 4250,
  }, admin.id);

  const payout = await prisma.trainerPayout.findUnique({ where: { assessorCourseId: course.id } });
  assert.equal(payout.trainerId, trainer.id);
  assert.equal(Number(payout.amount), 4250);

  const trainerPayouts = await trainerPayoutService.getMyTrainerPayouts(trainer.id);
  const consolidated = trainerPayouts.find(item => item.assessorCourseId === course.id);
  assert.equal(consolidated.programmeType, "INDUCTION");
  assert.equal(consolidated.programme.title, course.title);
  assert.equal(consolidated.paymentEligible, true);
});

test("USD-only assessor courses require payment and reject early results", async () => {
  const admin = await prisma.user.findUnique({ where: { email: "admin@test.local" } });
  const account = await prisma.assessorAccount.create({
    data: {
      firstName: "International",
      lastName: "Participant",
      certificateName: "International Participant",
      email: "international-participant@test.local",
      password: "not-used-in-this-test",
      phone: "+12025550123",
      address: "1 Test Avenue",
      city: "Vancouver",
      state: "British Columbia",
      country: "Canada",
      postalCode: "V5K0A1",
      dateOfBirth: new Date("1990-01-01T00:00:00.000Z"),
      applicationTypes: ["TESTING_CALIBRATION"],
    },
  });
  const application = await prisma.assessorApplication.create({
    data: { accountId: account.id, pathway: "ASSESSOR_TRAINING", status: "APPROVED" },
  });
  const course = await prisma.assessorCourse.create({
    data: {
      pathway: "ASSESSOR_TRAINING",
      applicationType: "TESTING_CALIBRATION",
      title: "USD-only assessor course",
      meetingLink: 'https://meeting.example.test/enrolled-only',
      description: "Confirms that an international fee is not treated as a free course.",
      scheduleType: "EXACT",
      startTime: new Date(Date.now() + 48 * 60 * 60 * 1000),
      endTime: new Date(Date.now() + 51 * 60 * 60 * 1000),
      registrationDeadline: new Date(Date.now() + 24 * 60 * 60 * 1000),
      mode: "ONLINE",
      capacity: 25,
      price: 0,
      priceUSD: 75,
      status: "PUBLISHED",
      createdById: admin.id,
    },
  });
  const preRegistration = await prisma.assessorCoursePreRegistration.create({
    data: {
      courseId: course.id,
      accountId: account.id,
      currentOrganizationName: "International Test Organisation",
      designation: "Technical Manager",
      expertiseAreas: ["Testing — Chemical"],
      relevantExperienceYears: 8,
      permanentAddress: "1 Test Avenue, Vancouver",
      state: "British Columbia",
      postalCode: "V5K0A1",
      qualificationStorageKey: "integration-qualification.pdf",
      qualificationOriginalName: "qualification.pdf",
      cvStorageKey: "integration-cv.pdf",
      cvOriginalName: "cv.pdf",
    },
  });

  const reviewed = await assessorProgrammeService.reviewPreRegistration(preRegistration.id, { status: "APPROVED" }, admin.id);
  assert.equal(reviewed.status, "PAYMENT_PENDING");
  assert.equal(await prisma.assessorEnrollment.count({ where: { courseId: course.id, accountId: account.id } }), 0);
  assert.equal((await assessorProgrammeService.availableCourses(account.id)).find(item => item.id === course.id).meetingLink, undefined);
  assert.equal((await assessorProgrammeService.dashboard(account.id)).preRegistrations[0].course.meetingLink, undefined);

  const enrollment = await prisma.assessorEnrollment.create({
    data: { accountId: account.id, applicationId: application.id, courseId: course.id, preRegistrationId: preRegistration.id },
  });
  await assert.rejects(
    assessorProgrammeService.recordResult(enrollment.id, { result: "PASSED", attendanceConfirmed: true }, admin.id),
    /only be recorded after the course has ended/i,
  );
});

test("background jobs are claimed once, completed, redacted, and observable", async () => {
  const queued = await backgroundJobs.enqueue({
    type: "EMAIL",
    payload: { to: "queued@test.local", subject: "Queued", text: "Sensitive body" },
    uniqueKey: "integration-background-job",
  });
  const duplicate = await backgroundJobs.enqueue({
    type: "EMAIL",
    payload: { to: "queued@test.local", subject: "Queued", text: "Sensitive body" },
    uniqueKey: "integration-background-job",
  });
  assert.equal(duplicate.id, queued.id);

  const claimed = await backgroundJobs.claimNext("integration-worker");
  assert.equal(claimed.id, queued.id);
  assert.equal(claimed.status, "PROCESSING");
  assert.equal(claimed.attempts, 1);
  assert.equal(await backgroundJobs.claimNext("other-worker"), null);

  await backgroundJobs.complete(claimed);
  const completed = await prisma.backgroundJob.findUnique({ where: { id: queued.id } });
  assert.equal(completed.status, "COMPLETED");
  assert.deepEqual(completed.payload, { redacted: true });

  await backgroundJobs.heartbeat("integration-worker");
  assert.equal((await healthService.worker()).healthy, true);
});

test('exhausted email retries update the delivery record too', async () => {
  const delivery = await prisma.emailDelivery.create({ data: { recipient: 'retry@test.local', subject: 'Retry test', status: 'QUEUED' } });
  const job = await backgroundJobs.enqueue({ type: 'EMAIL', payload: { deliveryId: delivery.id }, maxAttempts: 1 });
  const claimed = await backgroundJobs.claimNext('retry-test');
  assert.equal(claimed.id, job.id);
  await backgroundJobs.fail(claimed, new Error('Temporary SMTP outage'));
  assert.equal((await prisma.emailDelivery.findUnique({ where: { id: delivery.id } })).status, 'FAILED');
  await prisma.emailDelivery.delete({ where: { id: delivery.id } });
});

test('recovered jobs reject completion and failure from an earlier worker attempt', async () => {
  const queued = await backgroundJobs.enqueue({ type: 'EMAIL', payload: { subject: 'lease test' } });
  const stale = await backgroundJobs.claimNext('lease-worker');
  assert.equal(stale.id, queued.id);
  await prisma.backgroundJob.update({ where: { id: queued.id }, data: { lockedAt: new Date(Date.now() - 11 * 60_000) } });
  assert.equal((await backgroundJobs.recoverStaleJobs()).count, 1);
  const current = await backgroundJobs.claimNext('lease-worker');
  assert.equal(current.attempts, 2);
  assert.equal((await backgroundJobs.complete(stale)).count, 0);
  assert.equal((await backgroundJobs.fail(stale, new Error('old error'))).count, 0);
  assert.equal((await backgroundJobs.renewLease(stale)).count, 0);
  assert.equal((await backgroundJobs.renewLease(current)).count, 1);
  assert.equal((await backgroundJobs.complete(current)).count, 1);
});

test('certificate batches preserve per-record outcomes and idempotent requests', async () => {
  const batch = require('../../src/services/certificateBatch.service');
  const admin = await prisma.user.findUnique({ where: { email: 'admin@test.local' } });
  const certificate = await prisma.certificate.findFirst({ where: { status: 'VALID' } });
  const body = { kind: 'GENERAL_ISSUE', ids: [certificate.applicationId, 2147483647], requestKey: 'integration-certificate-batch-1' };
  const queued = await batch.start(body, admin);
  assert.equal((await batch.start(body, admin)).id, queued.id);
  await assert.rejects(batch.get(queued.id, { id: -1 }), /not found/);
  const claimed = await backgroundJobs.claimNext('certificate-worker');
  assert.equal(claimed.id, queued.id);
  await batch.processBatch(claimed);
  await backgroundJobs.complete(claimed);
  const completed = await batch.get(queued.id, admin);
  assert.equal(completed.status, 'COMPLETED');
  assert.equal(completed.result.items.length, 2);
  assert.equal(completed.result.items.find(item => item.id === 2147483647).status, 'FAILED');
  assert.equal(completed.payload, undefined);
});

test('account directory searches and paginates without exposing authentication secrets', async () => {
  const directory = require('../../src/services/user.service').getAccountDirectory;
  const result = await directory({ section: 'admins', search: 'Operations Admin', page: '9999' });
  assert.equal(result.page, 1);
  assert.equal(result.users.length, 1);
  assert.equal(result.users[0].email, 'admin@test.local');
  assert.equal(result.users[0].password, undefined);
  assert.equal(result.users[0].totpCredential, undefined);
  assert.ok(result.counts.admins >= 2);
  assert.equal((await directory({ section: 'admins', search: 'not-present', page: 'bad' })).total, 0);
});

test('authenticator enrollment and recovery challenges cannot be replayed concurrently', async () => {
  const crypto = require('node:crypto');
  const user = await prisma.user.create({ data: { firstName: 'Security', lastName: 'Admin', email: 'security-admin@test.local', password: await bcrypt.hash('StrongPass123!', 4), role: 'ADMIN' } });
  const token = await authSecurity.stepToken(user, 'TOTP_ENROLL');
  const { manualKey } = await authSecurity.beginTotpEnrollment(token);
  let bits = '';
  for (const char of manualKey) bits += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(char).toString(2).padStart(5, '0');
  const bytes = Buffer.from(bits.match(/.{8}/g).map(value => parseInt(value, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = crypto.createHmac('sha1', bytes).update(counter).digest();
  const code = String((digest.readUInt32BE(digest[19] & 15) & 0x7fffffff) % 1_000_000).padStart(6, '0');
  const { recoveryCodes } = await authSecurity.completeTotpEnrollment(token, code);
  await assert.rejects(authSecurity.beginTotpEnrollment(token), /already used/);
  await assert.rejects(authSecurity.completeTotpEnrollment(token, code), /already used/);
  const secondEnrollment = await authSecurity.stepToken(user, 'TOTP_ENROLL');
  await assert.rejects(authSecurity.beginTotpEnrollment(secondEnrollment), /already enrolled/);
  const loginTokens = await Promise.all([authSecurity.stepToken(user, 'TOTP_AUTH'), authSecurity.stepToken(user, 'TOTP_AUTH')]);
  const attempts = await Promise.allSettled(loginTokens.map(value => authSecurity.verifyTotpLogin(value, recoveryCodes[0])));
  assert.equal(attempts.filter(item => item.status === 'fulfilled').length, 1);
  const consumed = loginTokens[attempts.findIndex(item => item.status === 'fulfilled')];
  await assert.rejects(authSecurity.verifyTotpLogin(consumed, recoveryCodes[1]), /already used/);
  await authSecurity.changePassword(user.id, 'StrongPass123!', 'ReplacementPass123!');
  const unused = loginTokens[attempts.findIndex(item => item.status === 'rejected')];
  await assert.rejects(authSecurity.verifyTotpLogin(unused, recoveryCodes[1]), /already used/);
});

test('email OTP is single-use, expiring, bounded and cannot unlock privileged roles', async () => {
  const user = await prisma.user.create({ data: { firstName: 'OTP', lastName: 'Person', email: 'otp-login@test.local', password: await bcrypt.hash('StrongPass123!', 4), role: 'USER' } });
  const row = await seedOtp(user.email);
  for (let index = 0; index < 5; index++) await assert.rejects(emailOtp.verify(row.id, '000000', 'USER'));
  assert.equal((await prisma.emailLoginChallenge.findUnique({ where: { id: row.id } })).attempts, 5);
  await assert.rejects(emailOtp.verify(row.id, '246810', 'USER'));
  const expired = await seedOtp(user.email, 'USER', '246810', new Date(Date.now() - 1000));
  await assert.rejects(emailOtp.verify(expired.id, '246810', 'USER'));
  const valid = await seedOtp(user.email);
  const results = await Promise.allSettled([emailOtp.verify(valid.id, '246810', 'USER'), emailOtp.verify(valid.id, '246810', 'USER')]);
  assert.equal(results.filter(item => item.status === 'fulfilled').length, 1);
  const proof = results.find(item => item.status === 'fulfilled').value;
  const token = await authService.createLoginSession(user, {}, 'USER', null, proof);
  await assert.rejects(authService.createLoginSession(user, {}, 'USER', null, proof), /already been used/);
  const cookie = `iqas_token=${token}`;
  assert.equal((await request('/api/v1/auth/me', { cookie })).status, 200);
  await prisma.userRoleGrant.create({ data: { userId: user.id, role: 'TRAINER' } });
  const switched = await request('/api/v1/auth/switch-role', { cookie, method: 'POST', body: { role: 'TRAINER' } });
  assert.equal(switched.status, 403);
  assert.equal((await request('/api/v1/auth/password/change', { cookie, method: 'POST', body: { currentPassword: 'StrongPass123!', newPassword: 'SomethingElse123!' } })).status, 403);
  const privileged = await seedOtp('admin@test.local');
  await assert.rejects(emailOtp.verify(privileged.id, '246810', 'USER'));
  const assessorPasswordLogin = await request('/api/assessor-programme/login', { method: 'POST', body: { email: user.email, password: 'StrongPass123!' } });
  assert.equal(assessorPasswordLogin.status, 400);
});

test('OTP replacement requests preserve a valid code and cannot reset its guessing budget', async () => {
  const user = await prisma.user.create({ data: { firstName: 'Resend', lastName: 'Person', email: 'otp-resend@test.local', password: 'unusable', role: 'USER' } });
  const previous = await seedOtp(user.email);
  await prisma.emailLoginChallenge.update({ where: { id: previous.id }, data: { createdAt: new Date(Date.now() - 61000) } });
  await emailOtp.request(user.email, 'USER');
  assert.equal((await prisma.emailLoginChallenge.findUnique({ where: { id: previous.id } })).usedAt, null);
  const count = await prisma.emailLoginChallenge.count({ where: { email: user.email } });
  await emailOtp.request(user.email, 'USER');
  assert.equal(await prisma.emailLoginChallenge.count({ where: { email: user.email } }), count);
  const response = await request('/api/v1/auth/email-otp/verify', { method: 'POST', body: { email: user.email, challengeId: previous.id, code: '246810', purpose: 'USER' } });
  assert.equal(response.status, 200, JSON.stringify(response.data));
  assert.ok(response.cookie);
  assert.equal(response.data.data.user.email, user.email);
  const exhausted = await seedOtp(user.email);
  await prisma.emailLoginChallenge.update({ where: { id: exhausted.id }, data: { attempts: 5, createdAt: new Date(Date.now() - 61000) } });
  await emailOtp.request(user.email, 'USER');
  assert.equal((await prisma.emailLoginChallenge.findUnique({ where: { id: exhausted.id } })).attempts, 5);
  await assert.rejects(emailOtp.verify(exhausted.id, '246810', 'USER'));
});

test('assessor email login verifies ownership without changing eligibility and preserves trainer password', async () => {
  const user = await prisma.user.create({ data: { firstName: 'OTP', lastName: 'Assessor', email: 'otp-assessor@test.local', password: await bcrypt.hash('TrainerPassword123!', 4), role: 'TRAINER', isVerified: true, emailVerifiedAt: new Date() } });
  const proof = await otpProof(user.email, 'REGISTER_ASSESSOR');
  const account = await assessorProgrammeService.register({ firstName: 'OTP', lastName: 'Assessor', email: user.email, emailProof: proof, phone: '+919876543210', address: '1 Road', city: 'Delhi', state: 'Delhi', country: 'India', postalCode: '110001', dateOfBirth: '1990-01-01', applicationTypes: ['MEDICAL_TESTING'], pathway: 'INDUCTION' });
  assert.equal((await prisma.user.findUnique({ where: { id: user.id } })).password, user.password);
  const initialStatus = account.applications[0].status;
  const row = await seedOtp(user.email, 'ASSESSOR');
  const response = await request('/api/v1/auth/email-otp/verify', { method: 'POST', body: { email: user.email, challengeId: row.id, code: '246810', purpose: 'ASSESSOR' } });
  assert.equal(response.status, 200, JSON.stringify(response.data));
  assert.ok(response.cookie.startsWith('iqas_assessor_token='));
  assert.equal(response.data.data.account.applications[0].status, initialStatus);
  assert.equal(response.data.data.account.password, undefined);
  assert.equal(response.data.data.account.user, undefined);
  assert.equal((await request('/api/assessor-programme/me', { cookie: response.cookie })).status, 200);
  await assert.rejects(require('../../src/services/participantSupport.service').target(user.id), /only available/);
});

test('support access is TOTP protected, audited, read-only, session-bound and expires', async () => {
  const user = await prisma.user.findUnique({ where: { email: 'otp-resend@test.local' } });
  const admin = await prisma.user.create({ data: { firstName: 'Support', lastName: 'Admin', email: 'support-admin@test.local', password: await bcrypt.hash('StrongPass123!', 4), role: 'ADMIN' } });
  const adminToken = await authService.createLoginSession(admin);
  const cookie = `iqas_token=${adminToken}`;
  const base = `/api/v1/auth/support/users/${user.id}`;
  assert.equal((await request(`${base}/start`, { method: 'POST', cookie, body: { portal: 'USER', reason: 'Investigating login difficulty', code: '000000' } })).status, 403);
  const crypto = require('node:crypto');
  const enrollment = await authSecurity.stepToken(admin, 'TOTP_ENROLL');
  const { manualKey } = await authSecurity.beginTotpEnrollment(enrollment);
  let bits = '';
  for (const char of manualKey) bits += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(char).toString(2).padStart(5, '0');
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const hmac = crypto.createHmac('sha1', Buffer.from(bits.match(/.{8}/g).map(value => parseInt(value, 2)))).update(counter).digest();
  const code = String((hmac.readUInt32BE(hmac[19] & 15) & 0x7fffffff) % 1000000).padStart(6, '0');
  await authSecurity.completeTotpEnrollment(enrollment, code);
  await prisma.totpCredential.update({ where: { userId: admin.id }, data: { lastUsedStep: null } });
  const started = await request(`${base}/start`, { method: 'POST', cookie, body: { portal: 'USER', reason: 'Investigating login difficulty', code } });
  assert.equal(started.status, 200, JSON.stringify(started.data));
  const path = `/api/v1/auth/support/sessions/${started.data.data.id}`;
  const snapshot = await request(path, { cookie });
  assert.equal(snapshot.status, 200, JSON.stringify(snapshot.data));
  assert.equal(snapshot.data.data.email, user.email);
  assert.equal(snapshot.data.data.password, undefined);
  assert.equal((await request(path, { cookie, method: 'PATCH', body: { email: 'changed@test.local' } })).status, 404);
  const otherAdminCookie = await login('admin@test.local', 'StrongPass123!', 'ADMIN');
  assert.equal((await request(path, { cookie: otherAdminCookie })).status, 403);
  assert.equal((await request(`${base}/deliveries`, { cookie: await login(user.email) })).status, 403);
  const delivery = await request(`${base}/deliveries`, { cookie });
  assert.equal(delivery.status, 200);
  assert.ok(!JSON.stringify(delivery.data).includes('codeHash'));
  assert.equal((await request(`${path}/end`, { method: 'POST', cookie })).status, 200);
  assert.equal((await request(path, { cookie })).status, 403);
  await prisma.participantSupportSession.update({ where: { id: started.data.data.id }, data: { endedAt: null, expiresAt: new Date(Date.now() - 1000) } });
  assert.equal((await request(path, { cookie })).status, 403);
  const logs = await prisma.auditLog.findMany({ where: { entityId: started.data.data.id } });
  assert.deepEqual(logs.map(item => item.action).sort(), ['SUPPORT_ENDED', 'SUPPORT_STARTED', 'SUPPORT_VIEWED']);
});

test('password changes revoke both general and linked assessor portal sessions', async () => {
  const user = await prisma.user.create({ data: { firstName: 'Linked', lastName: 'Person', email: 'linked-session@test.local', password: await bcrypt.hash('StrongPass123!', 4), role: 'USER' } });
  const account = await prisma.assessorAccount.create({ data: { userId: user.id, firstName: 'Linked', lastName: 'Person', certificateName: 'Linked Person', email: user.email, password: user.password, phone: '+919876543210', address: '1 Test Road', city: 'Delhi', state: 'Delhi', country: 'India', postalCode: '110001', dateOfBirth: new Date('1990-01-01'), applicationTypes: ['TESTING_CALIBRATION'] } });
  const generalToken = await authService.createLoginSession(user, {}, 'USER', null, await otpProof(user.email, 'USER'));
  const session = await prisma.assessorAuthSession.create({ data: { accountId: account.id, expiresAt: new Date(Date.now() + 3600_000) } });
  await authSecurity.changePassword(user.id, 'StrongPass123!', 'ReplacementPass123!');
  assert.ok((await prisma.assessorAuthSession.findUnique({ where: { id: session.id } })).revokedAt);
  assert.equal((await request('/api/v1/users/me/profile', { cookie: `iqas_token=${generalToken}` })).status, 401);
});

test('certificate upload requires an exact revision and preview; issue rechecks feedback', async () => {
  const certificates = require('../../src/services/assessorCertificate.service');
  const storage = require('../../src/utils/certificateStorage');
  const fs = require('node:fs/promises');
  const { PDFDocument } = require('pdf-lib');
  const actor = await prisma.user.findUnique({ where: { email: 'admin@test.local' } });
  const account = await prisma.assessorAccount.findUnique({ where: { email: 'international-participant@test.local' } });
  const enrollment = await prisma.assessorEnrollment.findFirst({ where: { accountId: account.id } });
  await prisma.assessorEnrollment.update({ where: { id: enrollment.id }, data: { status: 'PROMOTED', feedbackRequired: false } });
  const details = await certificates.courseDetails(enrollment.courseId);
  await certificates.saveCourseDetails(enrollment.courseId, details.details);
  await certificates.approveCourseDetails(enrollment.courseId, actor);
  const [certificate] = await certificates.generate([enrollment.id], actor);
  const keys = [certificate.unsignedStorageKey];
  try {
    const document = await PDFDocument.load(await fs.readFile(storage.resolveAssessorCertificate(certificate.unsignedStorageKey)), { updateMetadata: false });
    // Simulate external PDF processing; this test does not assert DSC validity.
    document.setKeywords(['externally processed test copy']);
    const buffer = Buffer.from(await document.save());
    const uploaded = { originalname: `${certificate.certificateNumber}-R1-SIGNED.pdf`, buffer };
    assert.equal((await certificates.upload([{ ...uploaded, originalname: `${certificate.certificateNumber}-R2-SIGNED.pdf` }], actor, { preview: true }))[0].matched, false);
    await assert.rejects(certificates.upload([uploaded], actor), /independently checked/i);
    const preview = await certificates.upload([uploaded], actor, { preview: true });
    assert.equal(preview[0].matched, true);
    assert.equal((await prisma.assessorCertificate.findUnique({ where: { id: certificate.id } })).status, 'GENERATED');
    await assert.rejects(certificates.upload([uploaded], actor, { confirmations: preview }), /independently checked/i);
    await certificates.upload([uploaded], actor, { confirmations: preview.map(item => ({ ...item, signatureReviewed: true })) });
    keys.push((await prisma.assessorCertificate.findUnique({ where: { id: certificate.id } })).signedStorageKey);
    await prisma.assessorEnrollment.update({ where: { id: enrollment.id }, data: { feedbackRequired: true } });
    await assert.rejects(certificates.issue([certificate.id], actor), /results and feedback/i);
    await prisma.assessorEnrollment.update({ where: { id: enrollment.id }, data: { feedbackRequired: false } });
    assert.equal(await certificates.issue([certificate.id], actor), 1);
  } finally {
    await prisma.assessorCertificate.delete({ where: { id: certificate.id } });
    await Promise.all(keys.filter(Boolean).map(storage.removeAssessorCertificate));
  }
});

test('encrypted database and file bundles restore into an isolated database', async () => {
  const fs = require('node:fs/promises');
  const path = require('node:path');
  const os = require('node:os');
  const crypto = require('node:crypto');
  const { PrismaClient } = require('@prisma/client');
  const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'iqas-restore-drill-'));
  const restoreName = `${testDatabase}_restore_${process.pid}`;
  const restoredUrl = new URL(testDatabaseUrl);
  restoredUrl.pathname = `/${restoreName}`;
  const pgEnv = { ...process.env, PGHOST: developmentUrl.hostname, PGPORT: developmentUrl.port || '5432', PGUSER: decodeURIComponent(developmentUrl.username), PGPASSWORD: decodeURIComponent(developmentUrl.password), PGDATABASE: testDatabase };
  const run = (command, args, env = pgEnv) => {
    const result = spawnSync(command, args, { env, encoding: 'utf8' });
    assert.equal(result.status, 0, `${command}: ${result.stderr}`);
    return result.stdout;
  };
  let created = false;
  let restored;
  try {
    const privateRoot = path.join(temporary, 'private-storage');
    const uploads = path.join(temporary, 'uploads');
    const output = path.join(temporary, 'backups');
    const extracted = path.join(temporary, 'extracted');
    for (const directory of [privateRoot, uploads, output, extracted]) await fs.mkdir(directory);
    const sample = Buffer.from('Sample signed file bytes; must survive backup exactly.');
    await fs.writeFile(path.join(privateRoot, 'signed-record.pdf'), sample);
    await fs.writeFile(path.join(uploads, 'legacy-image.webp'), Buffer.from('RIFF0000WEBP'));
    const backupEnv = { ...pgEnv, DATABASE_URL: testDatabaseUrl, PRIVATE_STORAGE_ROOT: privateRoot, BACKUP_LEGACY_UPLOADS_ROOT: uploads, BACKUP_OUTPUT_DIR: output, BACKUP_MAINTENANCE_CONFIRMED: 'yes', BACKUP_ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex') };
    run(process.execPath, [path.resolve(__dirname, '../../scripts/backup-portal.js')], backupEnv);
    const [filename] = await fs.readdir(output);
    const archive = path.join(temporary, 'restored.tar.gz');
    run(process.execPath, [path.resolve(__dirname, '../../scripts/decrypt-backup.js'), path.join(output, filename), archive], backupEnv);
    run('tar', ['-xzf', archive, '-C', extracted]);
    assert.deepEqual(await fs.readFile(path.join(extracted, 'private-storage/signed-record.pdf')), sample);
    assert.deepEqual(await fs.readFile(path.join(extracted, 'uploads/legacy-image.webp')), Buffer.from('RIFF0000WEBP'));
    run('createdb', [restoreName]);
    created = true;
    run('pg_restore', ['--no-owner', '--exit-on-error', '-d', restoreName, path.join(extracted, 'database.dump')]);
    restored = new PrismaClient({ datasources: { db: { url: restoredUrl.toString() } } });
    assert.equal(await restored.user.count(), await prisma.user.count());
    assert.equal(await restored.certificate.count(), await prisma.certificate.count());
    assert.equal(await restored.assessorEnrollment.count(), await prisma.assessorEnrollment.count());
  } finally {
    await restored?.$disconnect();
    if (created) run('dropdb', [restoreName]);
    await fs.rm(temporary, { recursive: true, force: true });
  }
});

const managedAdminFixture = async (email, role = 'ADMIN') => {
  const admin = await prisma.user.create({ data: { firstName: 'Managed', lastName: 'Operator', email, role, password: await bcrypt.hash('StrongPass123!', 4) } });
  const token = await authService.createLoginSession(admin);
  const enrollment = await authSecurity.stepToken(admin, 'TOTP_ENROLL');
  const { manualKey } = await authSecurity.beginTotpEnrollment(enrollment);
  let bits = '';
  for (const char of manualKey) bits += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(char).toString(2).padStart(5, '0');
  const secret = Buffer.from(bits.match(/.{8}/g).map(value => parseInt(value, 2)));
  const currentCode = () => {
    const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
    const digest = require('node:crypto').createHmac('sha1', secret).update(counter).digest();
    return String((digest.readUInt32BE(digest[19] & 15) & 0x7fffffff) % 1000000).padStart(6, '0');
  };
  await authSecurity.completeTotpEnrollment(enrollment, currentCode());
  return { admin, cookie: `iqas_token=${token}`, code: async () => {
    // Test-only: allow independent step-up scenarios without waiting 30 seconds.
    await prisma.totpCredential.update({ where: { userId: admin.id }, data: { lastUsedStep: null } });
    return currentCode();
  } };
};
const managedDetails = { firstName: 'Managed', lastName: 'Participant', phone: '9876543210', country: 'IN', state: 'Delhi', addressCountry: 'India', accountType: 'INDIVIDUAL', addressLine: '1 Test Road', city: 'Delhi', postalCode: '110001', managementContact: 'Owner, +919876543210', managementReason: 'Owner requires telephone assistance', managementConsent: 'Owner agreed by phone on 10 November 2026' };

test('managed accounts require TOTP, retain unverified email, protect delegation and complete owner handover', async () => {
  const staff = await managedAdminFixture('managed-admin@test.local');
  const root = '/api/v1/managed-accounts';
  const payload = { ...managedDetails, email: 'managed-owner@test.local' };
  assert.equal((await request(root, { method: 'POST', cookie: staff.cookie, body: { ...payload, code: 'bad' } })).status, 401);
  const created = await request(root, { method: 'POST', cookie: staff.cookie, body: { ...payload, code: await staff.code() } });
  assert.equal(created.status, 200, JSON.stringify(created.data));
  const id = created.data.data.id;
  const owner = await prisma.user.findUnique({ where: { id } });
  assert.equal(owner.managementMode, 'ADMIN_MANAGED');
  assert.equal(owner.managedById, staff.admin.id);
  assert.equal(owner.emailVerifiedAt, null);
  assert.equal(owner.isVerified, false);
  assert.equal(await emailOtp.eligible(prisma, owner.email, 'USER'), false);
  assert.equal(await emailOtp.eligible(prisma, owner.email, 'REGISTER_ASSESSOR'), false);
  assert.equal((await request(`${root}/${id}`, { cookie: staff.cookie })).status, 403);
  const start = await request(`${root}/${id}/start`, { method: 'POST', cookie: staff.cookie, body: { code: await staff.code() } });
  assert.equal(start.status, 200, JSON.stringify(start.data));
  const managedGrant = start.data.data.id;
  const options = { cookie: staff.cookie, managedGrant };
  assert.equal((await request(`${root}/${id}`, options)).status, 200);
  const other = await login('admin@test.local', '', 'ADMIN');
  assert.equal((await request(`${root}/${id}`, { cookie: other, managedGrant })).status, 403);
  assert.equal((await request(`${root}/${id + 999}`, options)).status, 403);
  assert.equal((await request(`${root}/${id}/actions/register`, { ...options, method: 'POST', body: { trainingId: 1, memberIds: 'invalid' } })).status, 400);
  assert.equal(await emailOtp.eligible(prisma, owner.email, 'MANAGED_HANDOVER'), false);
  const approval = await request(`${root}/${id}/actions/request-handover`, { ...options, method: 'POST', body: {} });
  assert.equal(approval.status, 200, JSON.stringify(approval.data));
  assert.equal((await request(`${root}/handover`, { method: 'POST', body: { email: owner.email, emailProof: 'fake' } })).status, 401);
  const proof = await otpProof(owner.email, 'MANAGED_HANDOVER');
  const completed = await request(`${root}/handover`, { method: 'POST', body: { email: owner.email, emailProof: proof } });
  assert.equal(completed.status, 200, JSON.stringify(completed.data));
  assert.equal((await request(`${root}/${id}`, options)).status, 403);
  assert.equal((await prisma.user.findUnique({ where: { id } })).managementMode, 'SELF');
  assert.equal(await emailOtp.eligible(prisma, owner.email, 'USER'), true);
  assert.equal((await request(`${root}/handover`, { method: 'POST', body: { email: owner.email, emailProof: proof } })).status, 409);
  const events = await prisma.auditLog.findMany({ where: { targetUserId: id, action: 'MANAGED_ACCOUNT_ACTION' } });
  assert.ok(events.some(event => event.reason === 'ACCOUNT_CREATED' && event.actorId === staff.admin.id));
  assert.ok(events.some(event => event.reason === 'OWNER_ACCEPTED_HANDOVER' && event.actorId === id));
});

test('managed organisation enrollment attributes payment uploads and prevents self approval', async () => {
  const staff = await managedAdminFixture('managed-org-admin@test.local');
  const root = '/api/v1/managed-accounts';
  const created = await request(root, { method: 'POST', cookie: staff.cookie, body: { ...managedDetails, email: 'managed-org@test.local', accountType: 'ORGANISATION', organizationName: 'Managed Laboratory', code: await staff.code() } });
  assert.equal(created.status, 200, JSON.stringify(created.data));
  const id = created.data.data.id;
  const started = await request(`${root}/${id}/start`, { method: 'POST', cookie: staff.cookie, body: { code: await staff.code() } });
  const options = { cookie: staff.cookie, managedGrant: started.data.data.id, method: 'POST' };
  const member = await request(`${root}/${id}/actions/member`, { ...options, body: { fullName: 'Lab Participant', email: 'lab-member@test.local' } });
  assert.equal(member.status, 200, JSON.stringify(member.data));
  const training = await require('../../src/services/training.service').createTraining(trainingPayload('Managed paid training', 20), staff.admin);
  const form = new FormData();
  for (const [key, value] of Object.entries({ trainingId: training.id, memberIds: JSON.stringify([member.data.data.id]), paymentMethod: 'UPI', currency: 'INR', transactionId: 'MANAGED-RECEIPT' })) form.append(key, value);
  form.append('screenshot', new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: 'image/png' }), 'managed-payment.png');
  const paid = await request(`${root}/${id}/actions/register-payment`, { ...options, form });
  assert.equal(paid.status, 200, JSON.stringify(paid.data));
  const payment = paid.data.data;
  testUploads.push(payment.screenshotUrl);
  assert.equal(payment.submittedByAdminId, staff.admin.id);
  assert.equal(payment.application.userId, id);
  assert.equal(payment.status, 'PENDING');
  await assert.rejects(require('../../src/services/payment.service').approvePayment(payment.id, Number(payment.amount), staff.admin, {}, 'Normal approval'), /Another administrator/);
  const reviewer = await prisma.user.findUnique({ where: { email: 'admin@test.local' } });
  await require('../../src/services/payment.service').approvePayment(payment.id, Number(payment.amount), reviewer, {}, 'Bank receipt verified');
  assert.equal((await prisma.application.findUnique({ where: { id: payment.applicationId } })).status, 'APPROVED');
  await prisma.managedAccessSession.update({ where: { id: options.managedGrant }, data: { expiresAt: new Date(Date.now() - 1000) } });
  assert.equal((await request(`${root}/${id}/actions/member`, { ...options, body: { fullName: 'Not authorised' } })).status, 403);
});

test('managed programme accounts still require eligibility and course reviews; free induction completes only after review', async () => {
  const staff = await managedAdminFixture('managed-programme-admin@test.local');
  const reviewer = await prisma.user.findUnique({ where: { email: 'admin@test.local' } });
  const root = '/api/v1/managed-accounts';
  for (const pathway of ['ASSESSOR_TRAINING', 'INDUCTION']) {
    const email = `managed-${pathway.toLowerCase()}@test.local`;
    const created = await request(root, { method: 'POST', cookie: staff.cookie, body: { ...managedDetails, email, code: await staff.code() } });
    assert.equal(created.status, 200, JSON.stringify(created.data));
    const id = created.data.data.id;
    const started = await request(`${root}/${id}/start`, { method: 'POST', cookie: staff.cookie, body: { code: await staff.code() } });
    const options = { cookie: staff.cookie, managedGrant: started.data.data.id, method: 'POST' };
    const enrolled = await request(`${root}/${id}/actions/programme-account`, { ...options, body: { ...managedDetails, address: '1 Test Road', country: 'India', dateOfBirth: '1990-01-01', applicationTypes: ['TESTING_CALIBRATION'], pathway, email: 'ignored-injected@test.local' } });
    assert.equal(enrolled.status, 200, JSON.stringify(enrolled.data));
    const account = enrolled.data.data;
    assert.equal(account.email, email);
    assert.equal(account.emailVerifiedAt, null);
    assert.equal(account.applications[0].status, 'PENDING_REVIEW');
    const course = await prisma.assessorCourse.create({ data: { pathway, applicationType: 'TESTING_CALIBRATION', title: `Managed ${pathway}`, description: 'Managed account workflow', scheduleType: 'TO_BE_ANNOUNCED', mode: 'ONLINE', capacity: 25, price: pathway === 'INDUCTION' ? 0 : 100, status: 'PUBLISHED', createdById: staff.admin.id } });
    const fields = { courseId: String(course.id), currentOrganizationName: 'Test lab', designation: 'Manager', relevantExperienceYears: '10', expertiseAreas: JSON.stringify(['Testing — Chemical']), permanentAddress: '1 Test Road', state: 'Delhi', postalCode: '110001' };
    assert.equal((await request(`${root}/${id}/actions/pre-registration`, { ...options, body: fields })).status, 403);
    await assessorProgrammeService.review(account.applications[0].id, { status: 'APPROVED' }, reviewer.id);
    const form = new FormData();
    for (const [key, value] of Object.entries(fields)) form.append(key, value);
    for (const kind of ['qualification', 'cv']) form.append(kind, new Blob([Buffer.from('%PDF-1.4\n%%EOF')], { type: 'application/pdf' }), `${kind}.pdf`);
    const pre = await request(`${root}/${id}/actions/pre-registration`, { ...options, form });
    assert.equal(pre.status, 200, JSON.stringify(pre.data));
    assert.equal(pre.data.data.status, 'SUBMITTED');
    assert.equal(await prisma.assessorEnrollment.count({ where: { courseId: course.id, accountId: account.id } }), 0);
    await assessorProgrammeService.reviewPreRegistration(pre.data.data.id, { status: 'APPROVED' }, reviewer.id);
    if (pathway === 'ASSESSOR_TRAINING') {
      const proof = new FormData();
      for (const [key, value] of Object.entries({ preRegistrationId: pre.data.data.id, currency: 'INR', paymentMethod: 'NET_BANKING', transactionId: 'MANAGED-PROGRAMME' })) proof.append(key, value);
      proof.append('screenshot', new Blob([Buffer.from('%PDF-1.4\n%%EOF')], { type: 'application/pdf' }), 'receipt.pdf');
      const payment = await request(`${root}/${id}/actions/programme-payment`, { ...options, form: proof });
      assert.equal(payment.status, 200, JSON.stringify(payment.data));
      const submission = await prisma.assessorPaymentSubmission.findFirst({ where: { preRegistrationId: pre.data.data.id } });
      assert.equal(submission.submittedByAdminId, staff.admin.id);
      await assert.rejects(assessorProgrammeService.reviewAssessorPayment(pre.data.data.id, { status: 'SUCCESS', receivedAmount: 100 }, staff.admin.id), /Another administrator/);
      await assessorProgrammeService.reviewAssessorPayment(pre.data.data.id, { status: 'SUCCESS', receivedAmount: 100 }, reviewer.id);
      await require('../../src/utils/certificateStorage').removeAssessorDocument(submission.proofStorageKey);
    }
    assert.equal(await prisma.assessorEnrollment.count({ where: { courseId: course.id, accountId: account.id } }), 1);
    for (const key of ['qualificationStorageKey', 'cvStorageKey']) await require('../../src/utils/certificateStorage').removeAssessorDocument(pre.data.data[key]);
  }
});

test('conversion revokes participant access, blocks privileged targets and reassignment invalidates management grants', async () => {
  const staff = await managedAdminFixture('managed-super@test.local', 'SUPER_ADMIN');
  const root = '/api/v1/managed-accounts';
  const owner = await prisma.user.findUnique({ where: { email: 'managed-owner@test.local' } });
  const participantCookie = await login(owner.email);
  const converted = await request(`${root}/${owner.id}/convert`, { method: 'POST', cookie: staff.cookie, body: { ...managedDetails, code: await staff.code() } });
  assert.equal(converted.status, 200, JSON.stringify(converted.data));
  assert.equal(converted.data.data.pendingApproval, true);
  assert.equal((await request('/api/v1/auth/me', { cookie: participantCookie })).status, 200);
  const pending = (await request(`${root}/${owner.id}/conversion`, { cookie: staff.cookie })).data.data;
  const selfApprove = await request(`${root}/${owner.id}/conversion/approve`, { method: 'POST', cookie: staff.cookie, body: { requestId: pending.id, evidence: 'Owner consent independently verified by phone', code: await staff.code() } });
  assert.equal(selfApprove.status, 403);
  const reviewer = await managedAdminFixture('conversion-reviewer@test.local', 'SUPER_ADMIN');
  const approved = await request(`${root}/${owner.id}/conversion/approve`, { method: 'POST', cookie: reviewer.cookie, body: { requestId: pending.id, evidence: 'Owner consent independently verified by phone', code: await reviewer.code() } });
  assert.equal(approved.status, 200, JSON.stringify(approved.data));
  assert.equal((await request('/api/v1/auth/me', { cookie: participantCookie })).status, 401);
  const forbidden = await request(`${root}/${staff.admin.id}/convert`, { method: 'POST', cookie: staff.cookie, body: { ...managedDetails, code: await staff.code() } });
  assert.equal(forbidden.status, 403);
  await assert.rejects(require('../../src/services/user.service').updateUserRoles(owner.id, ['TRAINER'], staff.admin, {}, 'Grant trainer access'), /Hand over this managed account/);
  const start = await request(`${root}/${owner.id}/start`, { method: 'POST', cookie: staff.cookie, body: { code: await staff.code() } });
  const options = { cookie: staff.cookie, managedGrant: start.data.data.id };
  const training = await require('../../src/services/training.service').createTraining(trainingPayload('Managed exception training', 21), staff.admin);
  const proof = new FormData();
  for (const [key, value] of Object.entries({ trainingId: training.id, paymentMethod: 'UPI', currency: 'INR', transactionId: 'OVERRIDE-TEST' })) proof.append(key, value);
  proof.append('screenshot', new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: 'image/png' }), 'exception.png');
  const upload = await request(`${root}/${owner.id}/actions/register-payment`, { ...options, method: 'POST', form: proof });
  assert.equal(upload.status, 200, JSON.stringify(upload.data));
  testUploads.push(upload.data.data.screenshotUrl);
  const payment = upload.data.data;
  await assert.rejects(require('../../src/services/payment.service').approvePayment(payment.id, Number(payment.amount), staff.admin, {}, 'Reason alone does not override'), /Another administrator/);
  const exception = await request(`${root}/${owner.id}/actions/review-exception`, { ...options, method: 'POST', body: { paymentReference: `general:${payment.id}`, receivedAmount: payment.amount, reason: 'Independent reviewer unavailable; bank receipt independently confirmed', code: await staff.code() } });
  assert.equal(exception.status, 200, JSON.stringify(exception.data));
  assert.ok(await prisma.auditLog.findFirst({ where: { reason: 'SELF_REVIEW_EXCEPTION', targetUserId: owner.id } }));
  const newAdmin = await prisma.user.findUnique({ where: { email: 'admin@test.local' } });
  const reassigned = await request(`${root}/${owner.id}/actions/reassign`, { ...options, method: 'POST', body: { adminId: newAdmin.id } });
  assert.equal(reassigned.status, 200, JSON.stringify(reassigned.data));
  assert.equal((await request(`${root}/${owner.id}`, options)).status, 403);
  assert.equal((await prisma.user.findUnique({ where: { id: owner.id } })).managedById, newAdmin.id);
});

test('assessor payment installments preserve evidence, currency and the agreed fee', async () => {
  const payments = require('../../src/services/assessorPayment.service');
  const account = await prisma.assessorAccount.findUnique({ where: { email: 'international-participant@test.local' } });
  const admin = await prisma.user.findUnique({ where: { email: 'admin@test.local' } });
  const item = await prisma.assessorCoursePreRegistration.findFirst({ where: { accountId: account.id } });
  await prisma.assessorEnrollment.deleteMany({ where: { preRegistrationId: item.id } });
  const file = { originalname: 'receipt.pdf', mimetype: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') };
  const first = await payments.submit(account.id, item.id, { currency: 'USD', paymentMethod: 'NET_BANKING', transactionId: 'first-part' }, file);
  try {
    assert.equal(Number(first.paymentAmount), 75);
    await assert.rejects(payments.submit(account.id, item.id, { currency: 'USD', paymentMethod: 'NET_BANKING', transactionId: 'duplicate' }, file), /already under review/i);
    await payments.review(item.id, { status: 'SUCCESS', receivedAmount: 25 }, admin.id, () => { throw new Error('Partial payment must not enroll'); });
    await prisma.assessorCourse.update({ where: { id: item.courseId }, data: { priceUSD: 200 } });
    await assert.rejects(payments.submit(account.id, item.id, { currency: 'INR', paymentMethod: 'UPI', transactionId: 'wrong-currency' }, file), /original currency/i);
    await payments.submit(account.id, item.id, { currency: 'USD', paymentMethod: 'NET_BANKING', transactionId: 'second-part' }, file);
    const history = await prisma.assessorPaymentSubmission.findMany({ where: { preRegistrationId: item.id }, orderBy: { id: 'asc' } });
    assert.equal(history.length, 2);
    assert.equal(history[0].status, 'SUCCESS');
    assert.equal(Number(history[0].receivedAmount), 25);
    assert.equal(Number(history[1].amount), 50);
    assert.notEqual(history[0].proofStorageKey, history[1].proofStorageKey);
    await assessorProgrammeService.reviewAssessorPayment(item.id, { status: 'SUCCESS', receivedAmount: 50, submissionId: history[1].id }, admin.id);
    assert.equal(await prisma.assessorEnrollment.count({ where: { preRegistrationId: item.id } }), 1);
    assert.equal((await prisma.assessorCoursePreRegistration.findUnique({ where: { id: item.id } })).status, 'REGISTERED');
    await assert.rejects(payments.review(item.id, { status: 'SUCCESS' }, admin.id, () => {}), /no longer awaiting review/i);
  } finally {
    const history = await prisma.assessorPaymentSubmission.findMany({ where: { preRegistrationId: item.id } });
    await Promise.all(history.map(row => require('../../src/utils/certificateStorage').removeAssessorDocument(row.proofStorageKey)));
    await prisma.assessorPaymentSubmission.deleteMany({ where: { preRegistrationId: item.id } });
  }
});

test('TOTP guesses share an account budget across sessions and verification entry points', async () => {
  const staff = await managedAdminFixture('limited-totp@test.local', 'SUPER_ADMIN');
  const credential = await prisma.totpCredential.findUnique({ where: { userId: staff.admin.id } });
  // Enrollment consumed one of the ten attempts. Reject nine invalid inputs.
  for (let i = 0; i < 9; i++) await assert.rejects(authSecurity.verifyTotpCredential(credential, 'not-a-code'), error => error.statusCode === 401);
  const challenge = await authSecurity.stepToken(staff.admin, 'TOTP_AUTH');
  await assert.rejects(authSecurity.verifyTotpLogin(challenge, await staff.code()), error => error.statusCode === 429);
  assert.ok(await prisma.operationalEvent.findFirst({ where: { source: 'SECURITY', message: 'Account verification attempt limit exceeded.' } }));
});

test('legacy email jobs are encrypted or redacted without retaining reset links', async () => {
  const active = await prisma.backgroundJob.create({ data: { type: 'EMAIL', payload: { text: 'old reset SECRET', to: 'test@example.com' } } });
  const terminal = await prisma.backgroundJob.create({ data: { type: 'EMAIL', status: 'FAILED', payload: { text: 'expired SECRET' } } });
  await require('../../src/services/mail.service').protectLegacyJobs();
  const changed = await prisma.backgroundJob.findUnique({ where: { id: active.id } });
  assert.equal(changed.payload.text, undefined);
  assert.equal(emailOtp.unseal(changed.payload.sensitiveContent).text, 'old reset SECRET');
  assert.deepEqual((await prisma.backgroundJob.findUnique({ where: { id: terminal.id } })).payload, { redacted: true });
});

test('invalid trainer invitations are rejected before multipart parsing and tokens share a limit', async () => {
  // A parser would reject this missing-boundary multipart body; invitation
  // validation must instead fail first without loading the body as an upload.
  const response = await fetch(`${baseUrl}/api/v1/trainer-onboarding/invitations/invalid-token/submit`, { method: 'POST', headers: { 'Content-Type': 'multipart/form-data' }, body: 'untrusted upload' });
  assert.equal(response.status, 404);
  const before = await prisma.rateLimitBucket.count();
  await request('/api/v1/trainer-onboarding/invitations/another-invalid-token');
  const afterFirstGet = await prisma.rateLimitBucket.count();
  await request('/api/v1/trainer-onboarding/invitations/yet-another-invalid-token');
  assert.equal(await prisma.rateLimitBucket.count(), afterFirstGet);
  assert.ok(afterFirstGet <= before + 1);
});
