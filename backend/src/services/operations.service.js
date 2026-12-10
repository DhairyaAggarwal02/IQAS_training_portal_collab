const crypto = require("node:crypto");
const prisma = require("../db/prisma");
const ApiError = require("../utils/apiError");
const { normalizeEmail } = require("../utils/emailAddress");
const { requireString, requireEnum } = require("../utils/inputValidation");

const recordEvent = async ({ level = "ERROR", source, message, context }) => prisma.operationalEvent.create({
  data: {
    level, source: String(source || "SERVER").slice(0, 100),
    message: String(message || "Unknown error").slice(0, 1000), context: context || undefined,
  },
}).catch(() => null);

const list = async () => ({
  events: await prisma.operationalEvent.findMany({ orderBy: { createdAt: "desc" }, take: 100 }),
  deliveries: await prisma.emailDelivery.findMany({ orderBy: { createdAt: "desc" }, take: 200 }),
  suppressions: await prisma.emailSuppression.findMany({ orderBy: { createdAt: "desc" }, take: 500 }),
  jobs: await prisma.backgroundJob.findMany({
    select: {
      id: true, type: true, status: true, attempts: true, maxAttempts: true,
      availableAt: true, lastError: true, createdAt: true, completedAt: true,
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  }),
  workerHeartbeat: await prisma.serviceHeartbeat.findUnique({ where: { name: "background-worker" } }),
  counts: {
    unresolvedErrors: await prisma.operationalEvent.count({ where: { resolvedAt: null, level: { in: ["ERROR", "CRITICAL"] } } }),
    failedEmail: await prisma.emailDelivery.count({ where: { status: { in: ["BOUNCED", "COMPLAINED", "FAILED"] } } }),
    suppressed: await prisma.emailSuppression.count(),
    pendingJobs: await prisma.backgroundJob.count({ where: { status: { in: ["PENDING", "PROCESSING"] } } }),
    failedJobs: await prisma.backgroundJob.count({ where: { status: "FAILED" } }),
  },
});

const reportClientError = (body, metadata) => recordEvent({
  level: "ERROR",
  source: "FRONTEND",
  message: requireString(body.message || "Browser error", "Message", { max: 1000 }),
  context: {
    path: String(body.path || "").slice(0, 500),
    componentStack: String(body.componentStack || "").slice(0, 4000),
    userAgent: String(metadata.userAgent || "").slice(0, 500),
  },
});

const addSuppression = async body => {
  const email = normalizeEmail(body.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiError(400, "Enter a valid email address.");
  const reason = requireString(body.reason || "Manually suppressed", "Reason", { max: 500 });
  return prisma.emailSuppression.upsert({ where: { email }, create: { email, reason, source: "ADMIN" }, update: { reason, source: "ADMIN" } });
};

const removeSuppression = id => prisma.emailSuppression.delete({ where: { id: Number(id) } });
const resolveEvent = id => prisma.operationalEvent.update({ where: { id: String(id) }, data: { resolvedAt: new Date() } });

const safeSecretMatch = submitted => {
  const expected = process.env.EMAIL_WEBHOOK_SECRET;
  if (!expected || !submitted) return false;
  const left = Buffer.from(String(expected));
  const right = Buffer.from(String(submitted));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
};

const recordEmailProviderEvent = async (body, secret) => {
  if (!safeSecretMatch(secret)) throw new ApiError(401, "Invalid email event signature.");
  const event = requireEnum(String(body.event || "").toUpperCase(), "Email event", ["DELIVERED", "BOUNCED", "COMPLAINED", "FAILED"]);
  const email = normalizeEmail(body.email);
  const providerMessageId = body.messageId ? String(body.messageId).slice(0, 500) : null;
  const existing = providerMessageId
    ? await prisma.emailDelivery.findFirst({ where: { providerMessageId }, orderBy: { createdAt: "desc" } })
    : await prisma.emailDelivery.findFirst({ where: { recipient: email }, orderBy: { createdAt: "desc" } });
  if (existing) await prisma.emailDelivery.update({ where: { id: existing.id }, data: { status: event, failureReason: body.reason ? String(body.reason).slice(0, 1000) : existing.failureReason } });
  if (["BOUNCED", "COMPLAINED"].includes(event) && email) {
    await prisma.emailSuppression.upsert({ where: { email }, create: { email, reason: body.reason || event, source: "PROVIDER_WEBHOOK" }, update: { reason: body.reason || event, source: "PROVIDER_WEBHOOK" } });
  }
  return { recorded: true };
};

const sendTestEmail = async (body, actor) => {
  const email = normalizeEmail(body.email || actor.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiError(400, "Enter a valid test address.");
  const { sendMail } = require("./mail.service");
  const result = await sendMail({
    to: email, subject: "IQAS email delivery test",
    text: "This is a test from IQAS. If you received it, outbound email delivery is working.",
    html: "<p>This is a test from IQAS.</p><p>If you received it, outbound email delivery is working.</p>",
  });
  return {
    email,
    queued: Boolean(result?.queued),
    sent: Boolean(result?.sent),
    skippedReason: result?.reason || null,
  };
};

module.exports = { recordEvent, list, reportClientError, addSuppression, removeSuppression, resolveEvent, recordEmailProviderEvent, sendTestEmail };
