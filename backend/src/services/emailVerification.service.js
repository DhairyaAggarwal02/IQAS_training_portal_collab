const crypto = require("node:crypto");
const prisma = require("../db/prisma");
const ApiError = require("../utils/apiError");
const { sendMail } = require("./mail.service");

const TOKEN_LIFETIME_MS = 24 * 60 * 60 * 1000;
const hashToken = token => crypto.createHash("sha256").update(token).digest("hex");
const frontendUrl = () => (process.env.FRONTEND_URL || "http://localhost:3000").replace(/\/$/, "");

const configurationFor = kind => {
  if (kind === "user") {
    return {
      owner: prisma.user,
      token: prisma.emailVerificationToken,
      ownerKey: "userId",
      verifiedData: { emailVerifiedAt: new Date(), isVerified: true },
    };
  }
  if (kind === "assessor") {
    return {
      owner: prisma.assessorAccount,
      token: prisma.assessorEmailVerificationToken,
      ownerKey: "accountId",
      verifiedData: { emailVerifiedAt: new Date() },
    };
  }
  throw new ApiError(400, "Unknown account type.");
};

const issue = async (kind, owner) => {
  const config = configurationFor(kind);
  const rawToken = crypto.randomBytes(32).toString("hex");
  const now = new Date();
  await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(1005, CAST(${owner.id} AS INTEGER))::text`;
    const tokenModel = kind === "user" ? tx.emailVerificationToken : tx.assessorEmailVerificationToken;
    await tokenModel.updateMany({
      where: { [config.ownerKey]: owner.id, usedAt: null },
      data: { usedAt: now },
    });
    await tokenModel.create({
      data: {
        [config.ownerKey]: owner.id,
        tokenHash: hashToken(rawToken),
        expiresAt: new Date(now.getTime() + TOKEN_LIFETIME_MS),
      },
    });
  });
  const url = `${frontendUrl()}/verify-email/${kind}/${rawToken}`;
  try {
    const result = await sendMail({
      to: owner.email,
      subject: "Verify your IQAS email address",
      text: `Verify your email address within 24 hours: ${url}`,
      html: `<p>Verify your email address to activate your IQAS account.</p><p><a href="${url}">Verify email address</a></p><p>This link expires in 24 hours.</p>`,
    });
    return { emailSent: !result?.skipped };
  } catch (error) {
    console.error("Verification email could not be sent:", error.message);
    return { emailSent: false };
  }
};

const resend = async (kind, email) => {
  const config = configurationFor(kind);
  const normalized = String(email || "").trim().toLowerCase();
  if (!normalized) return;
  const owner = await config.owner.findUnique({ where: { email: normalized } });
  const verified = kind === "user" ? owner?.emailVerifiedAt && owner?.isVerified : owner?.emailVerifiedAt;
  if (owner && !verified) await issue(kind, owner);
};

const verify = async (kind, rawToken) => {
  const config = configurationFor(kind);
  const record = await config.token.findUnique({
    where: { tokenHash: hashToken(String(rawToken || "")) },
  });
  if (!record || record.usedAt || record.expiresAt <= new Date()) {
    throw new ApiError(400, "This email verification link is invalid or expired.");
  }
  await prisma.$transaction(async tx => {
    const tokenModel = kind === "user" ? tx.emailVerificationToken : tx.assessorEmailVerificationToken;
    const ownerModel = kind === "user" ? tx.user : tx.assessorAccount;
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(1005, CAST(${record[config.ownerKey]} AS INTEGER))::text`;
    const current = await tokenModel.findUnique({ where: { id: record.id } });
    if (!current || current.usedAt || current.expiresAt <= new Date()) throw new ApiError(400, "This email verification link is invalid or expired.");
    await ownerModel.update({
      where: { id: record[config.ownerKey] },
      data: config.verifiedData,
    });
    if (kind === "assessor") {
      const assessor = await tx.assessorAccount.findUnique({ where: { id: record.accountId }, select: { userId: true } });
      if (assessor?.userId) {
        await tx.user.update({ where: { id: assessor.userId }, data: { emailVerifiedAt: new Date(), isVerified: true } });
      }
    }
    await tokenModel.updateMany({
      where: { [config.ownerKey]: record[config.ownerKey], usedAt: null },
      data: { usedAt: new Date() },
    });
  });
};

module.exports = { issue, resend, verify };
