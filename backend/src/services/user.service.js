const prisma = require("../db/prisma");
const { revokeIdentitySessions, lockIdentity } = require("./sessionSecurity.service");
const ApiError = require("../utils/apiError");
const {
  requirePositiveInteger,
  requireEnum,
  requireString,
  optionalEmail,
} = require("../utils/inputValidation");
const { createAuditLog } = require("../utils/audit");
const { parsePhoneNumberFromString } = require("libphonenumber-js/max");
const { hasPrivilegedRole, isAllowedRoleCombination } = require("../utils/userRoles");

const CONSUMER_PHONE_TYPES = new Set(["MOBILE", "FIXED_LINE", "FIXED_LINE_OR_MOBILE"]);
const hasRole = (user, role) => [user?.role, ...(user?.roleGrants || []).map(grant => grant.role)].includes(role);

const getAllUsers = async (options = {}) => {
  const users = await prisma.user.findMany({
    where: options.where,
    take: options.take,
    skip: options.skip,
    select: {
      managementMode: true, managedById: true,
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      phone: true,
      certificateDisplayName: true,
      certificateTitle: true,
      certificateCustomTitle: true,
      accountType: true,
      organizationName: true,
      designation: true,
      addressLine: true,
      city: true,
      state: true,
      addressCountry: true,
      postalCode: true,
      gstNumber: true,
      role: true,
      roleGrants: { select: { role: true } },
      isActive: true,
      isVerified: true,
      accountStatus: true,
      trainerVerificationStatus: true,
      createdAt: true,
      updatedAt: true,
      assessorAccount: {
        select: {
          isAssessor: true,
          promotedAt: true,
          applications: {
            select: { pathway: true, status: true, createdAt: true },
            orderBy: { createdAt: "desc" },
          },
        },
      },
      _count: { select: { applications: true } },
      totpCredential: { select: { verifiedAt: true } },
    },
    orderBy: options.orderBy || [{ createdAt: "desc" }, { id: "desc" }],
  });

  return users.map(({ totpCredential, roleGrants, _count, ...user }) => ({
    ...user,
    roles: [...new Set([user.role, ...roleGrants.map(grant => grant.role)])],
    totpEnabled: Boolean(totpCredential?.verifiedAt),
    generalTrainingApplicationCount: _count.applications,
    certificateDisplayName:
      [user.role, ...roleGrants.map(grant => grant.role)].includes("USER") && user.accountType === "INDIVIDUAL"
        ? user.certificateDisplayName
        : null,
  }));
};

const getAccountDirectory = async query => {
  const role = roles => ({ OR: [{ role: { in: roles } }, { roleGrants: { some: { role: { in: roles } } } }] });
  const pathway = value => ({ assessorAccount: { is: { isAssessor: false, applications: { some: { pathway: value } } } } });
  const recentDays = [1, 7, 30].includes(Number(query.recentDays)) ? Number(query.recentDays) : 7;
  const sections = {
    general: { AND: [role(['USER']), { OR: [{ assessorAccount: { is: null } }, { applications: { some: {} } }] }] },
    trainers: role(['TRAINER']),
    admins: role(['ADMIN', 'SUPER_ADMIN']),
    assessors: { assessorAccount: { is: { isAssessor: true } } },
    'assessor-accounts': pathway('ASSESSOR_TRAINING'),
    'induction-accounts': pathway('INDUCTION'),
    recent: { createdAt: { gte: new Date(Date.now() - recentDays * 86400_000) } },
  };
  const section = Object.hasOwn(sections, query.section) ? query.section : 'general';
  const pageSize = 25;
  const requestedPage = Math.min(100000, Math.max(1, Math.floor(Number(query.page) || 1)));
  const search = String(query.search || '').trim().slice(0, 200);
  const clauses = [sections[section]];
  // Split names into words so searching a full name still matches separate columns.
  for (const word of search.split(/\s+/).filter(Boolean).slice(0, 10)) clauses.push({ OR: ['firstName', 'lastName', 'email', 'phone', 'organizationName'].map(field => ({ [field]: { contains: word, mode: 'insensitive' } })) });
  if (['INDIVIDUAL', 'ORGANISATION'].includes(query.accountType)) clauses.push({ accountType: query.accountType });
  if (['ACTIVE', 'INACTIVE'].includes(query.activity)) clauses.push({ isActive: query.activity === 'ACTIVE' });
  const where = { AND: clauses };
  const [total, totalAccounts, sectionEntries] = await Promise.all([
    prisma.user.count({ where }), prisma.user.count(),
    Promise.all(Object.entries(sections).map(async ([key, value]) => [key, await prisma.user.count({ where: value })])),
  ]);
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(requestedPage, pageCount);
  const orderBy = query.sort === 'NAME' ? [{ firstName: 'asc' }, { lastName: 'asc' }, { id: 'asc' }] : [{ createdAt: query.sort === 'JOINED_ASC' ? 'asc' : 'desc' }, { id: 'asc' }];
  const users = await getAllUsers({ where, orderBy, take: pageSize, skip: (page - 1) * pageSize });
  return { users, total, totalAccounts, page, pageSize, pageCount, counts: Object.fromEntries(sectionEntries) };
};

