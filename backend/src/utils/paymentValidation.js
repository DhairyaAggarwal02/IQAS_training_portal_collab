const prisma = require("../db/prisma");
const ApiError = require("./apiError");
const {
  requirePositiveInteger,
  requireString,
  requireEnum,
} = require("./inputValidation");

// Validate Application
const validateApplication = async (applicationId, userId) => {
  const application = await prisma.application.findUnique({
    where: {
      id: requirePositiveInteger(applicationId, "Application ID"),
    },
    include: {
      training: true,
      payments: true,
    },
  });

  if (!application) {
    throw new ApiError(404, "Application not found.");
  }

  if (application.userId !== Number(userId)) {
    throw new ApiError(
      403,
      "You are not authorized to make payment for this application."
    );
  }

  if (application.status === "REJECTED" || application.paymentWaived) {
    throw new ApiError(
      400,
      "Payment cannot be made for this application."
    );
  }

  return application;
};

// Validate Retry Payment
const validateRetryPayment = (payment) => {
  if (!payment) {
    throw new ApiError(404, "Payment not found.");
  }

  if (payment.status !== "FAILED") {
    throw new ApiError(
      400,
      "Only failed payments can be retried."
    );
  }
};

// Validate Payment Approval
const validatePaymentApproval = (payment) => {
  if (!payment) {
    throw new ApiError(404, "Payment not found.");
  }

  if (payment.status !== "PENDING") {
    throw new ApiError(
      400,
      "Only pending payments can be approved."
    );
  }
};

const validatePaymentFields = (paymentMethod, transactionId) => ({
  paymentMethod: requireEnum(
    paymentMethod,
    "Payment method",
    ["UPI", "NET_BANKING"]
  ),
  transactionId: requireString(transactionId, "Transaction ID", {
    min: 3,
    max: 100,
  }),
});

// Validate Screenshot
const validateScreenshot = (file) => {
  if (!file) {
    throw new ApiError(
      400,
      "Payment screenshot is required."
    );
  }
};

module.exports = {
  validateApplication,
  validateRetryPayment,
  validatePaymentApproval,
  validateScreenshot,
  validatePaymentFields,
};
