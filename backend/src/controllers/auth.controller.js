const authService = require("../services/auth.service");
const jwt = require("jsonwebtoken");

const ApiResponse = require("../utils/apiResponse");
const asyncHandler = require("../utils/asyncHandler");
const { getAuditMetadata } = require("../utils/audit");
const authSecurity = require("../services/authSecurity.service");
const turnstile = require("../services/turnstile.service");
const DEVELOPMENT_TURNSTILE_SITE_KEY = "1x00000000000000000000AA";
const emailVerification = require("../services/emailVerification.service");

const setSessionCookie = (res, token) => {
  const decoded = jwt.decode(token);
  res.cookie("iqas_token", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    maxAge: Math.max(0, decoded.exp * 1000 - Date.now()),
    path: "/",
  });
};

/**
 * Register
 */
const register = asyncHandler(async (req, res) => {
  await turnstile.verifyTurnstile(req.body.turnstileToken, req.ip);
  const user = await authService.registerUser(req.body);

  return res.status(201).json(
    new ApiResponse(
      201,
      user,
      "User registered successfully."
    )
  );
});

/**
 * Login
 */
const login = asyncHandler(async (req, res) => {
  const { email, password, portal, turnstileToken } = req.body;

  const result = await authService.loginUser(
    email,
    password,
    portal,
    getAuditMetadata(req),
    turnstileToken
  );

  if (!result.token) {
    return res.status(200).json(new ApiResponse(200, result, "Additional verification required."));
  }
  const { token, user } = result;
  setSessionCookie(res, token);

  return res.status(200).json(
    new ApiResponse(
      200,
      { user },
      "Login successful."
    )
  );
});

const config = asyncHandler(async (_req, res) => {
  const turnstileSiteKey = process.env.TURNSTILE_SITE_KEY
    || (process.env.NODE_ENV !== "production" ? DEVELOPMENT_TURNSTILE_SITE_KEY : null);
  res.json(new ApiResponse(200, { turnstileSiteKey }, "Authentication configuration."));
});

const loginChallengeStatus = asyncHandler(async (req, res) => {
  const portal = String(req.body.portal || "USER").toUpperCase();
  res.json(new ApiResponse(200, {
    required: await turnstile.requiresLoginChallengeForPortal(
      portal,
      req.body.email,
      req.ip
    ),
  }, "Login security status."));
});

const recoveryChallengeStatus = asyncHandler(async (req, res) => {
  res.json(new ApiResponse(200, {
    required: await turnstile.requiresRecoveryChallenge(req.body.token, req.ip),
  }, "Recovery security status."));
});

const totpEnrollmentStart = asyncHandler(async (req, res) => {
  const setup = await authSecurity.beginTotpEnrollment(req.body.enrollmentToken);
  res.json(new ApiResponse(200, setup, "Authenticator enrollment started."));
});

const totpEnrollmentVerify = asyncHandler(async (req, res) => {
  const { user, recoveryCodes, activeRole, credentialId } = await authSecurity.completeTotpEnrollment(req.body.enrollmentToken, req.body.code);
  const token = await authService.createLoginSession(user, getAuditMetadata(req), activeRole, credentialId);
  setSessionCookie(res, token);
  const { password: _, roleGrants, ...safeUserBase } = user;
  const safeUser = { ...safeUserBase, role: activeRole, roles: [...new Set([user.role, ...(roleGrants || []).map(grant => grant.role)])] };
  return res.json(new ApiResponse(200, { user: safeUser, recoveryCodes }, "Authenticator enabled and login complete."));
});

const totpVerify = asyncHandler(async (req, res) => {
  const { user, recoveryCodeUsed, activeRole, credentialId } = await authSecurity.verifyTotpLogin(req.body.totpToken, req.body.code);
  const token = await authService.createLoginSession(user, getAuditMetadata(req), activeRole, credentialId);
  setSessionCookie(res, token);
  const { password: _, roleGrants, ...safeUserBase } = user;
  const safeUser = { ...safeUserBase, role: activeRole, roles: [...new Set([user.role, ...(roleGrants || []).map(grant => grant.role)])] };
  res.json(new ApiResponse(200, { user: safeUser, recoveryCodeUsed }, "Login successful."));
});

const requestPasswordReset = asyncHandler(async (req, res) => {
  await turnstile.verifyTurnstile(req.body.turnstileToken, req.ip);
  await authSecurity.requestPasswordReset(req.body.email);
  res.json(new ApiResponse(200, null, "If that account exists, a recovery email has been sent."));
});

const resetPassword = asyncHandler(async (req, res) => {
  const challengeRequired = await turnstile.requiresRecoveryChallenge(req.body.token, req.ip);
  if (challengeRequired) {
    await turnstile.verifyTurnstile(req.body.turnstileToken, req.ip);
  }
  try {
    await authSecurity.resetPassword(req.body.token, req.body.password);
    await turnstile.clearFailedRecoveryActions(req.body.token, req.ip);
  } catch (error) {
    await turnstile.recordFailedRecoveryAction(req.body.token, req.ip);
    throw error;
  }
  res.json(new ApiResponse(200, null, "Password reset successfully."));
});

const changePassword = asyncHandler(async (req, res) => {
  if (req.user.role === 'USER') throw new (require('../utils/apiError'))(403, 'Participant accounts use email codes, not passwords.');
  await authSecurity.changePassword(req.user.id, req.body.currentPassword, req.body.newPassword);
  res.clearCookie("iqas_token", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
  });
  res.json(new ApiResponse(200, null, "Password changed. For your security, sign in again on every device."));
});

const verifyEmail = asyncHandler(async (req, res) => {
  await emailVerification.verify(req.params.kind, req.params.token);
  res.json(new ApiResponse(200, null, "Email address verified. You can now sign in."));
});

const resendVerification = asyncHandler(async (req, res) => {
  await turnstile.verifyTurnstile(req.body.turnstileToken, req.ip);
  await emailVerification.resend(String(req.body.kind || "user").toLowerCase(), req.body.email);
  res.json(new ApiResponse(200, null, "If an unverified account exists, a new verification email has been sent."));
});

const logout = asyncHandler(async (req, res) => {
  await authService.revokeSession(req.session?.id, "LOGOUT");
  res.clearCookie("iqas_token", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
  });
  return res.status(200).json(new ApiResponse(200, null, "Logout successful."));
});

const me = asyncHandler(async (req, res) => {
  res.json(new ApiResponse(200, await authService.getCurrentUser(req.user.id, req.user.role), "Current session."));
});

const switchRole = asyncHandler(async (req, res) => {
  if (req.session.authenticationMethod === 'EMAIL_OTP' || req.body.role === 'USER') throw new (require('../utils/apiError'))(403, 'Sign in through the selected portal to verify its required credentials.');
  const result = await authService.switchRole(req.user.id, req.body.role, getAuditMetadata(req));
  setSessionCookie(res, result.token);
  res.json(new ApiResponse(200, { user: result.user }, "Workspace changed."));
});

module.exports = {
  register,
  login,
  me,
  switchRole,
  logout,
  config,
  loginChallengeStatus,
  recoveryChallengeStatus,
  totpEnrollmentStart,
  totpEnrollmentVerify,
  totpVerify,
  requestPasswordReset,
  resetPassword,
  changePassword,
  verifyEmail,
  resendVerification,
};
