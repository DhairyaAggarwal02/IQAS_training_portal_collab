const jwt = require("jsonwebtoken");
const prisma = require("../db/prisma");
const ApiError = require("../utils/apiError");
const { uniqueRoles, hasPrivilegedRole } = require("../utils/userRoles");

module.exports = async (req, _res, next) => {
  try {
    const token = (req.headers.cookie || "").split(";").map(part => part.trim().split("=")).find(([name]) => name === "iqas_assessor_token")?.[1];
    if (!token) throw new ApiError(401, "Please sign in to the assessor portal.");
    const decoded = jwt.verify(decodeURIComponent(token), process.env.JWT_SECRET);
    if (decoded.kind !== "ASSESSOR" || !decoded.sid) throw new ApiError(401, "Invalid assessor session.");
    const session = await prisma.assessorAuthSession.findUnique({
      where: { id: decoded.sid },
      include: { account: { include: { user: { include: { roleGrants: { select: { role: true } } } } } } },
    });
    if (!session || session.accountId !== Number(decoded.id) || session.revokedAt || session.expiresAt <= new Date()) throw new ApiError(401, "Your assessor portal session has expired. Please sign in again.");
    if (!session.account.isActive || (session.account.user && !session.account.user.isActive)) throw new ApiError(403, "This account has been deactivated.");
    if (session.account.user?.managementMode === 'ADMIN_MANAGED') throw new ApiError(403, 'This account is managed by your administrator.');
    if (session.account.user && hasPrivilegedRole(uniqueRoles(session.account.user))) {
      throw new ApiError(403, "Administrator accounts are dedicated and cannot use assessor access.");
    }
    req.assessor = session.account;
    req.assessorSession = session;
    next();
  } catch (error) {
    if (["JsonWebTokenError", "TokenExpiredError", "NotBeforeError", "URIError"].includes(error.name)) return next(new ApiError(401, "Your assessor portal session has expired. Please sign in again."));
    next(error);
  }
};
