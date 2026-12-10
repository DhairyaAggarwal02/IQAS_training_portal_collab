const prisma = require('../db/prisma');
const ApiError = require('../utils/apiError');
const { requireEnum, requireString } = require('../utils/inputValidation');
const { persistAssessorDocument, removeAssessorDocument } = require('../utils/certificateStorage');
const { createAuditLog } = require('../utils/audit');

const cents = value => Math.round(Number(value) * 100);
const submit = async (accountId, id, body, file) => {
  if (!file) throw new ApiError(400, 'Payment proof is required.');
  const currency = requireEnum(body.currency || 'INR', 'Currency', ['INR', 'USD']);
  const paymentMethod = requireEnum(body.paymentMethod, 'Payment method', ['UPI', 'NET_BANKING']);
  const transactionId = requireString(body.transactionId, 'Transaction reference', { max: 150 });
  const key = await persistAssessorDocument(file);
  try {
    return await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(1002, CAST(${Number(id)} AS INTEGER))::text`;
      const item = await tx.assessorCoursePreRegistration.findFirst({ where: { id: Number(id), accountId }, include: { course: true } });
      if (!item) throw new ApiError(404, 'Pre-registration not found.');
      if (item.status !== 'PAYMENT_PENDING') throw new ApiError(409, 'A payment is already under review or registration is complete.');
      if (item.paymentCurrency && item.paymentCurrency !== currency) throw new ApiError(400, 'Remaining payments must use the original currency.');
      const amount = item.paymentAmount == null ? Number(currency === 'USD' ? item.course.priceUSD : item.course.price) : Number(item.paymentAmount);
      const remaining = (cents(amount) - cents(item.paymentReceived || 0)) / 100;
      if (!Number.isFinite(remaining) || remaining <= 0) throw new ApiError(400, 'No payment balance is available.');
      await tx.assessorPaymentSubmission.create({ data: {
        preRegistrationId: item.id, currency, amount: remaining, paymentMethod, transactionId,
        submittedByAdminId: require('./managedContext').getStore()?.actorId || null,
        proofStorageKey: key, proofOriginalName: file.originalname.slice(0, 255),
      } });
      return tx.assessorCoursePreRegistration.update({ where: { id: item.id }, data: {
        status: 'PAYMENT_UNDER_REVIEW', paymentCurrency: currency, paymentAmount: amount,
        paymentMethod, transactionId, paymentProofStorageKey: key, paymentProofOriginalName: file.originalname.slice(0, 255),
        gstNumber: body.gstNumber ? requireString(body.gstNumber, 'GST number', { max: 30 }) : null,
        paymentStatus: 'PENDING', paymentRemarks: null,
      } });
    }, { isolationLevel: 'Serializable' });
  } catch (error) { await removeAssessorDocument(key); throw error; }
};

const review = async (id, body, adminId, registerApproved) => prisma.$transaction(async tx => {
  const action = requireEnum(body.status, 'Payment decision', ['SUCCESS', 'FAILED']);
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(1002, CAST(${Number(id)} AS INTEGER))::text`;
  const item = await tx.assessorCoursePreRegistration.findUnique({ where: { id: Number(id) }, include: { course: true, account: { include: { applications: true } } } });
  const submission = await tx.assessorPaymentSubmission.findFirst({ where: { preRegistrationId: Number(id), status: 'PENDING' } });
  if (!item || item.paymentStatus !== 'PENDING' || !submission) throw new ApiError(409, 'This payment is no longer awaiting review. Refresh the record.');
  if (action === 'SUCCESS') require('../utils/paymentReviewer')(adminId, submission.submittedByAdminId, 'programme', submission.id);
  if (body.submissionId && Number(body.submissionId) !== submission.id) throw new ApiError(409, 'A different payment submission is now awaiting review.');
  const remaining = (cents(item.paymentAmount) - cents(item.paymentReceived || 0)) / 100;
  const receivedNow = action === 'SUCCESS' ? Number(body.receivedAmount ?? remaining) : 0;
  if (action === 'SUCCESS' && (!Number.isFinite(receivedNow) || receivedNow <= 0 || Math.abs(receivedNow * 100 - cents(receivedNow)) > 0.00001 || cents(receivedNow) > cents(remaining))) {
    throw new ApiError(400, 'Enter an amount with at most two decimal places, no greater than the remaining balance.');
  }
  const remarks = action === 'FAILED' ? requireString(body.reason, 'Rejection reason', { max: 1000 }) : String(body.reason || '').slice(0, 1000) || null;
  await tx.assessorPaymentSubmission.update({ where: { id: submission.id }, data: { status: action, receivedAmount: receivedNow, remarks, reviewedById: adminId, reviewedAt: new Date() } });
  const received = (cents(item.paymentReceived || 0) + cents(receivedNow)) / 100;
  const updated = await tx.assessorCoursePreRegistration.update({ where: { id: item.id }, data: {
    status: 'PAYMENT_PENDING', paymentStatus: action, paymentReceived: received,
    paymentRemarks: remarks || (received < Number(item.paymentAmount) && action === 'SUCCESS' ? 'Partial payment received' : null),
    paymentReviewedById: adminId, paymentReviewedAt: new Date(),
  } });
  const actor = await tx.user.findUnique({ where: { id: adminId }, select: { id: true, role: true } });
  await createAuditLog(tx, { actor, action: action === 'SUCCESS' ? 'PAYMENT_APPROVED' : 'PAYMENT_REJECTED', entityType: 'ASSESSOR_PAYMENT', entityId: submission.id, newValues: { currency: submission.currency, receivedAmount: receivedNow, totalReceived: received }, reason: remarks });
  if (action === 'SUCCESS' && cents(received) === cents(item.paymentAmount)) {
    const application = item.account.applications.find(app => app.pathway === item.course.pathway);
    return registerApproved(tx, { ...item, application, applicationId: application.id });
  }
  return updated;
}, { isolationLevel: 'Serializable' });

module.exports = { submit, review };
