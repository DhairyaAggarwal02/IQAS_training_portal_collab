const prisma = require("../db/prisma");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { randomUUID } = require("node:crypto");
const authSecurity = require("./authSecurity.service");
const turnstile = require("./turnstile.service");
const { uniqueRoles, portalRole, withRoles, isAllowedRoleCombination } = require("../utils/userRoles");
const { suggestedEmail } = require("../utils/emailAddress");

const ApiError = require("../utils/apiError");
const { createAuditLog } = require("../utils/audit");
const {
  requireString,
  requireEnum,
} = require("../utils/inputValidation");
const {
  getCountries,
  parsePhoneNumberFromString,
} = require("libphonenumber-js/max");

const CONSUMER_PHONE_TYPES = new Set([
  "MOBILE",
  "FIXED_LINE",
  "FIXED_LINE_OR_MOBILE",
]);

const sessionLimitFor = (user) => {
  if (uniqueRoles(user).some(role => ["ADMIN", "SUPER_ADMIN", "TRAINER"].includes(role))) return 1;
  if (user.accountType === "INDIVIDUAL") return 3;
  return 20;
};

const createLoginSession = async (user, metadata = {}, activeRole = user.role, credentialId = null, emailProof = null) => {
  if (activeRole === 'USER' && !emailProof) throw new ApiError(401, 'Participant access requires an email verification code.');
  const sessionId = randomUUID();
  const token = jwt.sign(
    {
      id: user.id,
      role: activeRole,
      email: user.email,
      sid: sessionId,
    },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN }
  );
  const decoded = jwt.decode(token);
  const expiresAt = new Date(decoded.exp * 1000);
  const limit = sessionLimitFor(user);

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await prisma.$transaction(async (tx) => {
        await require("./sessionSecurity.service").lockIdentity(tx, user.id);
        const current = await tx.user.findUnique({ where: { id: user.id } });
        if (!current?.isActive || current.password !== user.password) throw new ApiError(401, "Your account changed. Please sign in again.");
        if (emailProof) {
          if (activeRole !== 'USER' || !(await require('./emailOtp.service').eligible(tx, user.email, 'USER'))) throw new ApiError(403, 'Participant access is unavailable.');
          await require('./emailOtp.service').consumeProof(tx, emailProof, user.email, 'USER');
          await tx.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date(), isVerified: true } });
        }
        if (credentialId) {
          const credential = await tx.totpCredential.findUnique({ where: { userId: user.id } });
          if (credential?.id !== credentialId || !credential.verifiedAt) throw new ApiError(401, "Your authenticator was reset. Please sign in again.");
        }
        await tx.authSession.create({
          data: {
            id: sessionId,
            userId: user.id,
            expiresAt,
            ipAddress: metadata.ipAddress
              ? String(metadata.ipAddress).slice(0, 100)
              : null,
            userAgent: metadata.userAgent
              ? String(metadata.userAgent).slice(0, 500)
              : null,
            activeRole,
            authenticationMethod: emailProof ? 'EMAIL_OTP' : 'PASSWORD',
          },
        });

        const sessionsToKeep = Math.max(0, limit - 1);
        const olderSessions = await tx.authSession.findMany({
          where: {
            userId: user.id,
            id: { not: sessionId },
            revokedAt: null,
            expiresAt: { gt: new Date() },
          },
          orderBy: { createdAt: "desc" },
          select: { id: true },
        });
        const sessionsToRevoke = olderSessions.slice(sessionsToKeep);
        if (sessionsToRevoke.length === 0) return;

        await tx.authSession.updateMany({
          where: { id: { in: sessionsToRevoke.map(session => session.id) } },
          data: {
            revokedAt: new Date(),
            revocationReason: "NEW_LOGIN",
          },
        });
        await createAuditLog(tx, {
          action: "SESSION_REPLACED",
          entityType: "AUTH_SESSION",
          entityId: sessionId,
          actor: user,
          targetUserId: user.id,
          oldValues: { revokedSessionCount: sessionsToRevoke.length },
          newValues: { activeSessionLimit: limit },
          reason: "A newer login exceeded the account's active session limit.",
          metadata,
        });
      }, { isolationLevel: "Serializable" });
      return token;
    } catch (error) {
      if (error.code !== "P2034" || attempt === 2) throw error;
    }
  }
  throw new ApiError(500, "Unable to create a secure login session.");
};

/**
 * Register User
 */
