const prisma = require("../db/prisma");
const { notify } = require("./notification.service");
const ApiError = require("../utils/apiError");
const {
  prepareApplication,
  createApplicationRecord,
} = require("./application.service");
const { safeTrainingSelect } = require("../utils/trainingSelect");
const { createAuditLog } = require("../utils/audit");
const { summarizePayments, withPaymentSummary } = require("../utils/paymentSummary");
const { calculateFee } = require("../utils/feeCalculation");
const {
  persistPaymentScreenshot,
  removePaymentScreenshot,
} = require("../utils/uploadStorage");
const {
  validateRetryPayment,
  validatePaymentApproval,
  validateScreenshot,
  validatePaymentFields,
} = require("../utils/paymentValidation");

const normalizeReceivedAmount = (value, maximum, currency = "INR") => {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new ApiError(400, "Actual amount received must be greater than zero.");
  }
  const rounded = Number(amount.toFixed(2));
  if (rounded > maximum) {
    throw new ApiError(400, `Actual amount received cannot exceed the submitted amount of ${currency} ${maximum.toFixed(2)}.`);
  }
  return rounded;
};

const availableBalance = (application, excludedPaymentId) => {
  const summary = summarizePayments(application);
  const otherPending = (application.payments || [])
    .filter((payment) => payment.status === "PENDING" && payment.id !== excludedPaymentId)
    .reduce((total, payment) => total + Number(payment.amount), 0);
  return Math.max(0, Number((summary.fee - summary.approved - otherPending).toFixed(2)));
};

const paymentInclude = {
  application: {
    include: {
      training: { select: safeTrainingSelect },
      payments: true,
      user: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          phone: true,
        },
      },
    },
  },
  approvedBy: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
    },
  },
};

const attachSummary = (payment) => ({
  ...payment,
  application: withPaymentSummary(payment.application),
});

const createInstallment = async ({
  tx,
  application,
  paymentMethod,
  transactionId,
  screenshotUrl,
}) => {
  const maximum = availableBalance(application);
  if (maximum <= 0) {
    throw new ApiError(400, "No payment balance is currently available.");
  }
  const payment = await tx.payment.create({
    data: {
      applicationId: application.id,
      submittedByAdminId: require('./managedContext').getStore()?.actorId || null,
      amount: maximum,
      paymentMethod,
      transactionId,
      screenshotUrl,
      paidAt: new Date(),
    },
    include: paymentInclude,
  });
  return attachSummary(payment);
};

const applyWithPayment = async (
  userId,
  trainingId,
  paymentMethod,
  transactionId,
  file,
  currency = "INR",
  gstNumber,
  memberIds = []
) => {
  const parsedTrainingId = Number(trainingId);
  if (!Number.isInteger(parsedTrainingId) || parsedTrainingId <= 0) throw new ApiError(400, "Training ID must be a positive integer.");
  currency = String(currency || "INR").toUpperCase();
  if (!["INR", "USD"].includes(currency)) {
    throw new ApiError(400, "Payment currency must be INR or USD.");
  }
  validateScreenshot(file);
  ({ paymentMethod, transactionId } = validatePaymentFields(paymentMethod, transactionId));
  const screenshotUrl = await persistPaymentScreenshot(file);

  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(1003, CAST(${parsedTrainingId} AS INTEGER))::text`;
      const prepared = await prepareApplication(tx, userId, parsedTrainingId, {
        allowExistingUnpaid: true,
        memberIds,
      });
      const selectedPrice = currency === "USD"
        ? Number(prepared.training.priceUSD)
        : Number(prepared.training.price);
      if (selectedPrice <= 0) {
        throw new ApiError(400, "This training is free and does not require payment.");
      }
      if (
        prepared.existingApplication
        && prepared.existingApplication.currency !== currency
      ) {
        throw new ApiError(400, "Remaining installments must use the original application currency.");
      }

      let application;
      if (prepared.extendingExisting) {
        const totalSeatCount = prepared.existingApplication.seatCount + prepared.seatCount;
        const fee = calculateFee(selectedPrice * totalSeatCount, currency);
        application = await tx.application.update({
          where: { id: prepared.existingApplication.id },
          data: {
            seatCount: totalSeatCount,
            baseFeeAmount: fee.baseFee,
            gstRate: fee.gstRate,
            gstAmount: fee.gstAmount,
            feeAmount: fee.totalFee,
            status: "PENDING",
            approvedAt: null,
            approvedById: null,
            attendees: { create: prepared.attendees },
          },
          include: { payments: true, attendees: true },
        });
      } else {
        application = prepared.existingApplication || await createApplicationRecord(
          tx,
          userId,
          prepared.trainingId,
          "PENDING",
          selectedPrice,
          currency,
          gstNumber,
          prepared.attendees
        );
      }
      if (!application.payments) application.payments = [];
      return createInstallment({
        tx,
        application,
        paymentMethod,
        transactionId,
        screenshotUrl,
      });
    });
  } catch (error) {
    await removePaymentScreenshot(screenshotUrl);
    throw error;
  }
};

const createPayment = async (
  userId,
  applicationId,
  paymentMethod,
  transactionId,
  file
) => {
  validateScreenshot(file);
  ({ paymentMethod, transactionId } = validatePaymentFields(paymentMethod, transactionId));
  const parsedApplicationId = Number(applicationId);
  if (!Number.isInteger(parsedApplicationId) || parsedApplicationId <= 0) {
    throw new ApiError(400, "Application ID must be a positive integer.");
  }
  const screenshotUrl = await persistPaymentScreenshot(file);

  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(1001, CAST(${parsedApplicationId} AS INTEGER))::text`;
      const application = await tx.application.findUnique({
        where: { id: parsedApplicationId },
        include: { training: true, payments: true },
      });
      if (!application) throw new ApiError(404, "Application not found.");
      if (application.userId !== Number(userId)) throw new ApiError(403, "You are not authorized to make payment for this application.");
      if (application.status === "REJECTED" || application.paymentWaived) throw new ApiError(400, "Payment cannot be made for this application.");
      return createInstallment({ tx, application, paymentMethod, transactionId, screenshotUrl });
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    await removePaymentScreenshot(screenshotUrl);
    throw error;
  }
};