const getUserById = async (id) => {
  const user = await prisma.user.findUnique({
    where: {
      id: Number(id),
    },
    select: {
      managementMode: true, managedById: true, managementContact: true,
      managementReason: true, managementConsent: true, managedSince: true, handoverRequestedAt: true,
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      phone: true,
      certificateDisplayName: true,
      certificateTitle: true,
      certificateCustomTitle: true,
      accountType: true,
      organizationName: true,
      designation: true,
      addressLine: true,
      city: true,
      state: true,
      addressCountry: true,
      postalCode: true,
      gstNumber: true,
      role: true,
      roleGrants: { select: { role: true } },
      isActive: true,
      isVerified: true,
      accountStatus: true,
      trainerVerificationStatus: true,
      createdAt: true,
      updatedAt: true,
      trainerProfile: {
        select: {
          resumeOriginalName: true,
          expertise: true,
          yearsExperience: true,
          termsVersion: true,
          termsAcceptedAt: true,
          reviewReason: true,
          reviewedAt: true,
          submittedAt: true,
        },
      },
      assessorAccount: {
        select: {
          certificateName: true,
          applicationTypes: true,
          isAssessor: true,
          promotedAt: true,
          applications: {
            select: { pathway: true, status: true, reviewReason: true, createdAt: true },
            orderBy: { createdAt: "desc" },
          },
        },
      },
      organizationMembers: {
        where: { isActive: true },
        orderBy: { fullName: "asc" },
        select: {
          id: true,
          fullName: true,
          email: true,
          certificateDisplayName: true,
          certificateTitle: true,
          certificateCustomTitle: true,
          isActive: true,
          createdAt: true,
          updatedAt: true,
        },
      },
      totpCredential: { select: { verifiedAt: true } },
    },
  });

  if (!user) {
    throw new ApiError(404, "User not found.");
  }

  const { roleGrants, ...userWithoutGrants } = user;
  return {
    ...userWithoutGrants,
    roles: [...new Set([user.role, ...roleGrants.map(grant => grant.role)])],
    totpEnabled: Boolean(user.totpCredential?.verifiedAt),
    totpRequired: roleGrants.some(grant => ["ADMIN", "SUPER_ADMIN"].includes(grant.role)) || ["ADMIN", "SUPER_ADMIN"].includes(user.role),
    totpCredential: undefined,
    certificateDisplayName:
      [user.role, ...roleGrants.map(grant => grant.role)].includes("USER") && user.accountType === "INDIVIDUAL"
        ? user.certificateDisplayName
        : null,
  };
};

const getAllTrainers = async () => {
  const trainers = await prisma.user.findMany({
    where: {
      OR: [{ role: "TRAINER" }, { roleGrants: { some: { role: "TRAINER" } } }],
      isActive: true,
      trainerVerificationStatus: "VERIFIED",
    },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      phone: true,
    },
    orderBy: {
      firstName: "asc",
    },
  });

  return trainers;
};

