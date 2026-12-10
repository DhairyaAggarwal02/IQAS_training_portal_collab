const ApiError = require("../utils/apiError");
const crypto = require("node:crypto");
const prisma = require("../db/prisma");

const failedLogins = new Map();
const failedRecoveryActions = new Map();
const WINDOW_MS = 15 * 60 * 1000;
const CHALLENGE_AFTER = 3;
const DEVELOPMENT_SECRET_KEY = "1x0000000000000000000000000000000AA";
const useTestMemory = () => process.env.NODE_ENV === "test";
const storedKey = (namespace, value) => crypto.createHash("sha256").update(`${namespace}|${value}`).digest("hex");
const readSharedCount = async (namespace, value) => {
  const record = await prisma.rateLimitBucket.findUnique({ where: { key: storedKey(namespace, value) } });
  return record && record.resetAt > new Date() ? record.count : 0;
};
const incrementSharedCount = async (namespace, value) => {
  const key = storedKey(namespace, value);
  const resetAt = new Date(Date.now() + WINDOW_MS);
  const [record] = await prisma.$queryRaw`
    INSERT INTO "RateLimitBucket" ("key", "count", "resetAt", "updatedAt")
    VALUES (${key}, 1, ${resetAt}, NOW())
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimitBucket"."resetAt" <= NOW() THEN 1 ELSE "RateLimitBucket"."count" + 1 END,
      "resetAt" = CASE WHEN "RateLimitBucket"."resetAt" <= NOW() THEN ${resetAt} ELSE "RateLimitBucket"."resetAt" END,
      "updatedAt" = NOW()
    RETURNING "count"
  `;
  return record.count;
};
const clearSharedCount = (namespace, value) => prisma.rateLimitBucket.deleteMany({ where: { key: storedKey(namespace, value) } });

const keyFor = (email, ipAddress) =>
  `${String(email || "").trim().toLowerCase()}|${String(ipAddress || "")}`;

const prune = (entry) => entry && entry.expiresAt > Date.now() ? entry : null;

const requiresLoginChallenge = async (email, ipAddress) => {
  if (!useTestMemory()) return (await readSharedCount("login-failure", keyFor(email, ipAddress))) >= CHALLENGE_AFTER;
  const entry = prune(failedLogins.get(keyFor(email, ipAddress)));
  return Boolean(entry && entry.count >= CHALLENGE_AFTER);
};

const requiresLoginChallengeForPortal = async (_portal, email, ipAddress) =>
  requiresLoginChallenge(email, ipAddress);

const recoveryKeyFor = (token, ipAddress) =>
  `${String(token || "").slice(0, 32)}|${String(ipAddress || "")}`;

const requiresRecoveryChallenge = async (token, ipAddress) => {
  if (!useTestMemory()) return (await readSharedCount("recovery-failure", recoveryKeyFor(token, ipAddress))) >= CHALLENGE_AFTER;
  const entry = prune(failedRecoveryActions.get(recoveryKeyFor(token, ipAddress)));
  return Boolean(entry && entry.count >= CHALLENGE_AFTER);
};

const recordFailedRecoveryAction = async (token, ipAddress) => {
  const key = recoveryKeyFor(token, ipAddress);
  if (!useTestMemory()) return incrementSharedCount("recovery-failure", key);
  const current = prune(failedRecoveryActions.get(key));
  failedRecoveryActions.set(key, {
    count: (current?.count || 0) + 1,
    expiresAt: Date.now() + WINDOW_MS,
  });
};

const clearFailedRecoveryActions = async (token, ipAddress) => {
  const key = recoveryKeyFor(token, ipAddress);
  if (!useTestMemory()) return clearSharedCount("recovery-failure", key);
  return failedRecoveryActions.delete(key);
};

const recordFailedLogin = async (email, ipAddress) => {
  const key = keyFor(email, ipAddress);
  if (!useTestMemory()) return incrementSharedCount("login-failure", key);
  const current = prune(failedLogins.get(key));
  failedLogins.set(key, {
    count: (current?.count || 0) + 1,
    expiresAt: Date.now() + WINDOW_MS,
  });
};

const clearFailedLogins = async (email, ipAddress) => {
  const key = keyFor(email, ipAddress);
  if (!useTestMemory()) return clearSharedCount("login-failure", key);
  return failedLogins.delete(key);
};

const verifyTurnstile = async (token, ipAddress) => {
  if (process.env.NODE_ENV === "test" && process.env.TURNSTILE_TEST_BYPASS === "true") return true;
  const secret = process.env.TURNSTILE_SECRET_KEY
    || (process.env.NODE_ENV !== "production" ? DEVELOPMENT_SECRET_KEY : "");
  if (!secret) {
    throw new ApiError(503, "Bot protection is not configured.");
  }
  if (!token) throw new ApiError(400, "Please complete the security check.");

  let result;
  try {
    const body = new URLSearchParams({
      secret,
      response: String(token),
      ...(ipAddress ? { remoteip: String(ipAddress) } : {}),
    });
    const response = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      { method: "POST", body }
    );
    result = await response.json();
  } catch {
    throw new ApiError(503, "The security check is temporarily unavailable.");
  }
  if (!result.success) throw new ApiError(400, "Security check failed. Please try again.");
  return true;
};

module.exports = {
  requiresLoginChallenge,
  requiresLoginChallengeForPortal,
  requiresRecoveryChallenge,
  recordFailedRecoveryAction,
  clearFailedRecoveryActions,
  recordFailedLogin,
  clearFailedLogins,
  verifyTurnstile,
};
