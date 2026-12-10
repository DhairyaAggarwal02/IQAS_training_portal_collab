const crypto = require("node:crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const QRCode = require("qrcode");
const prisma = require("../db/prisma");
const ApiError = require("../utils/apiError");
const { sendMail } = require("./mail.service");
const { createAuditLog } = require("../utils/audit");
const { revokeIdentitySessions, lockIdentity: lockCredential } = require("./sessionSecurity.service");

const ADMIN_ROLES = ["ADMIN", "SUPER_ADMIN"];
const TOTP_PERIOD_SECONDS = 30;
const TOTP_DIGITS = 6;
const sendSecurityMail = async message => {
  try {
    await sendMail(message);
  } catch (error) {
    console.error("Security notification email could not be sent:", error.message);
  }
};
const validateNewPassword = password => {
  const value = String(password || "");
  if (value.length < 12) throw new ApiError(400, "Password must be at least 12 characters.");
  if (Buffer.byteLength(value, "utf8") > 72) throw new ApiError(400, "Password is too long. Use no more than 72 characters.");
  if (["password123!", "123456789012", "qwertyuiop12"].includes(value.toLowerCase())) {
    throw new ApiError(400, "Choose a less common password.");
  }
  return value;
};

const stepToken = async (user, purpose) => {
  const token = jwt.sign({ id: user.id, role: user.role, purpose, jti: crypto.randomUUID() }, process.env.JWT_SECRET, { expiresIn: "10m" });
  await prisma.$transaction(async tx => {
    await lockCredential(tx, user.id);
    const current = await tx.user.findUnique({ where: { id: user.id } });
    if (!current?.isActive || current.password !== user.password) throw new ApiError(401, "Your account changed. Please sign in again.");
    await tx.authStepChallenge.create({ data: { tokenHash: hashToken(token), userId: user.id, purpose, expiresAt: new Date(jwt.decode(token).exp * 1000) } });
  });
  return token;
};
const readStepToken = (token, purposes) => {
  try {
    const value = jwt.verify(String(token || ""), process.env.JWT_SECRET);
    if (!purposes.includes(value.purpose)) throw new Error("purpose");
    return value;
  } catch {
    throw new ApiError(401, "This verification request expired. Please sign in again.");
  }
};
const hashToken = token => crypto.createHash("sha256").update(token).digest("hex");
const validateChallenge = async (tx, token, purpose) => {
  const claims = readStepToken(token, [purpose]);
  await lockCredential(tx, claims.id);
  const challenge = await tx.authStepChallenge.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!challenge || challenge.usedAt || challenge.expiresAt <= new Date() || challenge.userId !== Number(claims.id) || challenge.purpose !== purpose) throw new ApiError(401, "This verification request expired or was already used. Please sign in again.");
  const user = await tx.user.findUnique({ where: { id: challenge.userId }, include: { trainerProfile: true, roleGrants: { select: { role: true } } } });
  if (!user?.isActive || !ADMIN_ROLES.includes(claims.role) || ![user.role, ...user.roleGrants.map(item => item.role)].includes(claims.role)) throw new ApiError(403, "This administrator account is unavailable.");
  return { claims, user };
};
const consumeChallenge = (tx, token) => tx.authStepChallenge.update({ where: { tokenHash: hashToken(token) }, data: { usedAt: new Date() } });
const encryptionKey = () => {
  if (!process.env.TOTP_ENCRYPTION_KEY || process.env.TOTP_ENCRYPTION_KEY.length < 32) {
    throw new Error("TOTP_ENCRYPTION_KEY must contain at least 32 characters.");
  }
  return crypto.createHash("sha256").update(process.env.TOTP_ENCRYPTION_KEY).digest();
};
const encryptSecret = secret => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return `${iv.toString("base64")}.${cipher.getAuthTag().toString("base64")}.${encrypted.toString("base64")}`;
};
const decryptSecret = value => {
  const [iv, tag, encrypted] = String(value).split(".").map(part => Buffer.from(part, "base64"));
  const decipher = crypto.createDecipheriv("aes-256-gcm", encryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
};
const base32Alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const base32Encode = buffer => {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += base32Alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += base32Alphabet[(value << (5 - bits)) & 31];
  return output;
};
const base32Decode = input => {
  let bits = 0;
  let value = 0;
  const output = [];
  for (const character of String(input).replace(/=+$/, "").toUpperCase()) {
    const index = base32Alphabet.indexOf(character);
    if (index < 0) throw new Error("Invalid base32 secret");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(output);
};
const codeForStep = (secret, step) => {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = crypto.createHmac("sha1", base32Decode(secret)).update(counter).digest();
  const offset = digest[digest.length - 1] & 15;
  const binary = (digest.readUInt32BE(offset) & 0x7fffffff) % (10 ** TOTP_DIGITS);
  return String(binary).padStart(TOTP_DIGITS, "0");
};
const matchingStep = (secret, submittedCode) => {
  const normalized = String(submittedCode || "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(normalized)) return null;
  const current = Math.floor(Date.now() / 1000 / TOTP_PERIOD_SECONDS);
  for (const offset of [-1, 0, 1]) {
    const step = current + offset;
    const expected = Buffer.from(codeForStep(secret, step));
    const supplied = Buffer.from(normalized);
    if (expected.length === supplied.length && crypto.timingSafeEqual(expected, supplied)) return BigInt(step);
  }
  return null;
};
const normalizeRecoveryCode = value => String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const newRecoveryCodes = () => Array.from({ length: 10 }, () => {
  const raw = crypto.randomBytes(6).toString("hex").toUpperCase();
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
});
const consumeCredential = async (tx, credential, code, { allowRecovery = false } = {}) => {
  if (!credential?.verifiedAt) throw new ApiError(401, "Two-step verification is not enrolled.");
  const step = matchingStep(decryptSecret(credential.encryptedSecret), code);
  if (step !== null) {
    if (credential.lastUsedStep !== null && step <= credential.lastUsedStep) {
      throw new ApiError(401, "That authenticator code has already been used. Wait for a new code.");
    }
    await tx.totpCredential.update({ where: { id: credential.id }, data: { lastUsedStep: step } });
    return { recoveryCodeUsed: false };
  }
  if (allowRecovery) {
    const hash = hashToken(normalizeRecoveryCode(code));
    if (credential.recoveryCodeHashes.includes(hash)) {
      await tx.totpCredential.update({
        where: { id: credential.id },
        data: { recoveryCodeHashes: credential.recoveryCodeHashes.filter(value => value !== hash) },
      });
      return { recoveryCodeUsed: true };
    }
  }
  throw new ApiError(401, "The authenticator or recovery code is incorrect.");
};

const verifyTotpCredential = async (credential, code, options) => {
  if (!credential) throw new ApiError(401, "Two-step verification is not enrolled.");
  await require('./securityLimit.service').consumeLimit('totp', credential.userId);
  return prisma.$transaction(async tx => {
    await lockCredential(tx, credential.userId);
    const current = await tx.totpCredential.findUnique({ where: { id: credential.id } });
    return consumeCredential(tx, current, code, options);
  });
};

const beginTotpEnrollment = async token => {
  const secret = base32Encode(crypto.randomBytes(20));
  const user = await prisma.$transaction(async tx => {
    const { user } = await validateChallenge(tx, token, "TOTP_ENROLL");
    const existing = await tx.totpCredential.findUnique({ where: { userId: user.id } });
    if (existing?.verifiedAt) throw new ApiError(409, "An authenticator is already enrolled. A Super Admin must authorise a reset.");
    await tx.totpCredential.upsert({
    where: { userId: user.id },
    create: { userId: user.id, encryptedSecret: encryptSecret(secret), recoveryCodeHashes: [], enrollmentExpiresAt: new Date(Date.now() + 10 * 60 * 1000) },
    update: { encryptedSecret: encryptSecret(secret), recoveryCodeHashes: [], verifiedAt: null, lastUsedStep: null, enrollmentExpiresAt: new Date(Date.now() + 10 * 60 * 1000) },
  });
    return user;
  });
  const label = encodeURIComponent(`IQAS:${user.email}`);
  const issuer = encodeURIComponent("IQAS");
  const uri = `otpauth://totp/${label}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
  return { qrCodeDataUrl: await QRCode.toDataURL(uri), manualKey: secret, periodSeconds: TOTP_PERIOD_SECONDS };
};

const completeTotpEnrollment = async (token, code) => {
  const attempt = readStepToken(token, ['TOTP_ENROLL']);
  await require('./securityLimit.service').consumeLimit('totp', attempt.id);
  const { user, recoveryCodes, activeRole, credentialId } = await prisma.$transaction(async tx => {
  const { claims, user } = await validateChallenge(tx, token, "TOTP_ENROLL");
  const credential = await tx.totpCredential.findUnique({ where: { userId: Number(claims.id) } });
  if (!credential || credential.verifiedAt || !credential.enrollmentExpiresAt || credential.enrollmentExpiresAt <= new Date()) {
    throw new ApiError(400, "This enrollment expired. Sign in and generate a new QR code.");
  }
  const step = matchingStep(decryptSecret(credential.encryptedSecret), code);
  if (step === null) throw new ApiError(401, "The authenticator code is incorrect.");
  const recoveryCodes = newRecoveryCodes();
  await tx.totpCredential.update({
    where: { id: credential.id },
    data: { verifiedAt: new Date(), enrollmentExpiresAt: null, lastUsedStep: step, recoveryCodeHashes: recoveryCodes.map(codeValue => hashToken(normalizeRecoveryCode(codeValue))) },
  });
  await consumeChallenge(tx, token);
  // Other outstanding enrolment challenges must not replace this credential.
  await tx.authStepChallenge.updateMany({ where: { userId: user.id, purpose: "TOTP_ENROLL", usedAt: null }, data: { usedAt: new Date() } });
  return { user, recoveryCodes, activeRole: claims.role, credentialId: credential.id };
  });
  await sendSecurityMail({
    to: user.email,
    subject: "IQAS two-step verification enabled",
    text: "Authenticator-based two-step verification was enabled on your IQAS administrator account. If this was not you, contact a Super Admin immediately.",
    html: "<p>Authenticator-based two-step verification was enabled on your IQAS administrator account.</p><p>If this was not you, contact a Super Admin immediately.</p>",
  });
  return { user, recoveryCodes, activeRole, credentialId };
};

const verifyTotpLogin = async (token, code) => {
  const attempt = readStepToken(token, ['TOTP_AUTH']);
  await require('./securityLimit.service').consumeLimit('totp', attempt.id);
  return prisma.$transaction(async tx => {
  const { claims, user } = await validateChallenge(tx, token, "TOTP_AUTH");
  const credential = await tx.totpCredential.findUnique({ where: { userId: user.id } });
  const result = await consumeCredential(tx, credential, code, { allowRecovery: true });
  await consumeChallenge(tx, token);
  return { user, recoveryCodeUsed: result.recoveryCodeUsed, activeRole: claims.role, credentialId: credential.id };
  });
};

const verifyPaymentSettingsStepUp = async (userId, code) => {
  const user = await prisma.user.findUnique({ where: { id: Number(userId) }, include: { totpCredential: true, roleGrants: { select: { role: true } } } });
  if (!user || ![user.role, ...user.roleGrants.map(grant => grant.role)].includes("SUPER_ADMIN")) throw new ApiError(403, "Only a Super Admin can change payment settings.");
  await verifyTotpCredential(user.totpCredential, code);
};

const resetAdministratorTotp = async (targetUserId, actor, actorCode, metadata = {}) => {
  if (actor.role !== "SUPER_ADMIN") throw new ApiError(403, "Only a Super Admin can reset administrator two-step verification.");
  if (Number(targetUserId) === Number(actor.id)) throw new ApiError(400, "Use a recovery code or another Super Admin to recover your own account.");
  const actorCredential = await prisma.totpCredential.findUnique({ where: { userId: Number(actor.id) } });
  await verifyTotpCredential(actorCredential, actorCode);
  const target = await prisma.user.findUnique({ where: { id: Number(targetUserId) }, include: { roleGrants: { select: { role: true } } } });
  if (!target || ![target.role, ...target.roleGrants.map(grant => grant.role)].some(role => ADMIN_ROLES.includes(role))) throw new ApiError(404, "Administrator account not found.");
  await prisma.$transaction(async tx => {
    await lockCredential(tx, target.id);
    await tx.totpCredential.deleteMany({ where: { userId: target.id } });
    await revokeIdentitySessions(tx, target.id, "TOTP_RESET");
    await createAuditLog(tx, {
      action: "ADMIN_TOTP_RESET", entityType: "USER", entityId: String(target.id), actor,
      targetUserId: target.id, oldValues: { totpEnabled: true }, newValues: { totpEnrollmentRequired: true },
      reason: "Super Admin authorized authenticator replacement after identity verification.", metadata,
    });
  });
  await sendSecurityMail({
    to: target.email,
    subject: "Your IQAS authenticator was reset",
    text: "A Super Admin reset two-step verification for your IQAS account. Your sessions and old authenticator codes are no longer valid. Sign in to enroll a new device.",
    html: "<p>A Super Admin reset two-step verification for your IQAS account.</p><p>Your sessions and old authenticator codes are no longer valid. Sign in to enroll a new device.</p>",
  });
};

const requestPasswordReset = async email => {
  const normalized = String(email || "").trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email: normalized }, include: { roleGrants: true } });
  if (!user || ![user.role, ...user.roleGrants.map(item => item.role)].some(role => ['TRAINER', 'ADMIN', 'SUPER_ADMIN'].includes(role))) return;
  const token = crypto.randomBytes(32).toString("hex");
  await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(1004, CAST(${user.id} AS INTEGER))::text`;
    await tx.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } });
    await tx.passwordResetToken.create({ data: { userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 60 * 60 * 1000) } });
  });
  const url = `${(process.env.FRONTEND_URL || "http://localhost:3000").replace(/\/$/, "")}/reset-password/${token}`;
  await sendMail({ to: user.email, subject: "Reset your IQAS password", text: `Reset your IQAS password within one hour: ${url}`, html: `<p>Use the link below to reset your IQAS password. It expires in one hour.</p><p><a href="${url}">Reset password</a></p>` });
};
const resetPassword = async (token, password) => {
  password = validateNewPassword(password);
  const record = await prisma.passwordResetToken.findUnique({ where: { tokenHash: hashToken(String(token || "")) } });
  if (!record || record.usedAt || record.expiresAt <= new Date()) throw new ApiError(400, "This password reset link is invalid or expired.");
  const hashed = await bcrypt.hash(password, 10);
  await prisma.$transaction(async tx => {
    await lockCredential(tx, record.userId);
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(1004, CAST(${record.userId} AS INTEGER))::text`;
    const current = await tx.passwordResetToken.findUnique({ where: { id: record.id } });
    const owner = await tx.user.findUnique({ where: { id: record.userId }, include: { roleGrants: true } });
    if (!owner || ![owner.role, ...owner.roleGrants.map(item => item.role)].some(role => ['TRAINER', 'ADMIN', 'SUPER_ADMIN'].includes(role))) throw new ApiError(400, 'Participant accounts sign in using email codes.');
    if (!current || current.usedAt || current.expiresAt <= new Date()) throw new ApiError(400, "This password reset link is invalid or expired.");
    await tx.user.update({ where: { id: record.userId }, data: { password: hashed } });
    await tx.passwordResetToken.updateMany({ where: { userId: record.userId, usedAt: null }, data: { usedAt: new Date() } });
    await revokeIdentitySessions(tx, record.userId, "PASSWORD_CHANGED");
  });
};
const changePassword = async (userId, currentPassword, newPassword) => {
  await require('./securityLimit.service').consumeLimit('password-change', userId);
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || !(await bcrypt.compare(String(currentPassword || ""), user.password))) throw new ApiError(401, "Current password is incorrect.");
  newPassword = validateNewPassword(newPassword);
  const passwordHash = await bcrypt.hash(newPassword, 10);
  await prisma.$transaction(async tx => {
    await lockCredential(tx, userId);
    const current = await tx.user.findUnique({ where: { id: userId } });
    if (current.password !== user.password) throw new ApiError(409, "Your password changed. Sign in again before continuing.");
    await tx.user.update({ where: { id: userId }, data: { password: passwordHash } });
    await tx.passwordResetToken.updateMany({ where: { userId, usedAt: null }, data: { usedAt: new Date() } });
    await revokeIdentitySessions(tx, userId, "PASSWORD_CHANGED");
  });
  await sendSecurityMail({ to: user.email, subject: "Your IQAS password was changed", text: "Your IQAS password was changed. If this was not you, start password recovery immediately.", html: "<p>Your IQAS password was changed.</p><p>If this was not you, start password recovery immediately.</p>" });
};

module.exports = {
  verifyTotpCredential,
  stepToken, beginTotpEnrollment, completeTotpEnrollment, verifyTotpLogin,
  verifyPaymentSettingsStepUp, resetAdministratorTotp,
  requestPasswordReset, resetPassword, changePassword,
  validateNewPassword,
};
