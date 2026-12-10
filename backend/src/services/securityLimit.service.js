const crypto = require('node:crypto');
const prisma = require('../db/prisma');
const ApiError = require('../utils/apiError');

// Must run outside workflow transactions: rejected attempts must not roll back.
const consumeLimit = async (scope, identity, max = 10, windowMs = 15 * 60000) => {
  const key = crypto.createHash('sha256').update(`${scope}:${identity}`).digest('hex');
  const resetAt = new Date(Date.now() + windowMs);
  let current;
  try {
    [current] = await prisma.$queryRaw`INSERT INTO "RateLimitBucket" ("key", "count", "resetAt", "updatedAt")
      VALUES (${key}, 1, ${resetAt}, NOW()) ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimitBucket"."resetAt" <= NOW() THEN 1 ELSE "RateLimitBucket"."count" + 1 END,
      "resetAt" = CASE WHEN "RateLimitBucket"."resetAt" <= NOW() THEN ${resetAt} ELSE "RateLimitBucket"."resetAt" END,
      "updatedAt" = NOW() RETURNING "count"`;
  } catch { throw new ApiError(503, 'Security controls are unavailable. Please try again later.'); }
  if (current.count > max) {
    if (current.count === max + 1) await require('./operations.service').recordEvent({ level: 'WARNING', source: 'SECURITY', message: 'Account verification attempt limit exceeded.', context: { scope, identityHash: key } });
    throw new ApiError(429, 'Too many verification attempts. Please try again in 15 minutes.');
  }
};
module.exports = { consumeLimit };