const retryPayment = async (
  paymentId,
  userId,
  paymentMethod,
  transactionId,
  file
) => {
  const parsedPaymentId = Number(paymentId);
  if (!Number.isInteger(parsedPaymentId) || parsedPaymentId <= 0) throw new ApiError(400, "Payment ID must be a positive integer.");
  validateScreenshot(file);
  ({ paymentMethod, transactionId } = validatePaymentFields(paymentMethod, transactionId));
  const existingPayment = await prisma.payment.findUnique({
    where: { id: parsedPaymentId },
    select: { applicationId: true },
  });
  if (!existingPayment) throw new ApiError(404, "Payment not found.");

  const screenshotUrl = await persistPaymentScreenshot(file);
  let previousScreenshotUrl;
  try {
    const updated = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(1001, CAST(${existingPayment.applicationId} AS INTEGER))::text`;
      const payment = await tx.payment.findUnique({
        where: { id: parsedPaymentId },
        include: { application: { include: { training: true, payments: true } } },
      });
      validateRetryPayment(payment);
      if (payment.application.userId !== Number(userId)) throw new ApiError(403, "You are not authorized to retry this payment.");
      if (Number(payment.amount) > availableBalance(payment.application, payment.id)) throw new ApiError(400, "This installment is now greater than the remaining balance.");
      previousScreenshotUrl = payment.screenshotUrl;
      return tx.payment.update({
        where: { id: payment.id },
        data: { paymentMethod, transactionId, screenshotUrl, submittedByAdminId: require('./managedContext').getStore()?.actorId || null, status: "PENDING", remarks: null, approvedAt: null, approvedById: null, paidAt: new Date() },
        include: paymentInclude,
      });
    }, { isolationLevel: "Serializable" });
    await removePaymentScreenshot(previousScreenshotUrl).catch(error => console.error("Old payment proof cleanup failed:", error.message));
    return attachSummary(updated);
  } catch (error) {
    await removePaymentScreenshot(screenshotUrl);
    throw error;
  }
};

const getMyPayments = async (userId) => {
  const payments = await prisma.payment.findMany({
    where: { application: { userId: Number(userId) } },
    include: paymentInclude,
    orderBy: { createdAt: "desc" },
  });
  return payments.map(attachSummary);
};

const getPaymentById = async (paymentId) => {
  const payment = await prisma.payment.findUnique({
    where: { id: Number(paymentId) },
    include: {
      ...paymentInclude,
      application: {
        include: {
          user: paymentInclude.application.include.user,
          training: {
            include: {
              trainer: {
                select: { id: true, firstName: true, lastName: true, email: true },
              },
            },
          },
          payments: true,
        },
      },
    },
  });
  if (!payment) throw new ApiError(404, "Payment not found.");
  return attachSummary(payment);
};

const getAllPayments = async (trainingId) => {
  const payments = await prisma.payment.findMany({
    where: { application: { trainingId: require('../utils/queryId')(trainingId) } },
    include: {
      ...paymentInclude,
      application: {
        include: {
          user: paymentInclude.application.include.user,
          training: {
            select: {
              id: true,
              title: true,
              trainingDate: true,
              timezone: true,
              mode: true,
              price: true,
              status: true,
            },
          },
          payments: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });
  return payments.map(attachSummary);
};

const approvePayment = async (paymentId, receivedAmount, actor, metadata, reason) => {
  const parsedPaymentId = Number(paymentId);
  if (!Number.isInteger(parsedPaymentId) || parsedPaymentId <= 0) throw new ApiError(400, "Payment ID must be a positive integer.");
  const existingPayment = await prisma.payment.findUnique({ where: { id: parsedPaymentId }, select: { applicationId: true } });
  if (!existingPayment) throw new ApiError(404, "Payment not found.");
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(1001, CAST(${existingPayment.applicationId} AS INTEGER))::text`;
    const payment = await tx.payment.findUnique({
      where: { id: parsedPaymentId },
      include: {
        application: {
          include: { training: true, payments: true, user: true },
        },
      },
    });
    validatePaymentApproval(payment);
    require('../utils/paymentReviewer')(actor.id, payment.submittedByAdminId, 'general', payment.id);
    const maximumReceivable = Math.min(Number(payment.amount), availableBalance(payment.application, payment.id));
    const normalizedReceivedAmount = normalizeReceivedAmount(receivedAmount, maximumReceivable, payment.application.currency);

    const updatedPayment = await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: "SUCCESS",
        receivedAmount: normalizedReceivedAmount,
        approvedAt: new Date(),
        approvedById: Number(actor.id),
      },
      include: paymentInclude,
    });
    const summary = summarizePayments(updatedPayment.application);
    await tx.application.update({
      where: { id: payment.applicationId },
      data: summary.fullyPaid ? {
        status: "APPROVED",
        approvedAt: new Date(),
        approvedById: Number(actor.id),
      } : {
        status: "PENDING",
        approvedAt: null,
        approvedById: null,
      },
    });
    await createAuditLog(tx, {
      action: "PAYMENT_APPROVED",
      entityType: "PAYMENT",
      entityId: payment.id,
      actor,
      targetUserId: payment.application.userId,
      oldValues: { status: payment.status },
      newValues: {
        status: "SUCCESS",
        submittedAmount: Number(payment.amount),
        receivedAmount: normalizedReceivedAmount,
        approvedTotal: summary.approved,
        remainingBalance: summary.remaining,
      },
      reason,
      metadata,
    });
    await notify(tx, payment.application.userId, {
      title: summary.fullyPaid ? "Registration confirmed" : "Payment approved",
      message: summary.fullyPaid
        ? `Your payment for ${payment.application.training.title} is complete and your registration is confirmed.`
        : `A payment for ${payment.application.training.title} was approved. A balance remains.`,
      link: "/dashboard/user/payments", category: "PAYMENT",
    });
    return attachSummary(updatedPayment);
  });
};

