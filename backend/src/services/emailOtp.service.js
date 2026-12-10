const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const prisma = require('../db/prisma');
const ApiError = require('../utils/apiError');
const { uniqueRoles, hasPrivilegedRole } = require('../utils/userRoles');

const PURPOSES = ['USER', 'ASSESSOR', 'REGISTER_USER', 'REGISTER_ASSESSOR', 'MANAGED_HANDOVER'];
const normalize = value => String(value || '').trim().toLowerCase();
const secret = () => {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is required.');
  return process.env.JWT_SECRET;
};
const digest = (id, code) => crypto.createHmac('sha256', secret()).update(`email-otp:${id}:${code}`).digest('hex');
const encryptionKey = () => crypto.createHash('sha256').update(`email-otp-delivery:${secret()}`).digest();
const seal = content => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(content)), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64');
};
const unseal = value => {
  const bytes = Buffer.from(value, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), bytes.subarray(0, 12));
  decipher.setAuthTag(bytes.subarray(12, 28));
  return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString());
};
const validate = (email, purpose) => {
  if (!PURPOSES.includes(purpose) || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiError(400, 'Enter a valid email address and portal.');
};
const eligible = async (db, email, purpose) => {
  const user = await db.user.findUnique({ where: { email }, include: { roleGrants: true } });
  if (user && (!user.isActive || hasPrivilegedRole(uniqueRoles(user)))) return false;
  if (purpose === 'MANAGED_HANDOVER') return Boolean(user?.managementMode === 'ADMIN_MANAGED' && user.handoverRequestedAt && Date.now() - user.handoverRequestedAt.getTime() < 86400000);
  if (user?.managementMode === 'ADMIN_MANAGED') return false;
  if (purpose.startsWith('REGISTER_')) return true;
  if (purpose === 'USER') return Boolean(user && uniqueRoles(user).includes('USER'));
  const account = await db.assessorAccount.findUnique({ where: { email } });
  return Boolean(account?.isActive);
};

const request = async (rawEmail, purpose) => {
  const email = normalize(rawEmail);
  validate(email, purpose);
  const id = crypto.randomUUID();
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
  const canSend = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`email-otp:${email}`}))::text`;
    const recent = await tx.emailLoginChallenge.findMany({ where: { email, createdAt: { gt: new Date(Date.now() - 3600000) } }, orderBy: { createdAt: 'desc' } });
    // Requests by someone else must not revoke the owner's still-valid code.
    // Reuse the email already sent until expiry, even when its attempt limit is
    // exhausted. This also prevents replacement requests resetting that limit.
    if (recent.some(item => item.purpose === purpose && !item.usedAt && item.expiresAt > new Date())) return false;
    // The same response is returned for cooldown, unknown and inactive accounts.
    if (recent.length >= 10 || (recent[0] && Date.now() - recent[0].createdAt.getTime() < 60000)) return false;
    await tx.emailLoginChallenge.updateMany({ where: { email, purpose, usedAt: null }, data: { usedAt: new Date() } });
    await tx.emailLoginChallenge.create({ data: { id, email, purpose, codeHash: digest(id, code), expiresAt } });
    return eligible(tx, email, purpose);
  });
  if (canSend) {
    await require('./mail.service').sendMail({
      to: email, subject: 'Your IQAS verification code',
      sensitiveContent: seal({ text: `Your IQAS code is ${code}. It expires in 5 minutes and works once. Do not share this code, including with IQAS support. If you did not request it, ignore this email.` }),
      otpChallengeId: id,
    });
  }
  return { challengeId: id, expiresAt, resendAfterSeconds: 60 };
};

const verify = async (id, rawCode, purpose, email) => {
  if (!PURPOSES.includes(purpose)) throw new ApiError(400, 'Invalid portal.');
  if (email) {
    const latest = await prisma.emailLoginChallenge.findFirst({ where: { email: normalize(email), purpose }, orderBy: { createdAt: 'desc' } });
    id = latest?.id || '';
  }
  // Return errors outside the transaction so failed-attempt increments are committed.
  const record = await prisma.$transaction(async tx => {
    const lookup = await tx.emailLoginChallenge.findUnique({ where: { id: String(id || '') } });
    if (!lookup) return null;
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`email-otp:${lookup.email}`}))::text`;
    const item = await tx.emailLoginChallenge.findUnique({ where: { id: String(id || '') } });
    if (!item || item.purpose !== purpose || item.usedAt || item.expiresAt <= new Date() || item.attempts >= 5) return null;
    await tx.emailLoginChallenge.update({ where: { id: item.id }, data: { attempts: { increment: 1 } } });
    const actual = digest(item.id, String(rawCode || ''));
    if (!/^\d{6}$/.test(String(rawCode)) || !crypto.timingSafeEqual(Buffer.from(actual), Buffer.from(item.codeHash))) return null;
    if (!(await eligible(tx, item.email, purpose))) return null;
    await tx.emailLoginChallenge.update({ where: { id: item.id }, data: { usedAt: new Date() } });
    return item;
  });
  if (!record) throw new ApiError(400, 'The code is incorrect, expired, or no longer valid. Request a new code if needed.');
  return jwt.sign({ kind: 'EMAIL_OTP_PROOF', challengeId: record.id, email: record.email, purpose }, secret(), { expiresIn: '10m' });
};

const consumeProof = async (tx, token, rawEmail, purpose) => {
  let claims;
  try { claims = jwt.verify(String(token || ''), secret()); } catch { throw new ApiError(401, 'Verify your email with a new code.'); }
  if (claims.kind !== 'EMAIL_OTP_PROOF' || claims.email !== normalize(rawEmail) || claims.purpose !== purpose) throw new ApiError(401, 'Email verification does not match this request.');
  const result = await tx.emailLoginChallenge.updateMany({ where: { id: claims.challengeId, email: claims.email, purpose, usedAt: { not: null }, proofUsedAt: null }, data: { proofUsedAt: new Date() } });
  if (result.count !== 1) throw new ApiError(401, 'Email verification has already been used. Request a new code.');
};

module.exports = { request, verify, consumeProof, eligible, seal, unseal, digest };