const updateUserRoles = async (id, requestedRoles, actor, metadata, reason) => {
  const userId = requirePositiveInteger(id, "User ID");
  if (actor.role !== "SUPER_ADMIN") throw new ApiError(403, "Only a Super Admin can manage account access.");
  if (!Array.isArray(requestedRoles) || !requestedRoles.length) throw new ApiError(400, "Choose at least one role.");
  const roles = [...new Set(requestedRoles.map(role => requireEnum(role, "Role", ["USER", "TRAINER", "ADMIN", "SUPER_ADMIN"])))];
  if (!isAllowedRoleCombination(roles)) {
    throw new ApiError(400, "Admin and Super Admin accounts must be dedicated and cannot also be participants or trainers.");
  }
  const normalizedReason = requireString(reason, "Reason", { max: 1000 });
  return prisma.$transaction(async tx => {
    await lockIdentity(tx, userId);
    const user = await tx.user.findUnique({ where: { id: userId }, include: { roleGrants: true } });
    if (!user) throw new ApiError(404, "User not found.");
    const oldRoles = [...new Set([user.role, ...user.roleGrants.map(grant => grant.role)])];
    if (user.managementMode === 'ADMIN_MANAGED' && roles.some(role => role !== 'USER')) throw new ApiError(409, 'Hand over this managed account before changing its access roles.');
    const enteringPrivilegedAccess = hasPrivilegedRole(roles) && !hasPrivilegedRole(oldRoles);
    if (enteringPrivilegedAccess) {
      const [applications, assessorAccount, trainerProfile, organisationMembers] = await Promise.all([
        tx.application.count({ where: { userId } }),
        tx.assessorAccount.count({ where: { userId } }),
        tx.trainerVerificationProfile.count({ where: { trainerId: userId } }),
        tx.organizationMember.count({ where: { organizationUserId: userId } }),
      ]);
      if (applications || assessorAccount || trainerProfile || organisationMembers || oldRoles.includes("TRAINER")) {
        throw new ApiError(409, "This account already has participant, trainer, or assessor activity. Use a dedicated account for administration.");
      }
    }
    if (oldRoles.includes("TRAINER") && !roles.includes("TRAINER")) {
      const assigned = await tx.trainingTrainerAssignment.count({ where: { trainerId: userId } });
      const assessorCourses = await tx.assessorCourse.count({ where: { trainerId: userId } });
      if (assigned || assessorCourses) throw new ApiError(409, "Reassign this trainer's programmes before removing trainer access.");
    }
    if (oldRoles.includes("SUPER_ADMIN") && !roles.includes("SUPER_ADMIN")) {
      const superAdmins = await tx.user.count({ where: { isActive: true, OR: [{ role: "SUPER_ADMIN" }, { roleGrants: { some: { role: "SUPER_ADMIN" } } }] } });
      if (superAdmins <= 1) throw new ApiError(400, "The final active Super Admin role cannot be removed.");
    }
    await tx.userRoleGrant.deleteMany({ where: { userId } });
    await tx.userRoleGrant.createMany({ data: roles.map(role => ({ userId, role })), skipDuplicates: true });
    if (!roles.includes(user.role)) {
      await tx.user.update({ where: { id: userId }, data: { role: roles[0] } });
    }
    if (roles.some(role => ["ADMIN", "SUPER_ADMIN"].includes(role)) === false) {
      await tx.totpCredential.deleteMany({ where: { userId } });
    }
    await revokeIdentitySessions(tx, userId, "ROLE_CHANGED");
    await createAuditLog(tx, {
      action: "ROLE_CHANGED", entityType: "USER", entityId: userId, actor, targetUserId: userId,
      oldValues: { roles: oldRoles }, newValues: { roles }, reason: normalizedReason, metadata,
    });
    return { id: userId, roles };
  });
};

