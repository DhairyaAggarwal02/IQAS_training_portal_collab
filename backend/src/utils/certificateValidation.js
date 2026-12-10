const prisma = require("../db/prisma");
const ApiError = require("./apiError");
const calculateTrainingStatus = require("./trainingStatus");
const { summarizePayments } = require("./paymentSummary");

const validateApplication = async (applicationId, client = prisma, { requireFeedback = true } = {}) => {
  const application = await client.application.findUnique({
    where: {
      id: Number(applicationId),
    },
    include: {
      payments: true,
      certificates: { where: { status: "VALID" } },
      feedback: true,
      feedbackSubmissions: true,
      training: true,
      attendees: { include: { organizationMember: true } },
      user: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          certificateDisplayName: true,
          certificateTitle: true,
          certificateCustomTitle: true,
          accountType: true,
          email: true,
          phone: true,
        },
      },
    },
  });

  if (!application) {
    throw new ApiError(404, "Application not found.");
  }

  if (application.status !== "APPROVED") {
    throw new ApiError(
      400,
      "Certificate can only be issued for approved applications."
    );
  }

  const requiresPayment = Number(application.feeAmount ?? application.training.price) > 0;

  const paymentSummary = summarizePayments(application);

  if (requiresPayment && application.payments.length === 0 && !application.paymentWaived) {
    throw new ApiError(
      400,
      "Payment not found for this application."
    );
  }

  const recipientNames = application.attendees.map(attendee => (
    application.user.accountType === "ORGANISATION"
      ? attendee.organizationMember?.certificateDisplayName || attendee.certificateDisplayName
      : application.user.certificateDisplayName
  ));
  if (!recipientNames.length || recipientNames.some(name => !name?.trim())) {
    throw new ApiError(
      400,
      "Certificate cannot be issued until every attendee has a Certificate Display Name."
    );
  }

  if (
    ["ADMIN_LATE", "SUPER_ADMIN_RETROACTIVE"].includes(application.enrollmentSource)
    && !application.attendanceConfirmed
  ) {
    throw new ApiError(
      400,
      "Attendance must be confirmed before issuing a certificate for an administrative enrollment."
    );
  }

  if (application.certificateWithheld) {
    throw new ApiError(
      400,
      "Certificate issuance is currently withheld for this application."
    );
  }

  if (
    requiresPayment &&
    !application.paymentWaived &&
    !paymentSummary.fullyPaid
  ) {
    throw new ApiError(
      400,
      "Certificate can only be issued after successful payment."
    );
  }

  const trainingStatus = calculateTrainingStatus(application.training);

  if (trainingStatus !== "COMPLETED") {
    throw new ApiError(
      400,
      "Certificate can only be issued after training is completed."
    );
  }

  if (
    requireFeedback
    && application.feedbackRequired
    && !application.feedback
    && application.feedbackSubmissions.length === 0
  ) {
    throw new ApiError(
      400,
      "Feedback must be submitted or marked as not required before issuing certificates."
    );
  }

  return application;
};

const validateCertificate = (certificate) => {
  if (!certificate) {
    throw new ApiError(404, "Certificate not found.");
  }
};

module.exports = {
  validateApplication,
  validateCertificate,
};
