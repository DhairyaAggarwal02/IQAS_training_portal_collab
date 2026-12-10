const prisma = require("../db/prisma");
const ApiError = require("./apiError");
const { uniqueRoles } = require("./userRoles");
const {
  validateTimeZone,
  dateKeyInTimeZone,
  localDateTimeToUtc,
} = require("./timezone");

const validateTrainingDates = (
  trainingDate,
  registrationDeadline,
  startTime,
  endTime,
  timezone,
  { allowPastStart = false, allowPastDeadline = false } = {}
) => {
  const now = new Date();
  timezone = validateTimeZone(timezone);
  const trainingDateObj = localDateTimeToUtc(
    trainingDate,
    timezone,
    "Training date",
    { hour: 12 }
  );
  const registrationDeadlineObj = localDateTimeToUtc(
    registrationDeadline,
    timezone,
    "Registration deadline"
  );
  const startTimeObj = localDateTimeToUtc(startTime, timezone, "Start time");
  const endTimeObj = localDateTimeToUtc(endTime, timezone, "End time");

  // Training cannot be in the past
  if (!allowPastStart && startTimeObj <= now) {
    throw new ApiError(
      400,
      "Training start date and time cannot be in the past."
    );
  }

  // Registration deadline cannot be in the past
  if (!allowPastDeadline && registrationDeadlineObj <= now) {
    throw new ApiError(
      400,
      "Registration deadline cannot be in the past."
    );
  }

  // Registration deadline before training
  if (registrationDeadlineObj >= startTimeObj) {
    throw new ApiError(
      400,
      "Registration deadline must be before the training starts."
    );
  }

  // End time validation
  if (startTimeObj >= endTimeObj) {
    throw new ApiError(
      400,
      "End time must be greater than start time."
    );
  }

  if (dateKeyInTimeZone(trainingDateObj, timezone) !== dateKeyInTimeZone(startTimeObj, timezone)) {
    throw new ApiError(400, "Training date must match the start date.");
  }

  return {
    trainingDateObj,
    registrationDeadlineObj,
    startTimeObj,
    endTimeObj,
    timezone,
  };
};

const validateCapacityAndPrice = (capacity, price) => {
  if (!Number.isSafeInteger(Number(capacity)) || Number(capacity) <= 0) {
    throw new ApiError(
      400,
      "Capacity must be greater than zero."
    );
  }

  if (!Number.isFinite(Number(price)) || Number(price) < 0) {
    throw new ApiError(
      400,
      "Price cannot be negative."
    );
  }
};

const validateTrainer = async (
  trainerId,
  startTime,
  endTime,
  trainingId = null
) => {
  if (!trainerId) {
    return;
  }

  const trainer = await prisma.user.findUnique({
    where: {
      id: Number(trainerId),
    },
    include: { roleGrants: { select: { role: true } } },
  });

  if (!trainer) {
    throw new ApiError(404, "Trainer not found.");
  }

  if (!uniqueRoles(trainer).includes("TRAINER")) {
    throw new ApiError(
      400,
      "Selected user is not a trainer."
    );
  }

  if (!trainer.isActive) {
    throw new ApiError(400, "Selected trainer account is deactivated.");
  }
  if (trainer.trainerVerificationStatus !== "VERIFIED") {
    throw new ApiError(400, "Selected trainer has not completed verification.");
  }

  const overlappingTraining = await prisma.training.findFirst({
    where: {
      trainerAssignments: { some: { trainerId: Number(trainerId) } },
      isActive: true,
      status: "ACTIVE",

      ...(trainingId && {
        id: {
          not: Number(trainingId),
        },
      }),

      startTime: {
        lt: endTime,
      },

      endTime: {
        gt: startTime,
      },
    },
  });

  if (overlappingTraining) {
    throw new ApiError(
      400,
      "Trainer is already assigned to another training during this time."
    );
  }
};

const validateDuplicateTraining = async (
  title,
  trainingDate,
  startTime,
  trainingId = null
) => {
  const duplicate = await prisma.training.findFirst({
    where: {
      title,
      trainingDate,
      startTime,
      isActive: true,

      ...(trainingId && {
        id: {
          not: Number(trainingId),
        },
      }),
    },
  });

  if (duplicate) {
    throw new ApiError(
      400,
      "A training with the same title, date and start time already exists."
    );
  }
};

module.exports = {
  validateTrainingDates,
  validateCapacityAndPrice,
  validateTrainer,
  validateDuplicateTraining,
};
