const crypto = require("crypto");
const fs = require("fs/promises");
const fsSync = require("fs");
const path = require("path");
const bcrypt = require("bcryptjs");
const prisma = require("../db/prisma");
const ApiError = require("../utils/apiError");
const { createAuditLog } = require("../utils/audit");
const { requireString, requirePositiveInteger, requireEnum } = require("../utils/inputValidation");
const { sendMail } = require("./mail.service");
const { validateNewPassword } = require("./authSecurity.service");
const { suggestedEmail } = require("../utils/emailAddress");
const { uniqueRoles } = require("../utils/userRoles");
const { configuredRoot } = require("./storageHealth.service");

const privateRoot = configuredRoot();
const resumeDirectory = path.join(privateRoot, "trainer-resumes");
const legacyResumeDirectory = path.resolve(__dirname, "../../uploads/trainer-resumes");
const resolveResume = filename => {
  const safe = path.basename(filename);
  const current = path.join(resumeDirectory, safe);
  return fsSync.existsSync(current) ? current : path.join(legacyResumeDirectory, safe);
};
const TERMS_VERSION = "2026-07-28";
const INVITATION_HOURS = 72;

const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");
const invitationUrlFor = token => `${(process.env.FRONTEND_URL || "http://localhost:3000").replace(/\/$/, "")}/trainer-invitation/${token}`;
const escapeHtml = value => String(value).replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;",
}[character]));
const sendTrainerInvitationMail = async (trainer, invitationUrl) => {
  const name = `${trainer.firstName} ${trainer.lastName}`.trim();
  const result = await sendMail({
    to: trainer.email,
    subject: "IQAS trainer verification invitation",
    text: `Hello ${name},\n\nYou have been invited to join IQAS as a trainer. Complete your trainer profile using this secure link within 72 hours:\n\n${invitationUrl}\n\nIf you were not expecting this invitation, you may ignore this email.`,
    html: `<p>Hello ${escapeHtml(name)},</p><p>You have been invited to join IQAS as a trainer.</p><p><a href="${escapeHtml(invitationUrl)}">Complete your trainer verification</a></p><p>This secure link expires in 72 hours.</p>`,
  });
  return !result?.skipped;
};
const safeTrainer = {
  id: true, firstName: true, lastName: true, email: true, phone: true,
  role: true, isActive: true, accountStatus: true,
  trainerVerificationStatus: true, trainerInvitationExpiresAt: true,
  createdAt: true,
};