const updateUserRole = async (id, role, actor, metadata, reason) => {
  const userId = requirePositiveInteger(id, "User ID");
  role = requireEnum(role, "Role", ["USER", "TRAINER", "ADMIN", "SUPER_ADMIN"]);
  if (role === "TRAINER") {
    throw new ApiError(403, "Trainer accounts must be created through the trainer invitation and verification process.");
  }
  return prisma.$transaction(async (tx) => {
    await lockIdentity(tx, userId);
    const user = await tx.user.findUnique({
      where: { id: userId },
      include: { roleGrants: { select: { role: true } } },
    });

    if (!user) {
      throw new ApiError(404, "User not found.");
    }

    if (actor.role === "ADMIN") {
      throw new ApiError(
        403,
        "Role changes require a Super Admin."
      );
    }
    if (user.managementMode === 'ADMIN_MANAGED' && role !== 'USER') throw new ApiError(409, 'Hand over this managed account before changing its access roles.');

    const existingRoles = [...new Set([user.role, ...user.roleGrants.map(grant => grant.role)])];
    if (["ADMIN", "SUPER_ADMIN"].includes(role) && !hasPrivilegedRole(existingRoles)) {
      const [applications, assessorAccount, trainerProfile, organisationMembers] = await Promise.all([
        tx.application.count({ where: { userId } }),
        tx.assessorAccount.count({ where: { userId } }),
        tx.trainerVerificationProfile.count({ where: { trainerId: userId } }),
        tx.organizationMember.count({ where: { organizationUserId: userId } }),
      ]);
      if (applications || assessorAccount || trainerProfile || organisationMembers || existingRoles.includes("TRAINER")) {
        throw new ApiError(409, "This account already has participant, trainer, or assessor activity. Use a dedicated account for administration.");
      }
    }

    if (user.role === role) {
      throw new ApiError(400, "The user already has this role.");
    }

    if (
      user.id === Number(actor.id) &&
      user.role === "SUPER_ADMIN" &&
      role !== "SUPER_ADMIN"
    ) {
      const superAdminCount = await tx.user.count({
        where: { role: "SUPER_ADMIN", isActive: true },
      });
      if (superAdminCount === 1) {
        throw new ApiError(400, "The only active Super Admin cannot remove their own role.");
      }
    }

    const updatedUser = await tx.user.update({
      where: {
        id: userId,
      },
      data: {
        role,
        ...(role === "TRAINER" && {
          trainerVerificationStatus: "VERIFIED",
          accountStatus: "ACTIVE",
          emailVerifiedAt: user.emailVerifiedAt || new Date(),
        }),
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
        role: true,
        isActive: true,
        isVerified: true,
        accountStatus: true,
        trainerVerificationStatus: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    await tx.userRoleGrant.deleteMany({ where: { userId } });
    await tx.userRoleGrant.create({ data: { userId, role } });

    await revokeIdentitySessions(tx, userId, "ROLE_CHANGED");

    if (!["ADMIN", "SUPER_ADMIN"].includes(role)) {
      await tx.totpCredential.deleteMany({ where: { userId } });
    }

    await createAuditLog(tx, {
      action: role === "SUPER_ADMIN" ? "SUPER_ADMIN_CREATED" : "ROLE_CHANGED",
      entityType: "USER",
      entityId: userId,
      actor,
      targetUserId: userId,
      oldValues: { role: user.role },
      newValues: { role },
      reason,
      metadata,
    });

    return updatedUser;
  });
};

const getOwnProfile = async (id) => getUserById(id);

const updateOwnProfile = async (id, data) => {
  const userId = requirePositiveInteger(id, "User ID");
  if (data.email !== undefined || data.certificateDisplayName !== undefined) {
    throw new ApiError(403, "Email and Certificate Display Name cannot be edited here.");
  }
  const existing = await prisma.user.findUnique({
    where: { id: userId },
    include: { roleGrants: { select: { role: true } } },
  });
  if (!existing) throw new ApiError(404, "User not found.");
  if (hasRole(existing, "TRAINER")) {
    throw new ApiError(403, "Trainer identity and professional details must be submitted for administrator verification.");
  }

  if (data.accountType !== undefined && data.accountType !== existing.accountType) {
    throw new ApiError(403, "Account Type is locked after registration.");
  }
  const accountType = existing.accountType;

  let firstName;
  let lastName;
  let organizationName;
  if (accountType === "ORGANISATION") {
    organizationName = requireString(data.organizationName, "Organisation name", { max: 160 });
    firstName = organizationName;
    lastName = "";
  } else {
    firstName = requireString(data.firstName, "First name", { max: 80 });
    lastName = requireString(data.lastName, "Last name", { max: 80 });
    organizationName = null;
  }

  const phone = requireString(data.phone, "Phone", { max: 30 });
  const parsedPhone = parsePhoneNumberFromString(phone);
  if (!parsedPhone?.isValid() || !CONSUMER_PHONE_TYPES.has(parsedPhone.getType())) {
    throw new ApiError(400, "Enter a valid international consumer phone number.");
  }
  const state = requireString(data.state, "State", { max: 100 });
  const addressCountry = requireString(data.addressCountry, "Address country", { max: 100 });
  const addressLine = data.addressLine
    ? requireString(data.addressLine, "Address", { max: 300 })
    : null;
  const city = data.city ? requireString(data.city, "City", { max: 100 }) : null;
  const postalCode = data.postalCode
    ? requireString(data.postalCode, "Postal code", { max: 20 })
    : null;

  return prisma.user.update({
    where: { id: userId },
    data: {
      firstName,
      lastName,
      organizationName,
      phone: parsedPhone.number,
      addressLine,
      city,
      state,
      addressCountry,
      postalCode,
    },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      organizationName: true,
      email: true,
      phone: true,
      accountType: true,
      addressLine: true,
      city: true,
      state: true,
      addressCountry: true,
      postalCode: true,
      certificateDisplayName: true,
      role: true,
    },
  });
};

const getOrganizationMembers = async (userId) => {
  const user = await prisma.user.findUnique({
    where: { id: Number(userId) },
    select: { accountType: true },
  });
  if (!user || user.accountType !== "ORGANISATION") {
    throw new ApiError(403, "Organisation membership is available only to organisation accounts.");
  }
  return prisma.organizationMember.findMany({
    where: { organizationUserId: Number(userId), isActive: true },
    orderBy: { fullName: "asc" },
  });
};

const addOrganizationMember = async (userId, data) => {
  const user = await prisma.user.findUnique({
    where: { id: Number(userId) },
    select: { accountType: true },
  });
  if (!user || user.accountType !== "ORGANISATION") {
    throw new ApiError(403, "Organisation membership is available only to organisation accounts.");
  }
  const fullName = requireString(data.fullName, "Member full name", { max: 160 });
  const certificateDisplayName = requireString(
    data.certificateDisplayName || fullName,
    "Member certificate display name",
    { max: 120 }
  );
  const email = optionalEmail(data.email, "Member email");
  const { certificateTitle, certificateCustomTitle } = normalizeCertificateTitle(data.certificateTitle, data.certificateCustomTitle);
  return prisma.organizationMember.create({
    data: {
      organizationUserId: Number(userId),
      fullName,
      email,
      certificateDisplayName,
      certificateTitle,
      certificateCustomTitle,
    },
  });
};

const normalizeCertificateTitle = (title, customTitle) => {
  const allowed = new Set(["", "Mr.", "Ms.", "Mrs.", "Dr.", "Prof.", "Other"]);
  const normalizedTitle = title == null ? "" : String(title).trim();
  if (!allowed.has(normalizedTitle)) throw new ApiError(400, "Select a valid certificate title.");
  const normalizedCustom = normalizedTitle === "Other"
    ? requireString(customTitle, "Other title", { max: 40 })
    : null;
  return {
    certificateTitle: normalizedTitle || null,
    certificateCustomTitle: normalizedCustom,
  };
};

const updateOwnCertificateTitle = async (id, data) => {
  const userId = requirePositiveInteger(id, "User ID");
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, roleGrants: { select: { role: true } }, accountType: true } });
  if (!user || !hasRole(user, "USER") || user.accountType !== "INDIVIDUAL") {
    throw new ApiError(403, "Certificate title is available only to individual user accounts.");
  }
  const title = normalizeCertificateTitle(data.certificateTitle, data.certificateCustomTitle);
  return prisma.user.update({
    where: { id: userId },
    data: title,
    select: {
      id: true, firstName: true, lastName: true, certificateDisplayName: true,
      certificateTitle: true, certificateCustomTitle: true,
    },
  });
};