const registerUser = async (userData, managedCreation = null) => {
  let {
    firstName, lastName, organizationName, email, password, country, phone,
    accountType, addressLine, city, state, addressCountry, postalCode,
  } = userData;

  // Validate Input
  if (
    !email
    || !country || !phone || !accountType || !state || !addressCountry
  ) {
    throw new ApiError(400, "Email, phone, account type, state and country are required.");
  }

  accountType = requireEnum(accountType, "Account type", ["INDIVIDUAL", "ORGANISATION"]);
  if (accountType === "ORGANISATION") {
    organizationName = requireString(organizationName, "Organisation name", { max: 160 });
    firstName = organizationName;
    lastName = "";
  } else {
    firstName = requireString(firstName, "First name", { max: 80 });
    lastName = requireString(lastName, "Last name", { max: 80 });
    organizationName = null;
  }
  email = requireString(email, "Email", { max: 254 }).toLowerCase();
  password = require('node:crypto').randomBytes(48).toString('base64');
  addressLine = addressLine ? requireString(addressLine, "Address", { max: 300 }) : null;
  city = city ? requireString(city, "City", { max: 100 }) : null;
  state = requireString(state, "State", { max: 100 });
  addressCountry = requireString(addressCountry, "Address country", { max: 100 });
  postalCode = postalCode ? requireString(postalCode, "Postal code", { max: 20 }) : null;
  phone = requireString(phone, "Phone", { max: 30 });
  country = requireString(String(country).toUpperCase(), "Country", { min: 2, max: 2 });

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new ApiError(400, "A valid email address is required.");
  }
  const emailSuggestion = suggestedEmail(email);
  if (emailSuggestion) throw new ApiError(400, `Check your email address. Did you mean ${emailSuggestion}?`);

  if (!getCountries().includes(country)) {
    throw new ApiError(400, "Select a valid country.");
  }
  const parsedPhone = parsePhoneNumberFromString(phone, country);
  if (
    !parsedPhone?.isValid() ||
    !CONSUMER_PHONE_TYPES.has(parsedPhone.getType())
  ) {
    throw new ApiError(
      400,
      "Enter a valid consumer mobile or landline number for the selected country."
    );
  }
  phone = parsedPhone.number;

  // Check Existing User
  const existingUser = await prisma.user.findUnique({
    where: {
      email,
    },
  });

  if (existingUser) {
    throw new ApiError(409, "User already exists.");
  }

  // Hash Password
  const hashedPassword = await bcrypt.hash(password, 10);

  // Create User
  const user = await prisma.$transaction(async tx => {
    if (!managedCreation) await require('./emailOtp.service').consumeProof(tx, userData.emailProof, email, 'REGISTER_USER');
    const created = await tx.user.create({
      data: {
        firstName, lastName, email, password: hashedPassword,
        emailVerifiedAt: managedCreation ? null : new Date(), isVerified: !managedCreation, phone,
        ...(managedCreation ? managedCreation.data : {}),
        certificateDisplayName: accountType === "INDIVIDUAL" ? `${firstName} ${lastName}`.trim() : null,
        certificateTitle: null, certificateCustomTitle: null,
        accountType, organizationName, designation: null,
        addressLine, city, state, addressCountry, postalCode, gstNumber: null,
      },
    });
    if (managedCreation) await managedCreation.audit(tx, created);
    return created;
  });

  // Remove Password
  const { password: _, ...userWithoutPassword } = user;

  return userWithoutPassword;
};

/**
 * Login User
 */
