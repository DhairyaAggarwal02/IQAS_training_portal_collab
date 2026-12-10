const prisma = require('../db/prisma');
const ApiError = require('../utils/apiError');
const { requireString, requirePositiveInteger } = require('../utils/inputValidation');
const { createAuditLog, getAuditMetadata } = require('../utils/audit');
const { uniqueRoles } = require('../utils/userRoles');
const { lockIdentity, revokeIdentitySessions } = require('./sessionSecurity.service');
const context = require('./managedContext');
const userService = require('./user.service');
const programme = require('./assessorProgramme.service');

const audit = (db, req, targetId, operation, details = {}) => createAuditLog(db, {
  actor: req.user, action: 'MANAGED_ACCOUNT_ACTION', entityType: 'MANAGED_ACCOUNT', entityId: targetId,
  targetUserId: targetId, reason: operation, newValues: details, metadata: getAuditMetadata(req),
});
const totp = async req => {
  const key = `managed-totp:${req.user.id}`;
  const resetAt = new Date(Date.now() + 15 * 60000);
  const [limit] = await prisma.$queryRaw`INSERT INTO "RateLimitBucket" ("key", "count", "resetAt", "updatedAt") VALUES (${key}, 1, ${resetAt}, NOW()) ON CONFLICT ("key") DO UPDATE SET "count" = CASE WHEN "RateLimitBucket"."resetAt" <= NOW() THEN 1 ELSE "RateLimitBucket"."count" + 1 END, "resetAt" = CASE WHEN "RateLimitBucket"."resetAt" <= NOW() THEN ${resetAt} ELSE "RateLimitBucket"."resetAt" END, "updatedAt" = NOW() RETURNING "count"`;
  if (limit.count > 20) throw new ApiError(429, 'Too many authenticator attempts. Try again in 15 minutes.');
  const credential = await prisma.totpCredential.findUnique({ where: { userId: req.user.id } });
  if (!credential?.verifiedAt) throw new ApiError(403, 'An enrolled authenticator is required.');
  await require('./authSecurity.service').verifyTotpCredential(credential, req.body.code, { allowRecovery: false });
};
const participant = async (db, id) => {
  const user = await db.user.findUnique({ where: { id: requirePositiveInteger(id, 'Account') }, include: { roleGrants: true, assessorAccount: { select: { id: true, isActive: true } } } });
  if (!user?.isActive || uniqueRoles(user).some(role => role !== 'USER')) throw new ApiError(403, 'Only active participant accounts can be managed.');
  return user;
};
const assigned = (user, req) => {
  if (user.managementMode !== 'ADMIN_MANAGED' || (user.managedById !== req.user.id && req.user.role !== 'SUPER_ADMIN')) throw new ApiError(403, 'Only the assigned administrator or a Super Admin can manage this account.');
};
const settings = req => ({
  managementMode: 'ADMIN_MANAGED', managedById: req.user.id, managedSince: new Date(), handoverRequestedAt: null,
  managementContact: requireString(req.body.managementContact, 'Primary contact name and phone', { max: 300 }),
  managementReason: requireString(req.body.managementReason, 'Reason for assisted management', { min: 10, max: 1000 }),
  managementConsent: requireString(req.body.managementConsent, 'Authorisation: who agreed, when and how', { min: 10, max: 1000 }),
});
const create = async req => {
  const data = settings(req);
  if (await prisma.assessorAccount.findUnique({ where: { email: String(req.body.email || '').trim().toLowerCase() } })) throw new ApiError(409, 'This email already has a programme account. Manage its existing linked account instead.');
  await totp(req);
  const user = await require('./auth.service').registerUser(req.body, { data, audit: (tx, created) => audit(tx, req, created.id, 'ACCOUNT_CREATED', data) });
  return { id: user.id };
};
const convert = async req => {
  const data = settings(req);
  await totp(req);
  return prisma.$transaction(async tx => {
    await lockIdentity(tx, Number(req.params.id));
    const user = await participant(tx, req.params.id);
    if (user.managementMode !== 'SELF') throw new ApiError(409, 'This account is already managed.');
    const existing = await tx.managedConversionRequest.findUnique({ where: { targetId: user.id } });
    if (existing && existing.expiresAt > new Date()) throw new ApiError(409, 'A conversion request is already awaiting independent approval.');
    const request = { requestedById: req.user.id, contact: data.managementContact, reason: data.managementReason, consent: data.managementConsent, expiresAt: new Date(Date.now() + 86400000) };
    await tx.managedConversionRequest.upsert({ where: { targetId: user.id }, create: { targetId: user.id, ...request }, update: request });
    await audit(tx, req, user.id, 'CONVERSION_REQUESTED', data);
    return { id: user.id, pendingApproval: true };
  });
};
const conversion = async req => prisma.managedConversionRequest.findUnique({ where: { targetId: requirePositiveInteger(req.params.id, 'Account') } });
const approveConversion = async req => {
  if (req.user.role !== 'SUPER_ADMIN') throw new ApiError(403, 'A different Super Admin must approve this request.');
  const evidence = requireString(req.body.evidence, 'Independent authorisation checks', { min: 20, max: 1000 });
  await totp(req);
  const result = await prisma.$transaction(async tx => {
    await lockIdentity(tx, Number(req.params.id));
    const user = await participant(tx, req.params.id);
    const pending = await tx.managedConversionRequest.findUnique({ where: { targetId: user.id } });
    if (!pending || pending.id !== req.body.requestId || pending.expiresAt <= new Date() || user.managementMode !== 'SELF') throw new ApiError(409, 'The request is no longer available. Refresh this account.');
    if (pending.requestedById === req.user.id) throw new ApiError(403, 'You cannot approve your own conversion request.');
    const requester = await tx.user.findUnique({ where: { id: pending.requestedById }, include: { roleGrants: true } });
    if (!requester?.isActive || !uniqueRoles(requester).some(role => ['ADMIN', 'SUPER_ADMIN'].includes(role))) throw new ApiError(409, 'The requesting administrator no longer has access.');
    await tx.user.update({ where: { id: user.id }, data: { managementMode: 'ADMIN_MANAGED', managedById: pending.requestedById, managedSince: new Date(), handoverRequestedAt: null, managementContact: pending.contact, managementReason: pending.reason, managementConsent: pending.consent } });
    await revokeIdentitySessions(tx, user.id, 'MANAGEMENT_CHANGED');
    await audit(tx, req, user.id, 'ACCOUNT_CONVERTED', { requestedById: pending.requestedById, evidence, requestId: pending.id });
    await tx.managedConversionRequest.delete({ where: { id: pending.id } });
    return { id: user.id, email: user.email, managedById: pending.requestedById };
  });
  await require('./mail.service').sendMail({ to: result.email, subject: 'IQAS account management changed', text: 'Your IQAS account is now managed by an administrator following independent approval. Your existing sessions have ended. If you did not authorise this, contact IQAS immediately. You can request a handover to manage your own account.' }).catch(() => require('./operations.service').recordEvent({ level: 'ERROR', source: 'SECURITY', message: 'Account management change notification could not be queued.', context: { userId: result.id } }));
  return { id: result.id, managedById: result.managedById };
};
const start = async req => {
  await totp(req);
  const user = await participant(prisma, req.params.id);
  assigned(user, req);
  return prisma.$transaction(async tx => {
    const grant = await tx.managedAccessSession.create({ data: { actorId: req.user.id, targetId: user.id, adminSessionId: req.session.id, expiresAt: new Date(Date.now() + 15 * 60000) } });
    await audit(tx, req, user.id, 'MANAGEMENT_STARTED', { grantId: grant.id });
    return { id: grant.id, expiresAt: grant.expiresAt };
  });
};
const authorize = async req => {
  const user = await participant(prisma, req.params.id);
  assigned(user, req);
  const grant = await prisma.managedAccessSession.findUnique({ where: { id: String(req.get('x-managed-access') || '') } });
  if (!grant || grant.targetId !== user.id || grant.actorId !== req.user.id || grant.adminSessionId !== req.session.id || grant.endedAt || grant.expiresAt <= new Date()) throw new ApiError(403, 'Management access expired. Unlock again using your authenticator.');
  return user;
};
// A separate lock serialises delegated writes and handovers without blocking the
// identity/application locks acquired inside the existing workflow services.
const run = async (req, operation, callback) => {
  const targetId = requirePositiveInteger(req.params.id, 'Account');
  await authorize(req);
  await audit(prisma, req, targetId, `${operation}_REQUESTED`);
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(1025, ${targetId}::integer)::text`;
    const user = await authorize(req);
    const result = await context.run({ actorId: req.user.id, targetId }, () => callback(user));
    await audit(tx, req, targetId, operation, { recordId: result?.id || null });
    return result;
  }, { timeout: 60000 });
};
const view = async req => {
  const user = await authorize(req);
  await audit(prisma, req, user.id, 'MANAGEMENT_VIEWED');
  const [profile, applications, trainings, members, account, courses] = await Promise.all([
    userService.getUserById(user.id), require('./application.service').getMyApplications(user.id),
    require('./training.service').getAllTrainings(),
    user.accountType === 'ORGANISATION' ? userService.getOrganizationMembers(user.id) : [],
    user.assessorAccount?.isActive ? programme.dashboard(user.assessorAccount.id) : null,
    user.assessorAccount?.isActive ? programme.availableCourses(user.assessorAccount.id) : [],
  ]);
  const administrators = req.user.role === 'SUPER_ADMIN' ? await prisma.user.findMany({ where: { isActive: true, OR: [{ role: { in: ['ADMIN', 'SUPER_ADMIN'] } }, { roleGrants: { some: { role: { in: ['ADMIN', 'SUPER_ADMIN'] } } } }] }, select: { id: true, firstName: true, lastName: true, email: true } }) : [];
  return { profile, applications, trainings, members, account, courses, administrators, expertise: programme.EXPERTISE_BY_TYPE };
};
const execute = async req => {
  const action = String(req.params.action);
  const memberIds = () => {
    let ids;
    try { ids = JSON.parse(req.body.memberIds || '[]'); } catch { throw new ApiError(400, 'Select valid organisation members.'); }
    if (!Array.isArray(ids) || ids.length > 500 || ids.some(id => !Number.isSafeInteger(id) || id <= 0)) throw new ApiError(400, 'Select valid organisation members.');
    return ids;
  };
  const actions = {
    profile: user => userService.updateOwnProfile(user.id, req.body),
    member: user => userService.addOrganizationMember(user.id, req.body),
    'remove-member': user => userService.removeOrganizationMember(user.id, req.body.memberId),
    register: user => require('./application.service').applyForTraining(user.id, req.body.trainingId, memberIds()),
    complimentary: user => require('./application.service').registerUserWithPaymentWaiver(req.user, user.id, req.body.trainingId, getAuditMetadata(req), req.body.reason),
    'late-registration': user => require('./application.service').adminEnrollUser(req.user, user.id, req.body.trainingId, req.body.currency || 'INR', req.body.attendanceConfirmed === 'true', memberIds(), getAuditMetadata(req), req.body.reason),
    'register-payment': user => require('./payment.service').applyWithPayment(user.id, req.body.trainingId, req.body.paymentMethod, req.body.transactionId, req.files?.screenshot?.[0], req.body.currency, req.body.gstNumber, memberIds()),
    payment: user => require('./payment.service').createPayment(user.id, req.body.applicationId, req.body.paymentMethod, req.body.transactionId, req.files?.screenshot?.[0]),
    'programme-account': user => programme.register({ ...req.body, email: user.email }),
    'programme-profile': user => programme.updateProfile(accountId(user), req.body),
    'pre-registration': user => programme.submitPreRegistration(accountId(user), req.body.courseId, req.body, req.files || {}),
    'programme-payment': user => programme.submitAssessorPayment(accountId(user), req.body.preRegistrationId, req.body, req.files?.screenshot?.[0]),
    'review-exception': async user => {
      if (req.user.role !== 'SUPER_ADMIN') throw new ApiError(403, 'Only a Super Admin can authorise a self-review exception.');
      const reason = requireString(req.body.reason, 'Exception reason', { min: 10, max: 1000 });
      const [kind, rawId] = String(req.body.paymentReference || '').split(':');
      const id = requirePositiveInteger(rawId, 'Payment');
      const payment = kind === 'general'
        ? await prisma.payment.findFirst({ where: { id, application: { userId: user.id }, submittedByAdminId: req.user.id, status: 'PENDING' } })
        : kind === 'programme' ? await prisma.assessorPaymentSubmission.findFirst({ where: { id, preRegistration: { accountId: accountId(user) }, submittedByAdminId: req.user.id, status: 'PENDING' } }) : null;
      if (!payment) throw new ApiError(404, 'Pending payment submitted by you was not found for this account.');
      await totp(req);
      await audit(prisma, req, user.id, 'SELF_REVIEW_EXCEPTION', { kind, paymentId: id, reason });
      return context.run({ ...context.getStore(), reviewOverride: { actorId: req.user.id, kind, id } }, () => kind === 'general'
        ? require('./payment.service').approvePayment(id, req.body.receivedAmount, req.user, getAuditMetadata(req), reason)
        : programme.reviewAssessorPayment(payment.preRegistrationId, { status: 'SUCCESS', submissionId: id, receivedAmount: req.body.receivedAmount, reason }, req.user.id));
    },
    'request-handover': async user => {
      await prisma.user.update({ where: { id: user.id }, data: { handoverRequestedAt: new Date() } });
      return { message: 'Ask the owner to open /account-handover and verify their own email within 24 hours.' };
    },
    end: user => prisma.managedAccessSession.updateMany({ where: { targetId: user.id, actorId: req.user.id, adminSessionId: req.session.id, endedAt: null }, data: { endedAt: new Date() } }),
    reassign: async user => {
      if (req.user.role !== 'SUPER_ADMIN') throw new ApiError(403, 'Only a Super Admin can reassign management.');
      const admin = await prisma.user.findUnique({ where: { id: requirePositiveInteger(req.body.adminId, 'Administrator') }, include: { roleGrants: true } });
      if (!admin?.isActive || !uniqueRoles(admin).some(role => ['ADMIN', 'SUPER_ADMIN'].includes(role))) throw new ApiError(400, 'Choose an active administrator.');
      await prisma.managedAccessSession.updateMany({ where: { targetId: user.id, endedAt: null }, data: { endedAt: new Date() } });
      await audit(prisma, req, user.id, 'MANAGEMENT_REASSIGNED', { previousAdminId: user.managedById, newAdminId: admin.id });
      return prisma.user.update({ where: { id: user.id }, data: { managedById: admin.id }, select: { id: true } });
    },
  };
  if (!Object.hasOwn(actions, action)) throw new ApiError(404, 'Unsupported management action.');
  return run(req, action, actions[action]);
};
const accountId = user => {
  if (!user.assessorAccount?.isActive) throw new ApiError(409, 'Create an active programme account first.');
  return user.assessorAccount.id;
};
const handover = async req => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) throw new ApiError(400, 'Handover unavailable.');
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(1025, ${user.id}::integer)::text`;
    await lockIdentity(tx, user.id);
    if (!(await require('./emailOtp.service').eligible(tx, email, 'MANAGED_HANDOVER'))) throw new ApiError(409, 'Ask your administrator to authorise a new handover.');
    await require('./emailOtp.service').consumeProof(tx, req.body.emailProof, email, 'MANAGED_HANDOVER');
    await tx.user.update({ where: { id: user.id }, data: { managementMode: 'SELF', managedById: null, handoverRequestedAt: null, emailVerifiedAt: new Date(), isVerified: true } });
    await tx.managedAccessSession.updateMany({ where: { targetId: user.id, endedAt: null }, data: { endedAt: new Date() } });
    await revokeIdentitySessions(tx, user.id, 'MANAGEMENT_CHANGED');
    await createAuditLog(tx, { action: 'MANAGED_ACCOUNT_ACTION', actor: { id: user.id, role: 'USER' }, targetUserId: user.id, entityType: 'MANAGED_ACCOUNT', entityId: user.id, reason: 'OWNER_ACCEPTED_HANDOVER' });
    return { message: 'Your account is now self-managed. Sign in using your email code.' };
  });
};
module.exports = { create, convert, conversion, approveConversion, start, view, execute, handover, authorize };