const inviteTrainer = async (data, actor, metadata) => {
  const firstName = requireString(data.firstName, "First name", { max: 80 });
  const lastName = requireString(data.lastName, "Last name", { max: 80 });
  const email = requireString(data.email, "Email", { max: 254 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiError(400, "Enter a valid email address.");
  const emailSuggestion = suggestedEmail(email);
  if (emailSuggestion) throw new ApiError(400, `Check the email address. Did you mean ${emailSuggestion}?`);

  const existing = await prisma.user.findUnique({ where: { email }, include: { roleGrants: { select: { role: true } } } });
  if (existing?.managementMode === 'ADMIN_MANAGED') throw new ApiError(409, 'Hand over this managed participant account before granting trainer access.');
  const existingRoles = existing ? [existing.role, ...existing.roleGrants.map(grant => grant.role)] : [];
  if (existing && existingRoles.some(role => ["ADMIN", "SUPER_ADMIN"].includes(role))) {
    throw new ApiError(409, "Administrator accounts are dedicated and cannot also receive trainer access. Use a separate non-administrator account.");
  }
  const canReinviteExistingTrainer = existingRoles.includes("TRAINER") && (
    existing.trainerVerificationStatus === "REJECTED"
    || (
      existing.trainerVerificationStatus === "NOT_SUBMITTED"
      && ["INVITED", "INVITATION_EXPIRED"].includes(existing.accountStatus)
    )
  );
  if (existing && existingRoles.includes("TRAINER") && !canReinviteExistingTrainer) {
    throw new ApiError(409, "This account already has trainer access and is not eligible for a new invitation.");
  }

  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + INVITATION_HOURS * 60 * 60 * 1000);
  const placeholderPassword = await bcrypt.hash(crypto.randomBytes(32).toString("hex"), 10);

  const trainer = await prisma.$transaction(async (tx) => {
    if (existing) {
      await require('./sessionSecurity.service').lockIdentity(tx, existing.id);
      const current = await tx.user.findUnique({ where: { id: existing.id } });
      if (current?.managementMode === 'ADMIN_MANAGED') throw new ApiError(409, 'Hand over this managed participant account before granting trainer access.');
    }
    const invitationData = {
      firstName, lastName,
      isActive: true, accountStatus: "INVITED",
      trainerVerificationStatus: "NOT_SUBMITTED",
      trainerInvitationTokenHash: hashToken(token),
      trainerInvitationExpiresAt: expiresAt,
    };
    const created = existing
      ? await tx.user.update({
        where: { id: existing.id },
        data: { ...invitationData, roleGrants: { upsert: { where: { userId_role: { userId: existing.id, role: "TRAINER" } }, create: { role: "TRAINER" }, update: {} } } },
        select: safeTrainer,
      })
      : await tx.user.create({
        data: {
          ...invitationData, password: placeholderPassword,
          email, role: "TRAINER", accountType: "INDIVIDUAL", roleGrants: { create: { role: "TRAINER" } },
        },
        select: safeTrainer,
      });
    await createAuditLog(tx, {
      action: "TRAINER_ACCOUNT_INVITED", entityType: "USER", entityId: created.id,
      actor, targetUserId: created.id,
      oldValues: existing ? {
        trainerVerificationStatus: existing.trainerVerificationStatus,
        accountStatus: existing.accountStatus,
      } : null,
      newValues: {
        email, accountStatus: "INVITED", trainerVerificationStatus: "NOT_SUBMITTED",
        invitationExpiresAt: expiresAt, reinvitedAfterRejection: Boolean(existing),
      },
      reason: data.note, metadata,
    });
    return created;
  });

  const invitationUrl = invitationUrlFor(token);
  return { trainer, invitationUrl, emailSent: false };
};

const emailTrainerInvitation = async (id) => {
  const trainerId = requirePositiveInteger(id, "Trainer ID");
  const trainer = await prisma.user.findUnique({ where: { id: trainerId }, select: safeTrainer });
  if (!trainer || !["INVITED", "INVITATION_EXPIRED"].includes(trainer.accountStatus)) {
    throw new ApiError(404, "An active trainer invitation was not found.");
  }
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + INVITATION_HOURS * 60 * 60 * 1000);
  await prisma.user.update({
    where: { id: trainerId },
    data: { accountStatus: "INVITED", trainerInvitationTokenHash: hashToken(token), trainerInvitationExpiresAt: expiresAt },
  });
  const invitationUrl = invitationUrlFor(token);
  let emailSent = false;
  try {
    emailSent = await sendTrainerInvitationMail(trainer, invitationUrl);
  } catch {
    emailSent = false;
  }
  return { invitationUrl, expiresAt, emailSent, email: trainer.email };
};

const getInvitation = async (token) => {
  const trainer = await prisma.user.findUnique({
    where: { trainerInvitationTokenHash: hashToken(requireString(token, "Invitation token", { max: 128 })) },
    select: safeTrainer,
  });
  if (
    !trainer
    || !(
      trainer.accountStatus === "INVITED"
      || trainer.trainerVerificationStatus === "CHANGES_REQUESTED"
    )
  ) throw new ApiError(404, "This trainer invitation is invalid or has already been used.");
  if (!trainer.trainerInvitationExpiresAt || trainer.trainerInvitationExpiresAt <= new Date()) {
    await prisma.user.update({ where: { id: trainer.id }, data: { accountStatus: "INVITATION_EXPIRED" } });
    throw new ApiError(410, "This trainer invitation has expired. Ask an administrator to send a new invitation.");
  }
  return { ...trainer, termsVersion: TERMS_VERSION };
};

const validatePdf = (file) => {
  if (!file) throw new ApiError(400, "Resume PDF is required.");
  if (file.mimetype !== "application/pdf" || file.buffer.subarray(0, 5).toString() !== "%PDF-") {
    throw new ApiError(400, "The resume must be a valid PDF file.");
  }
};

const validateExpertise = value => {
  if (!value) return null;
  const expertise = requireString(value, "Expertise", { max: 1000 });
  if (expertise.split(/\s+/).filter(Boolean).length > 50) {
    throw new ApiError(400, "Areas of expertise must not exceed 50 words.");
  }
  return expertise;
};