const updateOwnOrganizationMemberCertificateTitle = async (userId, memberId, data) => {
  const id = requirePositiveInteger(memberId, "Member ID");
  const member = await prisma.organizationMember.findFirst({
    where: { id, organizationUserId: Number(userId), isActive: true },
  });
  if (!member) throw new ApiError(404, "Organisation member not found.");
  const title = normalizeCertificateTitle(data.certificateTitle, data.certificateCustomTitle);
  return prisma.organizationMember.update({ where: { id }, data: title });
};

const updateOwnTrainerName = async (id, data) => {
  const trainerId = requirePositiveInteger(id, "Trainer ID");
  const firstName = requireString(data.firstName, "First name", { max: 80 });
  const lastName = requireString(data.lastName, "Last name", { max: 80 });
  const trainer = await prisma.user.findUnique({ where: { id: trainerId }, select: { role: true, roleGrants: { select: { role: true } } } });
  if (!trainer || !hasRole(trainer, "TRAINER")) throw new ApiError(403, "Only trainers can use this name update.");
  return prisma.$transaction(async tx => {
    const updated = await tx.user.update({
      where: { id: trainerId },
      data: { firstName, lastName },
      select: { id: true, firstName: true, lastName: true, email: true, role: true },
    });
    await tx.trainerProfileChangeRequest.updateMany({
      where: { trainerId },
      data: { firstName, lastName },
    });
    return updated;
  });
};