const rejectPayment = async (paymentId, actor, remarks, metadata) => {
  const parsedPaymentId = Number(paymentId);
  if (!Number.isInteger(parsedPaymentId) || parsedPaymentId <= 0) throw new ApiError(400, "Payment ID must be a positive integer.");
  const existingPayment = await prisma.payment.findUnique({ where: { id: parsedPaymentId }, select: { applicationId: true } });
  if (!existingPayment) throw new ApiError(404, "Payment not found.");
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(1001, CAST(${existingPayment.applicationId} AS INTEGER))::text`;
    const payment = await tx.payment.findUnique({
      where: { id: parsedPaymentId },
      include: {
        application: {
          include: { training: true, payments: true, user: true },
        },
      },
    });
    validatePaymentApproval(payment);
    const updatedPayment = await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: "FAILED",
        remarks,
        approvedAt: new Date(),
        approvedById: Number(actor.id),
      },
      include: paymentInclude,
    });
    const summary = summarizePayments(updatedPayment.application);
    await tx.application.update({
      where: { id: payment.applicationId },
      data: { status: summary.fullyPaid ? "APPROVED" : "PENDING" },
    });
    await createAuditLog(tx, {
      action: "PAYMENT_REJECTED",
      entityType: "PAYMENT",
      entityId: payment.id,
      actor,
      targetUserId: payment.application.userId,
      oldValues: { status: payment.status },
      newValues: {
        status: "FAILED",
        amount: Number(payment.amount),
        approvedTotal: summary.approved,
        remainingBalance: summary.remaining,
      },
      reason: remarks,
      metadata,
    });
    return attachSummary(updatedPayment);
  });
};

module.exports = {
  applyWithPayment,
  createPayment,
  retryPayment,
  getMyPayments,
  getPaymentById,
  getAllPayments,
  approvePayment,
  rejectPayment,
};