const loginUser = async (email, password, portal = "USER", metadata = {}, turnstileToken) => {
  if (String(portal || 'USER').toUpperCase() === 'USER') throw new ApiError(400, 'Use an email verification code to sign in as a participant.');
  // Validate Input
  if (!email || !password) {
    throw new ApiError(400, "Email and Password are required.");
  }

  email = String(email).trim().toLowerCase();
  portal = requireEnum(
    String(portal || "USER").toUpperCase(),
    "Login portal",
    ["USER", "TRAINER", "ADMIN"]
  );
  const challengeRequired = await turnstile.requiresLoginChallengeForPortal(
    portal,
    email,
    metadata.ipAddress
  );
  if (challengeRequired) {
    await turnstile.verifyTurnstile(turnstileToken, metadata.ipAddress);
  }

  // Find User
  const user = await prisma.user.findUnique({
    where: {
      email,
    },
    include: {
      trainerProfile: {
        select: {
          reviewReason: true,
          reviewedAt: true,
          submittedAt: true,
        },
      },
      totpCredential: { select: { verifiedAt: true } },
      roleGrants: { select: { role: true } },
      assessorAccount: { select: { id: true, isActive: true } },
    },
  });

  if (!user) {
    await turnstile.recordFailedLogin(email, metadata.ipAddress);
    throw new ApiError(401, "Invalid email or password.");
  }

  if (!user.isActive) {
    throw new ApiError(403, "Account has been deactivated. Contact a Super Admin.");
  }

  // Compare Password
  const isPasswordCorrect = await bcrypt.compare(
    password,
    user.password
  );

  if (!isPasswordCorrect) {
    await turnstile.recordFailedLogin(email, metadata.ipAddress);
    throw new ApiError(401, "Invalid email or password.");
  }

  if (!user.emailVerifiedAt || !user.isVerified) {
    throw new ApiError(403, "Verify your email address before signing in. You can request a new verification email from the login page.");
  }

  const roles = uniqueRoles(user);
  if (!isAllowedRoleCombination(roles)) {
    throw new ApiError(403, "This account has conflicting administrator access. Contact a Super Admin.");
  }
  const activeRole = portalRole(portal, roles);
  if (!activeRole) throw new ApiError(403, "This account does not have access to the selected workspace.");

  await turnstile.clearFailedLogins(email, metadata.ipAddress);
  const totpRequired = ["ADMIN", "SUPER_ADMIN"].includes(activeRole);
  if (totpRequired && user.totpCredential?.verifiedAt) {
    return {
      requiresTotp: true,
      totpToken: await authSecurity.stepToken({ ...user, role: activeRole }, "TOTP_AUTH"),
    };
  }
  if (totpRequired) {
    return {
      requiresTotpEnrollment: true,
      enrollmentToken: await authSecurity.stepToken({ ...user, role: activeRole }, "TOTP_ENROLL"),
    };
  }

  const token = await createLoginSession(user, metadata, activeRole);

  // Remove Password
  const { password: _, totpCredential: __, ...userWithoutPassword } = user;

  return {
    user: withRoles(userWithoutPassword, activeRole),
    token,
  };
};

const revokeSession = async (sessionId, reason = "LOGOUT") => {
  if (!sessionId) return;
  await prisma.authSession.updateMany({
    where: { id: String(sessionId), revokedAt: null },
    data: { revokedAt: new Date(), revocationReason: reason },
  });
};

const getCurrentUser = async (userId, activeRole) => {
  const user = await prisma.user.findUnique({
    where: { id: Number(userId) },
    select: {
      id: true, firstName: true, lastName: true, email: true, phone: true,
      role: true, accountType: true, organizationName: true,
      isActive: true, accountStatus: true, trainerVerificationStatus: true,
      emailVerifiedAt: true,
      roleGrants: { select: { role: true } },
      assessorAccount: { select: { id: true, isActive: true } },
    },
  });
  if (!user?.isActive) throw new ApiError(401, "This session is no longer valid.");
  return withRoles(user, activeRole || user.role);
};

const switchRole = async (userId, requestedRole, metadata = {}) => {
  const role = requireEnum(String(requestedRole || "").toUpperCase(), "Workspace", ["USER", "TRAINER", "ADMIN", "SUPER_ADMIN"]);
  if (["ADMIN", "SUPER_ADMIN"].includes(role)) {
    throw new ApiError(403, "Administrator access requires a fresh sign-in and authenticator check.");
  }
  const user = await prisma.user.findUnique({
    where: { id: Number(userId) },
    include: { roleGrants: { select: { role: true } }, assessorAccount: { select: { id: true, isActive: true } } },
  });
  if (!user?.isActive || !uniqueRoles(user).includes(role)) throw new ApiError(403, "This workspace is not available to your account.");
  if (!isAllowedRoleCombination(uniqueRoles(user))) throw new ApiError(403, "This account has conflicting administrator access. Contact a Super Admin.");
  if (role === "TRAINER" && user.trainerVerificationStatus !== "VERIFIED") throw new ApiError(403, "Trainer verification must be approved before opening this workspace.");
  const token = await createLoginSession(user, metadata, role);
  const { password: _, ...safeUser } = user;
  return { token, user: withRoles(safeUser, role) };
};

module.exports = {
  registerUser,
  loginUser,
  revokeSession,
  sessionLimitFor,
  createLoginSession,
  getCurrentUser,
  switchRole,
};