const removeOrganizationMember = async (userId, memberId) => {
  const id = requirePositiveInteger(memberId, "Member ID");
  const member = await prisma.organizationMember.findFirst({
    where: { id, organizationUserId: Number(userId), isActive: true },
    include: { _count: { select: { applicationAttendees: true } } },
  });
  if (!member) throw new ApiError(404, "Organisation member not found.");
  if (member._count.applicationAttendees > 0) {
    throw new ApiError(
      400,
      "This member is registered for a training and cannot be deleted."
    );
  }
  return prisma.organizationMember.delete({ where: { id } });
};

const setOwnCertificateDisplayName = async (id, certificateDisplayName, actor, metadata) => {
  const userId = requirePositiveInteger(id, "User ID");
  const normalizedName = requireString(
    certificateDisplayName,
    "Certificate display name",
    { max: 120 }
  );
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        role: true,
        roleGrants: { select: { role: true } },
        accountType: true,
        certificateDisplayName: true,
      },
    });
    if (!user) throw new ApiError(404, "User not found.");
    if (!hasRole(user, "USER") || user.accountType !== "INDIVIDUAL") {
      throw new ApiError(
        403,
        "Certificate identity is available only to individual user accounts."
      );
    }
    if (user.certificateDisplayName) {
      throw new ApiError(
        403,
        "Certificate display name is locked. Contact a Super Admin for corrections."
      );
    }
    const updated = await tx.user.update({
      where: { id: userId },
      data: { certificateDisplayName: normalizedName },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        certificateDisplayName: true,
      },
    });
    await tx.applicationAttendee.updateMany({
      where: {
        organizationMemberId: null,
        application: { userId },
        certificateDisplayName: null,
      },
      data: { certificateDisplayName: normalizedName },
    });
    await createAuditLog(tx, {
      action: "CERTIFICATE_DISPLAY_NAME_CHANGED",
      entityType: "USER",
      entityId: userId,
      actor,
      targetUserId: userId,
      oldValues: { certificateDisplayName: null },
      newValues: { certificateDisplayName: normalizedName },
      reason: "Initial certificate display name set by account holder.",
      metadata,
    });
    return updated;
  });
};

const updateCertificateDisplayName = async (id, certificateDisplayName, actor, metadata, reason) => {
  const userId = requirePositiveInteger(id, "User ID");
  const normalizedName = requireString(
    certificateDisplayName,
    "Certificate display name",
    { max: 120 }
  );
  const normalizedReason = requireString(reason, "Reason", { max: 1000 });

  return prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        role: true,
        roleGrants: { select: { role: true } },
        accountType: true,
        certificateDisplayName: true,
      },
    });
    if (!user) throw new ApiError(404, "User not found.");
    if (!hasRole(user, "USER") || user.accountType !== "INDIVIDUAL") {
      throw new ApiError(
        403,
        "Certificate identity is available only to individual user accounts."
      );
    }
    if (user.certificateDisplayName === normalizedName) {
      throw new ApiError(400, "The certificate display name is unchanged.");
    }
    const updated = await tx.user.update({
      where: { id: userId },
      data: { certificateDisplayName: normalizedName },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        certificateDisplayName: true,
      },
    });
    await createAuditLog(tx, {
      action: "CERTIFICATE_DISPLAY_NAME_CHANGED",
      entityType: "USER",
      entityId: userId,
      actor,
      targetUserId: userId,
      oldValues: { certificateDisplayName: user.certificateDisplayName },
      newValues: { certificateDisplayName: normalizedName },
      reason: normalizedReason,
      metadata,
    });
    return updated;
  });
};