const submitInvitation = async (token, data, file, metadata) => {
  const invited = await getInvitation(token);
  const previousProfile = await prisma.trainerVerificationProfile.findUnique({
    where: { trainerId: invited.id },
    select: { resumeFilename: true },
  });
  validatePdf(file);
  const firstName = requireString(data.firstName, "First name", { max: 80 });
  const lastName = requireString(data.lastName, "Last name", { max: 80 });
  const email = requireString(data.email, "Email", { max: 254 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiError(400, "Enter a valid email address.");
  const submittedEmailSuggestion = suggestedEmail(email);
  if (submittedEmailSuggestion) throw new ApiError(400, `Check the email address. Did you mean ${submittedEmailSuggestion}?`);
  const emailOwner = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (emailOwner && emailOwner.id !== invited.id) throw new ApiError(409, "An account already exists with this email address.");
  const phone = requireString(data.phone, "Phone", { min: 8, max: 30 });
  if (!/^\+[1-9]\d{7,14}$/.test(phone.replace(/[\s()-]/g, ""))) {
    throw new ApiError(400, "Enter a valid phone number including its country code.");
  }
  const password = validateNewPassword(requireString(data.password, "Password", { min: 12, max: 72 }));
  if (invited.role !== "TRAINER") {
    const current = await prisma.user.findUnique({ where: { id: invited.id }, select: { password: true } });
    if (!current || !(await bcrypt.compare(password, current.password))) {
      throw new ApiError(401, "Enter your existing IQAS password to add trainer access to this account.");
    }
  }
  if (String(data.termsAccepted) !== "true") {
    throw new ApiError(400, "You must confirm that the submitted information is true and accurate.");
  }
  const expertise = validateExpertise(data.expertise);
  const yearsExperience = data.yearsExperience === "" || data.yearsExperience == null
    ? null : Number(data.yearsExperience);
  if (yearsExperience != null && (!Number.isInteger(yearsExperience) || yearsExperience < 0 || yearsExperience > 80)) {
    throw new ApiError(400, "Years of experience must be between 0 and 80.");
  }

  await require('./uploadScan.service').scanUpload(file.buffer);
  await fs.mkdir(resumeDirectory, { recursive: true });
  const filename = `${invited.id}-${crypto.randomUUID()}.pdf`;
  await fs.writeFile(path.join(resumeDirectory, filename), file.buffer, { flag: "wx", mode: 0o600 });

  try {
    const hashedPassword = await bcrypt.hash(password, 10);
    return await prisma.$transaction(async (tx) => {
      const trainer = await tx.user.update({
        where: { id: invited.id },
        data: {
          firstName, lastName, email, phone: phone.replace(/[\s()-]/g, ""),
          ...(invited.role === "TRAINER" ? { password: hashedPassword } : {}), accountStatus: "ACTIVE", emailVerifiedAt: new Date(), isVerified: true,
          trainerVerificationStatus: "PENDING_REVIEW",
          trainerInvitationTokenHash: null, trainerInvitationExpiresAt: null,
          trainerProfile: {
            upsert: {
              create: {
                resumeFilename: filename,
                resumeOriginalName: path.basename(file.originalname).slice(0, 255),
                expertise, yearsExperience, termsVersion: TERMS_VERSION,
                termsAcceptedAt: new Date(),
              },
              update: {
              resumeFilename: filename,
              resumeOriginalName: path.basename(file.originalname).slice(0, 255),
              expertise, yearsExperience, termsVersion: TERMS_VERSION,
              termsAcceptedAt: new Date(),
                submittedAt: new Date(), reviewedAt: null, reviewedById: null, reviewReason: null,
              },
            },
          },
        },
        select: safeTrainer,
      });
      await createAuditLog(tx, {
        action: "TRAINER_VERIFICATION_SUBMITTED", entityType: "USER", entityId: trainer.id,
        actor: { id: trainer.id, role: "TRAINER" }, targetUserId: trainer.id,
        newValues: { trainerVerificationStatus: "PENDING_REVIEW", termsVersion: TERMS_VERSION, email },
        metadata,
      });
      if (previousProfile?.resumeFilename && previousProfile.resumeFilename !== filename) {
        await fs.unlink(resolveResume(previousProfile.resumeFilename)).catch(() => {});
      }
      return trainer;
    });
  } catch (error) {
    await fs.unlink(path.join(resumeDirectory, filename)).catch(() => {});
    if (error.code === "P2002") throw new ApiError(409, "An account already exists with this email address.");
    throw error;
  }
};

const createCorrectionInvitation = async (id) => {
  const trainerId = requirePositiveInteger(id, "Trainer ID");
  const existing = await prisma.user.findUnique({ where: { id: trainerId }, select: safeTrainer });
  if (!existing) throw new ApiError(404, "Trainer not found.");
  if (existing.trainerVerificationStatus !== "CHANGES_REQUESTED") {
    throw new ApiError(400, "A correction link is only available after changes have been requested.");
  }
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + INVITATION_HOURS * 60 * 60 * 1000);
  await prisma.user.update({
    where: { id: trainerId },
    data: { trainerInvitationTokenHash: hashToken(token), trainerInvitationExpiresAt: expiresAt },
  });
  const baseUrl = (process.env.FRONTEND_URL || "http://localhost:3000").replace(/\/$/, "");
  return { invitationUrl: `${baseUrl}/trainer-invitation/${token}`, expiresAt };
};

const listVerifications = () => prisma.user.findMany({
  where: { OR: [{ role: "TRAINER" }, { roleGrants: { some: { role: "TRAINER" } } }] },
  select: {
    ...safeTrainer,
    trainerProfile: {
      select: {
        id: true, resumeOriginalName: true, expertise: true, yearsExperience: true,
        termsVersion: true, termsAcceptedAt: true, submittedAt: true,
        reviewedAt: true, reviewedById: true, reviewReason: true,
      },
    },
  },
  orderBy: { updatedAt: "desc" },
});

const reviewVerification = async (id, decision, reason, actor, metadata) => {
  const trainerId = requirePositiveInteger(id, "Trainer ID");
  decision = requireEnum(decision, "Decision", ["VERIFIED", "CHANGES_REQUESTED", "REJECTED"]);
  const normalizedReason = reason ? requireString(reason, "Reason", { max: 1000 }) : null;
  if (decision !== "VERIFIED" && !normalizedReason) throw new ApiError(400, "A reason is required.");

  return prisma.$transaction(async (tx) => {
    const existing = await tx.user.findUnique({ where: { id: trainerId }, include: { trainerProfile: true } });
    if (!existing || !existing.trainerProfile) throw new ApiError(404, "Trainer verification submission not found.");
    if (existing.trainerVerificationStatus !== "PENDING_REVIEW") throw new ApiError(400, "Only pending submissions can be reviewed.");
    const trainer = await tx.user.update({
      where: { id: trainerId },
      data: {
        trainerVerificationStatus: decision,
        trainerProfile: { update: { reviewedAt: new Date(), reviewedById: Number(actor.id), reviewReason: normalizedReason } },
      },
      select: safeTrainer,
    });
    const action = {
      VERIFIED: "TRAINER_VERIFICATION_APPROVED",
      CHANGES_REQUESTED: "TRAINER_VERIFICATION_CHANGES_REQUESTED",
      REJECTED: "TRAINER_VERIFICATION_REJECTED",
    }[decision];
    await createAuditLog(tx, {
      action, entityType: "USER", entityId: trainerId, actor, targetUserId: trainerId,
      oldValues: { trainerVerificationStatus: existing.trainerVerificationStatus },
      newValues: { trainerVerificationStatus: decision }, reason: normalizedReason, metadata,
    });
    return trainer;
  });
};

const getResumePath = async (id) => {
  const trainer = await prisma.user.findUnique({
    where: { id: requirePositiveInteger(id, "Trainer ID") },
    select: { trainerProfile: { select: { resumeFilename: true, resumeOriginalName: true } } },
  });
  if (!trainer?.trainerProfile) throw new ApiError(404, "Resume not found.");
  return {
    absolutePath: resolveResume(trainer.trainerProfile.resumeFilename),
    originalName: trainer.trainerProfile.resumeOriginalName,
  };
};

const profileChangeSelect = {
  id: true, trainerId: true, firstName: true, lastName: true, phone: true,
  expertise: true, yearsExperience: true, resumeOriginalName: true,
  status: true, submittedAt: true, reviewedAt: true, reviewReason: true,
};

const getOwnProfileChange = async (trainerId) => prisma.trainerProfileChangeRequest.findUnique({
  where: { trainerId: requirePositiveInteger(trainerId, "Trainer ID") },
  select: profileChangeSelect,
});

const submitProfileChange = async (trainerId, data, file, actor, metadata) => {
  trainerId = requirePositiveInteger(trainerId, "Trainer ID");
  const trainer = await prisma.user.findUnique({
    where: { id: trainerId },
    include: { trainerProfile: true, trainerProfileChange: true, roleGrants: { select: { role: true } } },
  });
  if (!trainer || !uniqueRoles(trainer).includes("TRAINER") || trainer.trainerVerificationStatus !== "VERIFIED" || !trainer.trainerProfile) {
    throw new ApiError(403, "Only verified trainers can submit profile changes.");
  }
  if (trainer.trainerProfileChange?.status === "PENDING") {
    throw new ApiError(409, "A profile change request is already awaiting review. Withdraw it before submitting another.");
  }

  const firstName = requireString(data.firstName, "First name", { max: 80 });
  const lastName = requireString(data.lastName, "Last name", { max: 80 });
  const phone = requireString(data.phone, "Phone", { min: 8, max: 30 }).replace(/[\s()-]/g, "");
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) throw new ApiError(400, "Enter a valid phone number including its country code.");
  const expertise = validateExpertise(data.expertise);
  const yearsExperience = data.yearsExperience === "" || data.yearsExperience == null
    ? null : Number(data.yearsExperience);
  if (yearsExperience != null && (!Number.isInteger(yearsExperience) || yearsExperience < 0 || yearsExperience > 80)) {
    throw new ApiError(400, "Years of experience must be between 0 and 80.");
  }
  if (file) validatePdf(file);

  let filename = null;
  if (file) {
    await require('./uploadScan.service').scanUpload(file.buffer);
    await fs.mkdir(resumeDirectory, { recursive: true });
    filename = `${trainerId}-pending-${crypto.randomUUID()}.pdf`;
    await fs.writeFile(path.join(resumeDirectory, filename), file.buffer, { flag: "wx", mode: 0o600 });
  }

  const oldPendingResume = trainer.trainerProfileChange?.resumeFilename;
  try {
    const request = await prisma.$transaction(async (tx) => {
      const saved = await tx.trainerProfileChangeRequest.upsert({
        where: { trainerId },
        create: {
          trainerId, firstName, lastName, phone, expertise, yearsExperience,
          resumeFilename: filename,
          resumeOriginalName: file ? path.basename(file.originalname).slice(0, 255) : null,
        },
        update: {
          firstName, lastName, phone, expertise, yearsExperience,
          resumeFilename: filename,
          resumeOriginalName: file ? path.basename(file.originalname).slice(0, 255) : null,
          status: "PENDING", submittedAt: new Date(), reviewedAt: null, reviewedById: null, reviewReason: null,
        },
        select: profileChangeSelect,
      });
      await createAuditLog(tx, {
        action: "TRAINER_PROFILE_CHANGE_SUBMITTED", entityType: "TRAINER_PROFILE_CHANGE",
        entityId: saved.id, actor, targetUserId: trainerId,
        oldValues: {
          firstName: trainer.firstName, lastName: trainer.lastName, phone: trainer.phone,
          expertise: trainer.trainerProfile.expertise, yearsExperience: trainer.trainerProfile.yearsExperience,
          resumeOriginalName: trainer.trainerProfile.resumeOriginalName,
        },
        newValues: { firstName, lastName, phone, expertise, yearsExperience, resumeOriginalName: saved.resumeOriginalName || "unchanged" },
        metadata,
      });
      return saved;
    });
    if (oldPendingResume && oldPendingResume !== filename) {
      await fs.unlink(resolveResume(oldPendingResume)).catch(() => {});
    }
    return request;
  } catch (error) {
    if (filename) await fs.unlink(path.join(resumeDirectory, filename)).catch(() => {});
    throw error;
  }
};

