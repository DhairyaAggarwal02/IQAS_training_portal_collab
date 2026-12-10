const nodemailer = require("nodemailer");
const prisma = require("../db/prisma");
const { normalizeEmail } = require("../utils/emailAddress");

let transporter;
const outboundMode = () => {
  if (process.env.NODE_ENV === "test") return "disabled";
  if (process.env.OUTBOUND_EMAIL_MODE) return process.env.OUTBOUND_EMAIL_MODE.trim().toLowerCase();
  return process.env.NODE_ENV === "production" ? "live" : "disabled";
};

const getTransporter = () => {
  if (transporter) return transporter;
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) return null;
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || "smtp.gmail.com",
    port: Number(process.env.SMTP_PORT || 465),
    secure: String(process.env.SMTP_SECURE || "true") === "true",
    requireTLS: true,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    connectionTimeout: Number(process.env.SMTP_CONNECTION_TIMEOUT_MS || 10000),
    greetingTimeout: Number(process.env.SMTP_GREETING_TIMEOUT_MS || 10000),
    socketTimeout: Number(process.env.SMTP_SOCKET_TIMEOUT_MS || 15000),
  });
  return transporter;
};

const permanentRecipientFailure = error => {
  const responseCode = Number(error?.responseCode || 0);
  const message = String(error?.response || error?.message || "").toLowerCase();
  if (![550, 551, 553].includes(responseCode)) return false;
  return /address not found|does not exist|invalid recipient|mailbox unavailable|no such (user|recipient)|recipient rejected|unknown user|user unknown/.test(message);
};

const deliveryError = error => {
  const normalized = error instanceof Error ? error : new Error(String(error || "Email delivery failed."));
  if (typeof normalized.retryable !== "boolean") normalized.retryable = !permanentRecipientFailure(normalized);
  return normalized;
};

const updateDelivery = (id, data) => id
  ? prisma.emailDelivery.update({ where: { id }, data })
  : Promise.resolve();

const suppressRecipient = (email, reason, source = "SMTP") => prisma.emailSuppression.upsert({
  where: { email },
  create: { email, reason, source },
  update: { reason, source },
});

const deliverQueuedMail = async ({ deliveryId, to, subject, text, html, sensitiveContent, otpChallengeId }) => {
  if (otpChallengeId) {
    const challenge = await prisma.emailLoginChallenge.findUnique({ where: { id: otpChallengeId } });
    if (!challenge || challenge.usedAt || challenge.expiresAt <= new Date()) {
      await updateDelivery(deliveryId, { status: 'SKIPPED', failureReason: 'Code expired or superseded before delivery.' });
      return { skipped: true };
    }
  }
  if (sensitiveContent) ({ text, html } = require('./emailOtp.service').unseal(sensitiveContent));
  if (deliveryId) {
    const existing = await prisma.emailDelivery.findUnique({ where: { id: deliveryId } });
    if (existing?.status === 'SENT') return { skipped: true, reason: 'already-sent' };
  }
  const recipient = normalizeEmail(to);
  const suppressed = await prisma.emailSuppression.findUnique({ where: { email: recipient } }).catch(() => null);
  if (suppressed) {
    await updateDelivery(deliveryId, { status: "SKIPPED", failureReason: `Suppressed: ${suppressed.reason}` });
    return { skipped: true, reason: "recipient-suppressed" };
  }
  const transport = getTransporter();
  if (!transport) {
    const error = new Error("SMTP is not configured.");
    error.retryable = false;
    await updateDelivery(deliveryId, { status: "FAILED", failureReason: error.message });
    throw error;
  }
  try {
    const result = await transport.sendMail({
      from: process.env.SMTP_FROM || `IQAS <${process.env.SMTP_USER}>`,
      to: { address: recipient, name: '' }, subject, text, html,
    });
    const rejected = (result.rejected || []).map(normalizeEmail);
    const failed = rejected.includes(recipient);
    await updateDelivery(deliveryId, {
      status: failed ? "BOUNCED" : "SENT",
      providerMessageId: result.messageId || null,
      failureReason: failed ? "SMTP provider rejected the recipient." : null,
      metadata: { accepted: result.accepted || [], rejected: result.rejected || [], response: String(result.response || "").slice(0, 500) },
    });
    if (failed) await suppressRecipient(recipient, "SMTP provider rejected the recipient.");
    if (failed) {
      const error = new Error("SMTP provider rejected the recipient.");
      error.retryable = false;
      error.deliveryStatus = "BOUNCED";
      throw error;
    }
    return result;
  } catch (error) {
    const classified = deliveryError(error);
    const reason = String(classified.message || "Delivery failed").slice(0, 1000);
    await updateDelivery(deliveryId, { status: classified.deliveryStatus || (classified.retryable ? "QUEUED" : "FAILED"), failureReason: reason });
    if (!classified.retryable) await suppressRecipient(recipient, reason);
    throw classified;
  }
};

const sendMail = async ({ to, subject, text, html, sensitiveContent, otpChallengeId }) => {
  const recipient = normalizeEmail(to);
  if (outboundMode() !== "live") {
    if (sensitiveContent) await prisma.emailDelivery.create({ data: { recipient, subject, status: 'SKIPPED', failureReason: 'Outbound email is disabled.' } });
    return { skipped: true, reason: "outbound-email-disabled" };
  }

  const suppressed = await prisma.emailSuppression.findUnique({ where: { email: recipient } }).catch(() => null);
  if (suppressed) {
    if (sensitiveContent) await prisma.emailDelivery.create({ data: { recipient, subject, status: 'SKIPPED', failureReason: 'Recipient is suppressed.' } });
    return { skipped: true, reason: "recipient-suppressed" };
  }

  const delivery = await prisma.emailDelivery.create({
    data: { recipient, subject: String(subject || "").slice(0, 300), status: "QUEUED" },
  });

  try {
    const { enqueue } = require("./backgroundJob.service");
    const job = await enqueue({
      type: "EMAIL",
      // Encrypt every email body, including reset and invitation links. Metadata
      // remains searchable; no plaintext credentials are persisted in new jobs.
      payload: { deliveryId: delivery.id, to: recipient, subject, sensitiveContent: sensitiveContent || require('./emailOtp.service').seal({ text, html }), ...(otpChallengeId ? { otpChallengeId } : {}) },
    });
    return { queued: true, deliveryId: delivery.id, jobId: job.id };
  } catch (error) {
    await updateDelivery(delivery.id, { status: "FAILED", failureReason: "The delivery job could not be queued." });
    throw error;
  }
};

// Upgrade legacy queued bodies without racing a worker completing the job.
// Terminal jobs are redacted rather than retaining old reset/invitation links.
const protectLegacyJobs = async () => {
  let cursor;
  for (;;) {
    const rows = await prisma.backgroundJob.findMany({ where: { type: 'EMAIL' }, orderBy: { id: 'asc' }, take: 100, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}) });
    if (!rows.length) break;
    for (const row of rows) {
      const { text, html, ...other } = row.payload || {};
      if (text === undefined && html === undefined) continue;
      const payload = ['PENDING', 'PROCESSING'].includes(row.status) ? { ...other, sensitiveContent: other.sensitiveContent || require('./emailOtp.service').seal({ text, html }) } : { redacted: true };
      await prisma.backgroundJob.updateMany({ where: { id: row.id, status: row.status, payload: { equals: row.payload } }, data: { payload } });
    }
    cursor = rows[rows.length - 1].id;
  }
};
module.exports = { deliverQueuedMail, deliveryError, permanentRecipientFailure, sendMail, protectLegacyJobs };
