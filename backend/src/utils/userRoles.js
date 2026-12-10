const uniqueRoles = (user) => {
  const roles = [user?.role, ...(user?.roleGrants || []).map(grant => grant.role)].filter(Boolean);
  return [...new Set(roles)];
};

const PRIVILEGED_ROLES = new Set(["ADMIN", "SUPER_ADMIN"]);
const hasPrivilegedRole = roles => roles.some(role => PRIVILEGED_ROLES.has(role));
const isAllowedRoleCombination = roles => !hasPrivilegedRole(roles) || roles.length === 1;

const portalRole = (portal, roles) => {
  if (portal === "ADMIN") {
    if (roles.includes("SUPER_ADMIN")) return "SUPER_ADMIN";
    if (roles.includes("ADMIN")) return "ADMIN";
    return null;
  }
  return roles.includes(portal) ? portal : null;
};

const withRoles = (user, activeRole = user?.role) => ({
  ...user,
  role: activeRole,
  roles: uniqueRoles(user),
  roleGrants: undefined,
});

module.exports = { uniqueRoles, portalRole, withRoles, hasPrivilegedRole, isAllowedRoleCombination };
