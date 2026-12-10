const prisma = require('../db/prisma');
const ApiError = require('../utils/apiError');
const { uniqueRoles } = require('../utils/userRoles');
const { createAuditLog } = require('../utils/audit');

const target = async id => {
  if (!Number.isSafeInteger(Number(id)) || Number(id) <= 0) throw new ApiError(400, 'Invalid participant account.');
  const user = await prisma.user.findUnique({ where: { id: Number(id) }, include: { roleGrants: true, assessorAccount: { select: { id: true, isActive: true } } } });
  if (!user?.isActive || uniqueRoles(user).some(role => ['TRAINER', 'ADMIN', 'SUPER_ADMIN'].includes(role))) throw new ApiError(403, 'Support access is only available for active participant accounts.');
  return user;
};
const audit = (req, action, id, userId, reason, details) => createAuditLog(prisma, { action, entityType: 'PARTICIPANT_SUPPORT', entityId: id, actor: req.user, targetUserId: userId, reason, newValues: details, metadata: { ipAddress: req.ip, userAgent: req.get('user-agent') } });
const deliveries = async id => {
  const user = await target(id);
  const [requests, emails] = await Promise.all([
    prisma.emailLoginChallenge.findMany({ where: { email: user.email }, orderBy: { createdAt: 'desc' }, take: 20, select: { createdAt: true, purpose: true, expiresAt: true } }),
    prisma.emailDelivery.findMany({ where: { recipient: user.email, subject: 'Your IQAS verification code' }, orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, createdAt: true, updatedAt: true, status: true } }),
  ]);
  return { requests, emails, assessorAvailable: Boolean(user.assessorAccount?.isActive), email: user.email };
};
const resend = async req => {
  const user = await target(req.params.userId);
  const portal = req.body.portal;
  if (!['USER', 'ASSESSOR'].includes(portal) || (portal === 'ASSESSOR' && !user.assessorAccount?.isActive)) throw new ApiError(400, 'Choose an available participant portal.');
  // Admin never receives a code or challenge that could be used to sign in.
  await audit(req, 'LOGIN_OTP_RESENT', user.id, user.id, 'Participant requested login assistance.', { portal });
  await require('./emailOtp.service').request(user.email, portal);
};
const start = async req => {
  const user = await target(req.params.userId);
  const reason = String(req.body.reason || '').trim();
  if (reason.length < 10 || reason.length > 1000) throw new ApiError(400, 'Provide a support reason between 10 and 1000 characters.');
  const portal = req.body.portal;
  if (!['USER', 'ASSESSOR'].includes(portal) || (portal === 'ASSESSOR' && !user.assessorAccount?.isActive)) throw new ApiError(400, 'Choose an available participant portal.');
  const credential = await prisma.totpCredential.findUnique({ where: { userId: req.user.id } });
  if (!credential?.verifiedAt) throw new ApiError(403, 'An enrolled authenticator is required.');
  await require('./authSecurity.service').verifyTotpCredential(credential, req.body.code, { allowRecovery: false });
  return prisma.$transaction(async tx => {
    const session = await tx.participantSupportSession.create({ data: { adminSessionId: req.session.id, actorId: req.user.id, targetId: user.id, portal, reason, expiresAt: new Date(Date.now() + 15 * 60000) } });
    await createAuditLog(tx, { action: 'SUPPORT_STARTED', actor: req.user, targetUserId: user.id, entityType: 'PARTICIPANT_SUPPORT', entityId: session.id, reason, newValues: { portal, readOnly: true }, metadata: { ipAddress: req.ip, userAgent: req.get('user-agent') } });
    return { id: session.id, expiresAt: session.expiresAt };
  });
};
const grant = async req => {
  const session = await prisma.participantSupportSession.findUnique({ where: { id: String(req.params.supportId) } });
  if (!session || session.actorId !== req.user.id || session.adminSessionId !== req.session.id || session.endedAt || session.expiresAt <= new Date()) throw new ApiError(403, 'Support access has ended or expired.');
  return session;
};
const view = async req => {
  const session = await grant(req);
  const user = await target(session.targetId);
  await audit(req, 'SUPPORT_VIEWED', session.id, user.id, session.reason, { portal: session.portal });
  let records;
  if (session.portal === 'USER') {
    records = await prisma.application.findMany({ where: { userId: user.id }, orderBy: { appliedAt: 'desc' }, take: 200,
      select: { id: true, applicationNumber: true, status: true, feedbackRequired: true, paymentWaived: true, training: { select: { title: true } }, payments: { select: { status: true, amount: true, receivedAmount: true } }, certificates: { select: { certificateNumber: true } } } });
    records = records.map(item => ({ id: item.id, title: item.training.title, status: item.status, reference: item.applicationNumber, payment: item.paymentWaived ? 'Complimentary' : item.payments.map(p => `${p.status}: ${p.receivedAmount ?? p.amount}`).join('; ') || 'Not submitted', certificate: item.certificates.map(c => c.certificateNumber).join(', ') || 'Not issued' }));
  } else {
    if (!user.assessorAccount?.isActive) throw new ApiError(403, 'Programme account is inactive.');
    const account = await require('./assessorProgramme.service').dashboard(user.assessorAccount.id);
    records = account.applications.flatMap(application => application.enrollments.map(item => ({ id: item.id, courseId: item.courseId, title: item.course.title, status: item.status === 'FAILED' ? 'Retest required' : item.status, reference: application.status, payment: item.paymentWaived ? 'Complimentary' : 'Registered', certificate: item.course.pathway === 'INDUCTION' ? 'Not applicable' : item.certificate?.status || 'Not issued' })));
    records.push(...account.preRegistrations.filter(item => !records.some(record => record.courseId === item.courseId)).map(item => ({ id: `pre-${item.id}`, courseId: item.courseId, title: item.course.title, status: item.status, reference: 'Pre-registration', payment: item.paymentSubmissions.map(p => p.status).join(', ') || 'Not submitted', certificate: 'Not issued' })));
    records.push(...account.applications.filter(item => !item.enrollments.length).map(item => ({ id: `account-${item.id}`, title: item.pathway === 'INDUCTION' ? 'Induction account eligibility' : 'Assessor account eligibility', status: item.status, reference: 'Account review', payment: 'Not applicable', certificate: 'Not applicable' })));
  }
  return { expiresAt: session.expiresAt, portal: session.portal, name: `${user.firstName} ${user.lastName}`.trim(), email: user.email, records };
};
const end = async req => {
  const session = await grant(req);
  await prisma.participantSupportSession.update({ where: { id: session.id }, data: { endedAt: new Date() } });
  await audit(req, 'SUPPORT_ENDED', session.id, session.targetId, session.reason);
};
module.exports = { target, deliveries, resend, start, view, end };