const withdrawProfileChange = async (trainerId, actor, metadata) => {
  trainerId = requirePositiveInteger(trainerId, "Trainer ID");
  const request = await prisma.trainerProfileChangeRequest.findUnique({ where: { trainerId } });
  if (!request) throw new ApiError(404, "No profile change request was found.");
  await prisma.$transaction(async (tx) => {
    await createAuditLog(tx, {
      action: "TRAINER_PROFILE_CHANGE_WITHDRAWN", entityType: "TRAINER_PROFILE_CHANGE",
      entityId: request.id, actor, targetUserId: trainerId, metadata,
    });
    await tx.trainerProfileChangeRequest.delete({ where: { trainerId } });
  });
  if (request.resumeFilename) await fs.unlink(resolveResume(request.resumeFilename)).catch(() => {});
};

const listProfileChanges = () => prisma.trainerProfileChangeRequest.findMany({
  include: {
    trainer: {
      select: {
        ...safeTrainer,
        trainerProfile: { select: { expertise: true, yearsExperience: true, resumeOriginalName: true } },
      },
    },
  },
  orderBy: { submittedAt: "desc" },
});

const reviewProfileChange = async (id, decision, reason, actor, metadata) => {
  const requestId = requirePositiveInteger(id, "Profile change request ID");
  decision = requireEnum(decision, "Decision", ["APPROVED", "CHANGES_REQUESTED", "REJECTED"]);
  const normalizedReason = reason ? requireString(reason, "Reason", { max: 1000 }) : null;
  if (decision !== "APPROVED" && !normalizedReason) throw new ApiError(400, "A reason is required.");
  const existing = await prisma.trainerProfileChangeRequest.findUnique({
    where: { id: requestId },
    include: { trainer: { include: { trainerProfile: true } } },
  });
  if (!existing || existing.status !== "PENDING") throw new ApiError(404, "Pending profile change request not found.");

  if (decision !== "APPROVED") {
    return prisma.$transaction(async (tx) => {
      const updated = await tx.trainerProfileChangeRequest.update({
        where: { id: requestId },
        data: { status: decision, reviewedAt: new Date(), reviewedById: Number(actor.id), reviewReason: normalizedReason },
        select: profileChangeSelect,
      });
      await createAuditLog(tx, {
        action: decision === "REJECTED" ? "TRAINER_PROFILE_CHANGE_REJECTED" : "TRAINER_PROFILE_CHANGE_CHANGES_REQUESTED",
        entityType: "TRAINER_PROFILE_CHANGE", entityId: requestId, actor,
        targetUserId: existing.trainerId, reason: normalizedReason, metadata,
      });
      return updated;
    });
  }

  const oldResume = existing.trainer.trainerProfile?.resumeFilename;
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: existing.trainerId },
      data: {
        firstName: existing.firstName, lastName: existing.lastName, phone: existing.phone,
        trainerProfile: {
          update: {
            expertise: existing.expertise, yearsExperience: existing.yearsExperience,
            ...(existing.resumeFilename && {
              resumeFilename: existing.resumeFilename,
              resumeOriginalName: existing.resumeOriginalName,
            }),
            reviewedAt: new Date(), reviewedById: Number(actor.id), reviewReason: normalizedReason,
          },
        },
      },
    });
    await createAuditLog(tx, {
      action: "TRAINER_PROFILE_CHANGE_APPROVED", entityType: "TRAINER_PROFILE_CHANGE",
      entityId: requestId, actor, targetUserId: existing.trainerId,
      oldValues: {
        firstName: existing.trainer.firstName, lastName: existing.trainer.lastName, phone: existing.trainer.phone,
        expertise: existing.trainer.trainerProfile?.expertise, yearsExperience: existing.trainer.trainerProfile?.yearsExperience,
        resumeOriginalName: existing.trainer.trainerProfile?.resumeOriginalName,
      },
      newValues: {
        firstName: existing.firstName, lastName: existing.lastName, phone: existing.phone,
        expertise: existing.expertise, yearsExperience: existing.yearsExperience,
        resumeOriginalName: existing.resumeOriginalName || existing.trainer.trainerProfile?.resumeOriginalName,
      },
      reason: normalizedReason, metadata,
    });
    await tx.trainerProfileChangeRequest.delete({ where: { id: requestId } });
  });
  if (existing.resumeFilename && oldResume && oldResume !== existing.resumeFilename) {
    await fs.unlink(resolveResume(oldResume)).catch(() => {});
  }
};

const getOwnResumePath = (trainerId) => getResumePath(trainerId);
const getPendingResumePath = async (id) => {
  const request = await prisma.trainerProfileChangeRequest.findUnique({
    where: { id: requirePositiveInteger(id, "Profile change request ID") },
    select: { resumeFilename: true, resumeOriginalName: true },
  });
  if (!request?.resumeFilename) throw new ApiError(404, "No replacement resume was submitted.");
  return {
    absolutePath: resolveResume(request.resumeFilename),
    originalName: request.resumeOriginalName,
  };
};

module.exports = {
  inviteTrainer, getInvitation, submitInvitation, listVerifications,
  emailTrainerInvitation,
  reviewVerification, getResumePath, createCorrectionInvitation,
  getOwnProfileChange, submitProfileChange, withdrawProfileChange,
  listProfileChanges, reviewProfileChange, getOwnResumePath, getPendingResumePath,
};
