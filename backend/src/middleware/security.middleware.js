const ApiError = require("../utils/apiError");
const crypto = require("node:crypto");
const prisma = require("../db/prisma");

const securityHeaders = (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
  );
  next();
};

const createRateLimiter = ({ windowMs, max, scope }) => {
  return async (req, res, next) => {
    const now = Date.now();
    const rawKey = `${req.baseUrl || "api"}|${scope || req.route?.path || req.path || "route"}|${req.ip || "unknown"}`;
    const key = crypto.createHash("sha256").update(rawKey).digest("hex");
    const resetAt = new Date(now + windowMs);
    try {
      const [current] = await prisma.$queryRaw`
        INSERT INTO "RateLimitBucket" ("key", "count", "resetAt", "updatedAt")
        VALUES (${key}, 1, ${resetAt}, NOW())
        ON CONFLICT ("key") DO UPDATE SET
          "count" = CASE WHEN "RateLimitBucket"."resetAt" <= NOW() THEN 1 ELSE "RateLimitBucket"."count" + 1 END,
          "resetAt" = CASE WHEN "RateLimitBucket"."resetAt" <= NOW() THEN ${resetAt} ELSE "RateLimitBucket"."resetAt" END,
          "updatedAt" = NOW()
        RETURNING "count", "resetAt"
      `;
      if (Math.random() < 0.01) prisma.rateLimitBucket.deleteMany({ where: { resetAt: { lt: new Date(now - windowMs) } } }).catch(() => {});
      if (current.count > max) {
        res.setHeader("Retry-After", Math.max(1, Math.ceil((new Date(current.resetAt).getTime() - now) / 1000)));
        return next(new ApiError(429, "Too many requests. Please try again later."));
      }
      return next();
    } catch (error) {
      console.error("Rate limiter storage failed:", error.message);
      return next(new ApiError(503, "Security controls are temporarily unavailable. Please try again."));
    }
  };
};

module.exports = {
  securityHeaders,
  createRateLimiter,
};
