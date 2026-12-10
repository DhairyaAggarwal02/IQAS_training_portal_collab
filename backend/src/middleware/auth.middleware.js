const jwt = require("jsonwebtoken");

const ApiError = require("../utils/apiError");
const prisma = require("../db/prisma");
const { isAllowedRoleCombination } = require("../utils/userRoles");

/**
 * Verify JWT Token
 */
const verifyToken = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    const cookieToken = (req.headers.cookie || "")
      .split(";")
      .map((part) => part.trim().split("="))
      .find(([name]) => name === "iqas_token")?.[1];

    if ((!authHeader || !authHeader.startsWith("Bearer ")) && !cookieToken) {
      throw new ApiError(401, "Access denied. Token not found.");
    }

    const token = cookieToken
      ? decodeURIComponent(cookieToken)
      : authHeader.slice(7).trim();

    if (!token) {
      throw new ApiError(401, "Access denied. Token not found.");
    }

    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET
    );

    if (!decoded.sid) {
      throw new ApiError(401, "Your session is no longer valid. Please sign in again.");
    }

    const session = await prisma.authSession.findUnique({
      where: { id: String(decoded.sid) },
      select: {
        id: true,
        userId: true,
        expiresAt: true,
        revokedAt: true,
        revocationReason: true,
        activeRole: true,
        authenticationMethod: true,
        createdAt: true,
        user: {
          select: {
            id: true, email: true, role: true, isActive: true, managementMode: true,
            accountStatus: true, trainerVerificationStatus: true,
            roleGrants: { select: { role: true } },
          },
        },
      },
    });

    if (!session || session.userId !== Number(decoded.id)) {
      throw new ApiError(401, "Your session is no longer valid. Please sign in again.");
    }
    if (session.revokedAt) {
      const messages = {
        NEW_LOGIN: "You were signed out because this account was signed in somewhere else.",
        ROLE_CHANGED: "Your permissions changed. Please sign in again.",
        ACCOUNT_DEACTIVATED: "Your account has been deactivated.",
      };
      const message = messages[session.revocationReason]
        || "Your session has been revoked. Please sign in again.";
      throw new ApiError(401, message);
    }
    if (session.expiresAt <= new Date()) {
      throw new ApiError(401, "Your session has expired. Please sign in again.");
    }

    const currentUser = session.user;
    if (currentUser?.managementMode === 'ADMIN_MANAGED') throw new ApiError(403, 'This account is managed by your administrator. Request a handover to sign in yourself.');
    if (!currentUser) {
      throw new ApiError(401, "Account no longer exists.");
    }
    if (!currentUser.isActive) {
      throw new ApiError(403, "Account has been deactivated.");
    }

    const availableRoles = [...new Set([currentUser.role, ...currentUser.roleGrants.map(grant => grant.role)])];
    if (!isAllowedRoleCombination(availableRoles)) {
      throw new ApiError(403, "This account has conflicting administrator access. Contact a Super Admin.");
    }
    const activeRole = session.activeRole || decoded.role || currentUser.role;
    if ((session.authenticationMethod === 'EMAIL_OTP' && activeRole !== 'USER') || (activeRole === 'USER' && session.authenticationMethod !== 'EMAIL_OTP')) throw new ApiError(401, 'Sign in using the required credentials for this portal.');
    if (!availableRoles.includes(activeRole)) {
      throw new ApiError(401, "Your permissions changed. Please sign in again.");
    }
    req.user = { ...currentUser, role: activeRole, roles: availableRoles, roleGrants: undefined };
    req.session = session;

    next();
  } catch (error) {
    if (error instanceof ApiError) {
      return next(error);
    }
    if (["JsonWebTokenError", "TokenExpiredError", "NotBeforeError", "URIError"].includes(error.name)) {
      return next(new ApiError(401, "Invalid or expired token."));
    }
    next(error);
  }
};

/**
 * Role Authorization Middleware
 */
const authorizeRoles = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return next(new ApiError(401, "Authentication is required."));
    }
    if (!roles.includes(req.user.role)) {
      return next(
        new ApiError(
          403,
          "You are not authorized to access this resource."
        )
      );
    }

    next();
  };
};

const requireRecentAdminLogin = (req, _res, next) => {
  const ageMs = Date.now() - new Date(req.session?.createdAt || 0).getTime();
  if (!Number.isFinite(ageMs) || ageMs > 15 * 60 * 1000) {
    return next(new ApiError(403, "For your security, sign out and sign in again before making this sensitive change."));
  }
  return next();
};

const requireVerifiedTrainer = (req, _res, next) => {
  if (req.user?.role !== "TRAINER" || req.user.trainerVerificationStatus !== "VERIFIED") {
    return next(new ApiError(403, "Trainer verification must be approved before using delivery tools."));
  }
  return next();
};

module.exports = {
  verifyToken,
  authorizeRoles,
  requireRecentAdminLogin,
  requireVerifiedTrainer,
};
