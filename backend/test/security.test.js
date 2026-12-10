const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
process.env.NODE_ENV = "test";

const {
  verifyToken,
  authorizeRoles,
  requireRecentAdminLogin,
} = require("../src/middleware/auth.middleware");
const {
  requirePositiveInteger,
  requireString,
  optionalUrl,
  optionalGstNumber,
} = require("../src/utils/inputValidation");
const { safeTrainingSelect } = require("../src/utils/trainingSelect");
const { sessionLimitFor } = require("../src/services/auth.service");
const {
  requiresLoginChallenge,
  requiresLoginChallengeForPortal,
  recordFailedLogin,
  clearFailedLogins,
  requiresRecoveryChallenge,
  recordFailedRecoveryAction,
  clearFailedRecoveryActions,
} = require("../src/services/turnstile.service");

test("authorizeRoles rejects an authenticated user with the wrong role", () => {
  const middleware = authorizeRoles("ADMIN");
  let receivedError;
  middleware({ user: { role: "USER" } }, {}, (error) => {
    receivedError = error;
  });
  assert.equal(receivedError.statusCode, 403);
});

test("authorizeRoles accepts an administrator", () => {
  const middleware = authorizeRoles("ADMIN");
  let receivedError = "not-called";
  middleware({ user: { role: "ADMIN" } }, {}, (error) => {
    receivedError = error;
  });
  assert.equal(receivedError, undefined);
});

test("administrative authorization accepts a Super Admin", () => {
  const middleware = authorizeRoles("ADMIN", "SUPER_ADMIN");
  let receivedError = "not-called";
  middleware({ user: { role: "SUPER_ADMIN" } }, {}, (error) => {
    receivedError = error;
  });
  assert.equal(receivedError, undefined);
});

test("sensitive administrator actions require a recent login", () => {
  let receivedError;
  requireRecentAdminLogin({ session: { createdAt: new Date(Date.now() - 16 * 60 * 1000) } }, {}, error => { receivedError = error; });
  assert.equal(receivedError.statusCode, 403);
});

test("a recent administrator login can perform sensitive actions", () => {
  let receivedError = "not-called";
  requireRecentAdminLogin({ session: { createdAt: new Date() } }, {}, error => { receivedError = error; });
  assert.equal(receivedError, undefined);
});

test("verifyToken reads and rejects an invalid HTTP-only cookie token", async () => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-secret";
  const token = jwt.sign({ id: 1, role: "ADMIN" }, "different-secret");
  const request = { headers: { cookie: `iqas_token=${encodeURIComponent(token)}` } };
  let receivedError;

  await verifyToken(request, {}, (error) => { receivedError = error; });

  process.env.JWT_SECRET = previousSecret;
  assert.equal(receivedError.statusCode, 401);
});

test("input validators reject unsafe values", () => {
  assert.throws(() => requirePositiveInteger("../1", "ID"), /positive integer/);
  assert.throws(() => requireString(" ", "Name"), /between/);
  assert.throws(() => optionalUrl("javascript:alert(1)", "URL"), /HTTP or HTTPS/);
  assert.equal(optionalGstNumber("27abcde1234f1z5"), "27ABCDE1234F1Z5");
  assert.equal(optionalGstNumber(""), null);
  assert.throws(() => optionalGstNumber("27INVALID"), /valid 15-character/);
});

test("database outages in authentication are not converted to invalid sessions", async () => {
  const prisma = require("../src/db/prisma");
  const assessorAuth = require("../src/middleware/assessorAuth.middleware");
  const errorMiddleware = require("../src/middleware/error.middleware");
  const original = prisma.authSession.findUnique;
  const originalAssessor = prisma.assessorAuthSession.findUnique;
  const oldSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "outage-test-secret";
  const outage = Object.assign(new Error("database unavailable"), { code: "P1001" });
  prisma.authSession.findUnique = prisma.assessorAuthSession.findUnique = async () => { throw outage; };
  try {
    for (const [middleware, name, kind] of [[verifyToken, "iqas_token", undefined], [assessorAuth, "iqas_assessor_token", "ASSESSOR"]]) {
      const token = jwt.sign({ id: 1, sid: "outage-session", kind }, process.env.JWT_SECRET);
      let received;
      await middleware({ headers: { cookie: `${name}=${token}` } }, {}, error => { received = error; });
      assert.equal(received, outage);
      let status;
      let body;
      errorMiddleware(received, {}, { setHeader() {}, status(value) { status = value; return this; }, json(value) { body = value; } }, () => {});
      assert.equal(status, 503);
      assert.match(body.message, /session has not been ended/);
    }
  } finally {
    prisma.authSession.findUnique = original;
    prisma.assessorAuthSession.findUnique = originalAssessor;
    process.env.JWT_SECRET = oldSecret;
  }
});

test("user-facing training selections never include meeting links", () => {
  assert.equal(safeTrainingSelect.meetingLink, undefined);
});

test("session limits protect privileged accounts while supporting organisation teams", () => {
  assert.equal(sessionLimitFor({ role: "ADMIN", accountType: "INDIVIDUAL" }), 1);
  assert.equal(sessionLimitFor({ role: "SUPER_ADMIN", accountType: "INDIVIDUAL" }), 1);
  assert.equal(sessionLimitFor({ role: "TRAINER", accountType: "INDIVIDUAL" }), 1);
  assert.equal(sessionLimitFor({ role: "USER", accountType: "INDIVIDUAL" }), 3);
  assert.equal(sessionLimitFor({ role: "USER", accountType: "ORGANISATION" }), 20);
});

test("Turnstile is requested only after repeated failed logins", async () => {
  const email = `security-${Date.now()}@example.com`;
  const ip = "192.0.2.10";
  assert.equal(await requiresLoginChallenge(email, ip), false);
  await recordFailedLogin(email, ip);
  await recordFailedLogin(email, ip);
  assert.equal(await requiresLoginChallenge(email, ip), false);
  await recordFailedLogin(email, ip);
  assert.equal(await requiresLoginChallenge(email, ip), true);
  await clearFailedLogins(email, ip);
  assert.equal(await requiresLoginChallenge(email, ip), false);
});

test("normal User and Trainer logins do not require Turnstile", async () => {
  assert.equal(await requiresLoginChallengeForPortal("USER", "user@example.com", "192.0.2.20"), false);
  assert.equal(await requiresLoginChallengeForPortal("TRAINER", "trainer@example.com", "192.0.2.20"), false);
  assert.equal(await requiresLoginChallengeForPortal("ADMIN", "admin@example.com", "192.0.2.20"), false);
});

test("Turnstile is required after repeated invalid recovery activity", async () => {
  const token = `recovery-${Date.now()}`;
  const ip = "192.0.2.30";
  assert.equal(await requiresRecoveryChallenge(token, ip), false);
  await recordFailedRecoveryAction(token, ip);
  await recordFailedRecoveryAction(token, ip);
  assert.equal(await requiresRecoveryChallenge(token, ip), false);
  await recordFailedRecoveryAction(token, ip);
  assert.equal(await requiresRecoveryChallenge(token, ip), true);
  await clearFailedRecoveryActions(token, ip);
  assert.equal(await requiresRecoveryChallenge(token, ip), false);
});