const updateOrganizationMemberCertificateDisplayName = async (
  organizationUserId,
  memberId,
  certificateDisplayName,
  actor,
  metadata,
  reason
) => {
  const userId = requirePositiveInteger(organizationUserId, "Organisation user ID");
  const organizationMemberId = requirePositiveInteger(memberId, "Organisation member ID");
  const normalizedName = requireString(
    certificateDisplayName,
    "Certificate display name",
    { max: 120 }
  );
  const normalizedReason = requireString(reason, "Reason", { max: 1000 });

  return prisma.$transaction(async (tx) => {
    const organization = await tx.user.findUnique({
      where: { id: userId },
      select: { id: true, accountType: true },
    });
    if (!organization) throw new ApiError(404, "Organisation account not found.");
    if (organization.accountType !== "ORGANISATION") {
      throw new ApiError(400, "The selected account is not an organisation.");
    }

    const member = await tx.organizationMember.findFirst({
      where: {
        id: organizationMemberId,
        organizationUserId: userId,
        isActive: true,
      },
    });
    if (!member) throw new ApiError(404, "Organisation member not found.");
    if (member.certificateDisplayName === normalizedName) {
      throw new ApiError(400, "The certificate display name is unchanged.");
    }

    const updated = await tx.organizationMember.update({
      where: { id: organizationMemberId },
      data: { certificateDisplayName: normalizedName },
    });
    await tx.applicationAttendee.updateMany({
      where: { organizationMemberId },
      data: { certificateDisplayName: normalizedName },
    });
    await createAuditLog(tx, {
      action: "CERTIFICATE_DISPLAY_NAME_CHANGED",
      entityType: "ORGANIZATION_MEMBER",
      entityId: organizationMemberId,
      actor,
      targetUserId: userId,
      oldValues: { certificateDisplayName: member.certificateDisplayName },
      newValues: { certificateDisplayName: normalizedName },
      reason: normalizedReason,
      metadata,
    });
    return updated;
  });
};

const updateTrainerActivation = async (id, isActive, actor, metadata, reason) => {
  const userId = requirePositiveInteger(id, "User ID");
  if (typeof isActive !== "boolean") {
    throw new ApiError(400, "isActive must be true or false.");
  }
  const normalizedReason = String(reason || "").trim();
  if (!isActive && !normalizedReason) {
    throw new ApiError(400, "A reason is required to deactivate a trainer.");
  }

  return prisma.$transaction(async (tx) => {
    await lockIdentity(tx, userId);
    const trainer = await tx.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, roleGrants: { select: { role: true } }, isActive: true, accountStatus: true },
    });

    if (!trainer || !hasRole(trainer, "TRAINER")) {
      throw new ApiError(404, "Trainer not found.");
    }

    if (!isActive) {
      const assignedTraining = await tx.training.findFirst({
        where: {
          trainerAssignments: { some: { trainerId: userId } },
          isActive: true,
          status: "ACTIVE",
          endTime: { gt: new Date() },
        },
        select: { title: true },
      });

      if (assignedTraining) {
        throw new ApiError(
          400,
          `Reassign or cancel "${assignedTraining.title}" before deactivating this trainer.`
        );
      }
    }

    const updatedTrainer = await tx.user.update({
      where: { id: userId },
      data: {
        isActive,
        accountStatus: isActive ? "ACTIVE" : "DEACTIVATED",
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
        role: true,
        isActive: true,
        accountStatus: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!isActive) {
      await revokeIdentitySessions(tx, userId, "ACCOUNT_DEACTIVATED");
    }

    await createAuditLog(tx, {
      action: isActive ? "TRAINER_ACTIVATED" : "TRAINER_DEACTIVATED",
      entityType: "USER",
      entityId: userId,
      actor,
      targetUserId: userId,
      oldValues: { isActive: trainer.isActive, accountStatus: trainer.accountStatus },
      newValues: { isActive, accountStatus: isActive ? "ACTIVE" : "DEACTIVATED" },
      reason: normalizedReason || undefined,
      metadata,
    });

    return updatedTrainer;
  });
};

module.exports = {
  getAccountDirectory,
  getAllUsers,
  getUserById,
  getAllTrainers,
  getOwnProfile,
  updateOwnProfile,
  getOrganizationMembers,
  addOrganizationMember,
  removeOrganizationMember,
  setOwnCertificateDisplayName,
  updateCertificateDisplayName,
  updateOrganizationMemberCertificateDisplayName,
  updateUserRole,
  updateUserRoles,
  updateTrainerActivation,
  updateOwnCertificateTitle,
  updateOwnTrainerName,
  updateOwnOrganizationMemberCertificateTitle,
};
