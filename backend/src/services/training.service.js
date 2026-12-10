const prisma = require("../db/prisma");
const ApiError = require("../utils/apiError");
const calculateTrainingStatus = require("../utils/trainingStatus");
const {
  requireString,
  optionalUrl,
  requireEnum,
} = require("../utils/inputValidation");
const { createAuditLog } = require("../utils/audit");
const { removeTrainingImage } = require("./trainingImage.service");
const {
  TRAINER_ASSIGNMENT_TERMS,
  TRAINER_ASSIGNMENT_TERMS_VERSION,
} = require("../constants/trainerAssignmentTerms");

const {
  validateTrainingDates,
  validateCapacityAndPrice,
  validateTrainer,
  validateDuplicateTraining,
} = require("../utils/trainingValidation");

const trainerInvitationInclude = {
  trainer: {
    select: { id: true, firstName: true, lastName: true, email: true },
  },
  invitedBy: {
    select: { id: true, firstName: true, lastName: true, email: true },
  },
};

const normalizeTrainerFee = (value) => {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new ApiError(400, "Trainer compensation must be greater than zero.");
  }
  return Number(amount.toFixed(2));
};

const createPendingTrainerInvitation = async (
  tx,
  training,
  trainerId,
  offeredAmount,
  actor
) => {
  await tx.trainingTrainerInvitation.updateMany({
    where: { trainingId: training.id, trainerId: Number(trainerId), status: "PENDING" },
    data: { status: "CANCELLED", respondedAt: new Date() },
  });
  const invitation = await tx.trainingTrainerInvitation.create({
    data: {
      trainingId: training.id,
      trainerId: Number(trainerId),
      offeredAmount: normalizeTrainerFee(offeredAmount),
      invitedById: Number(actor.id),
    },
    include: trainerInvitationInclude,
  });
  await createAuditLog(tx, {
    action: "TRAINER_INVITED",
    entityType: "TRAINER_INVITATION",
    entityId: invitation.id,
    actor,
    targetUserId: Number(trainerId),
    newValues: {
      trainingId: training.id,
      trainingTitle: training.title,
      trainerId: Number(trainerId),
      offeredAmount: Number(invitation.offeredAmount),
    },
  });
  return invitation;
};

const createTraining = async (data, user) => {
  const {
    title,
    description,
    trainerId,
    trainerFee,
    trainerOffers,
    trainingDate,
    registrationDeadline,
    startTime,
    endTime,
    timezone,
    mode,
    price,
    priceUSD,
    capacity,
    meetingLink,
    certificatePrefix,
    imageUrl,
  } = data;

  // Required fields validation
  if (
    !title ||
    !description ||
    !registrationDeadline ||
    !startTime ||
    !endTime ||
    !mode ||
    price === undefined ||
    capacity === undefined
  ) {
    throw new ApiError(400, "All required fields must be provided.");
  }

  const normalizedTitle = requireString(title, "Title", { max: 160 });
  const normalizedDescription = requireString(description, "Description", { max: 5000 });
  const normalizedMode = requireEnum(mode, "Mode", ["ONLINE", "OFFLINE", "HYBRID"]);
  const normalizedPrefix = requireString(certificatePrefix || "CERT", "Certificate prefix", { max: 30 });
  const normalizedMeetingLink = optionalUrl(meetingLink, "Meeting link");
  const normalizedPriceUSD = priceUSD === undefined || priceUSD === "" ? 0 : Number(priceUSD);
  const normalizedImageUrl = imageUrl?.startsWith("/api/v1/trainings/images/")
    ? imageUrl
    : optionalUrl(imageUrl, "Image URL");

  const {
    trainingDateObj,
    registrationDeadlineObj,
    startTimeObj,
    endTimeObj,
    timezone: normalizedTimezone,
  } = validateTrainingDates(
    trainingDate || startTime,
    registrationDeadline,
    startTime,
    endTime,
    timezone
  );

  validateCapacityAndPrice(capacity, price);
  validateCapacityAndPrice(capacity, normalizedPriceUSD);

  await validateDuplicateTraining(
    normalizedTitle,
    trainingDateObj,
    startTimeObj
  );

  const normalizedOffers = Array.isArray(trainerOffers)
    ? trainerOffers
    : (trainerId ? [{ trainerId, offeredAmount: trainerFee }] : []);
  const seenTrainerIds = new Set();
  for (const offer of normalizedOffers) {
    const selectedTrainerId = Number(offer.trainerId);
    if (seenTrainerIds.has(selectedTrainerId)) {
      throw new ApiError(400, "Each trainer may only be invited once.");
    }
    seenTrainerIds.add(selectedTrainerId);
    await validateTrainer(selectedTrainerId, startTimeObj, endTimeObj);
    normalizeTrainerFee(offer.offeredAmount);
  }

  const training = await prisma.$transaction(async (tx) => {
    const created = await tx.training.create({
      data: {
      title: normalizedTitle,
      description: normalizedDescription,

      trainerId: null,

      createdById: user.id,

      trainingDate: trainingDateObj,
      registrationDeadline: registrationDeadlineObj,

      startTime: startTimeObj,
      endTime: endTimeObj,
      timezone: normalizedTimezone,

      mode: normalizedMode,
      price,
      priceUSD: normalizedPriceUSD,
      capacity: Number(capacity),

      meetingLink: normalizedMeetingLink,
      certificatePrefix: normalizedPrefix,
      imageUrl: normalizedImageUrl,
      },
    });
    for (const offer of normalizedOffers) {
      await createPendingTrainerInvitation(
        tx,
        created,
        offer.trainerId,
        offer.offeredAmount,
        user
      );
    }
    return tx.training.findUnique({
      where: { id: created.id },
      include: {
        trainer: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
        trainerInvitations: {
          where: { status: "PENDING" },
          include: trainerInvitationInclude,
          orderBy: { createdAt: "desc" },
        },
      },
    });
  });

  training.pendingTrainerInvitations = training.trainerInvitations;
  training.pendingTrainerInvitation = training.trainerInvitations[0] || null;
  delete training.trainerInvitations;

  training.status = calculateTrainingStatus(training);

  return training;
};
const getAllTrainings = async ({
  trainingId,
  includeMeetingLink = false,
  includeCancelled = false,
  includeApplicationCount = false,
  includeTrainerInvitations = false,
} = {}) => {
  const trainings = await prisma.training.findMany({
    where: {
      id: require('../utils/queryId')(trainingId),
      isActive: true,
      ...(!includeCancelled && { status: "ACTIVE" }),
    },

    include: {
      ...(includeMeetingLink && {
        materials: {
          select: { id: true, originalName: true, mimeType: true, sizeBytes: true, uploadedAt: true },
          orderBy: { uploadedAt: "asc" },
        },
      }),
      trainer: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
        },
      },
      trainerAssignments: {
        include: {
          trainer: {
            select: { id: true, firstName: true, lastName: true, email: true },
          },
        },
      },
      ...(includeApplicationCount && {
        _count: {
          select: {
            applications: true,
          },
        },
      }),
      ...(includeTrainerInvitations && {
        trainerInvitations: {
          where: { status: "PENDING" },
          include: trainerInvitationInclude,
          orderBy: { createdAt: "desc" },
        },
        trainerPayouts: true,
      }),
    },

    orderBy: {
      trainingDate: "asc",
    },
  });

  return trainings.map((training) => {
    const result = {
      ...training,
      status: calculateTrainingStatus(training),
    };
    if (includeTrainerInvitations) {
      result.pendingTrainerInvitation = result.trainerInvitations[0] || null;
      result.pendingTrainerInvitations = result.trainerInvitations;
      delete result.trainerInvitations;
    }
    result.hasMaterial = Boolean(result.materialStorageKey) || Boolean(result.materials?.length);
    delete result.materialStorageKey;
    if (!includeMeetingLink) {
      delete result.materialOriginalName;
      delete result.materialMimeType;
      delete result.materialUploadedAt;
      delete result.materialUploadedById;
      if (result.trainer) delete result.trainer.email;
      result.trainerAssignments = result.trainerAssignments.map(assignment => ({
        trainer: assignment.trainer ? {
          id: assignment.trainer.id,
          firstName: assignment.trainer.firstName,
          lastName: assignment.trainer.lastName,
        } : null,
      }));
      delete result.trainerId;
      delete result.createdById;
      delete result.updatedById;
    }
    if (!includeMeetingLink) delete result.meetingLink;
    return result;
  });
};

const getTrainingById = async (id, { includeMeetingLink = false } = {}) => {
  const training = await prisma.training.findFirst({
    where: {
      id: Number(id),
      isActive: true,
      status: "ACTIVE",
    },

    include: {
      trainer: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
        },
      },
      trainerAssignments: {
        include: {
          trainer: {
            select: { id: true, firstName: true, lastName: true, email: true },
          },
        },
      },
    },
  });

  if (!training) {
    throw new ApiError(404, "Training not found.");
  }

  training.status = calculateTrainingStatus(training);
  training.hasMaterial = Boolean(training.materialStorageKey);
  delete training.materialStorageKey;
  delete training.materialOriginalName;
  delete training.materialMimeType;
  delete training.materialUploadedAt;
  delete training.materialUploadedById;
  if (!includeMeetingLink) {
    delete training.meetingLink;
    if (training.trainer) delete training.trainer.email;
    training.trainerAssignments = training.trainerAssignments.map(assignment => ({
      trainer: assignment.trainer ? {
        id: assignment.trainer.id,
        firstName: assignment.trainer.firstName,
        lastName: assignment.trainer.lastName,
      } : null,
    }));
    delete training.trainerId;
    delete training.createdById;
    delete training.updatedById;
  }

  return training;
};

const getTrainerTrainings = async (trainerId) => {
  const trainings = await prisma.training.findMany({
    where: {
      trainerAssignments: { some: { trainerId: Number(trainerId) } },
      isActive: true,
    },
    select: {
      id: true,
      title: true,
      description: true,
      trainingDate: true,
      startTime: true,
      endTime: true,
      timezone: true,
      mode: true,
      meetingLink: true,
      status: true,
    },
    orderBy: {
      trainingDate: "asc",
    },
  });

  return trainings.map((training) => {
    const status = calculateTrainingStatus(training);
    return {
      ...training,
      status,
      meetingLink: ["UPCOMING", "ONGOING"].includes(status)
        ? training.meetingLink
        : null,
    };
  });
};

const getTrainerInvitations = async (trainerId) => {
  const invitations = await prisma.trainingTrainerInvitation.findMany({
    where: {
      trainerId: Number(trainerId),
      status: "PENDING",
      training: {
        is: {
          isActive: true,
          status: "ACTIVE",
          endTime: { gt: new Date() },
        },
      },
    },
    include: {
      training: {
        select: {
          id: true,
          title: true,
          description: true,
          trainingDate: true,
          startTime: true,
          endTime: true,
          timezone: true,
          mode: true,
        },
      },
      invitedBy: trainerInvitationInclude.invitedBy,
    },
    orderBy: { createdAt: "desc" },
  });
  return invitations.map(invitation => ({
    ...invitation,
    acceptanceTerms: {
      version: TRAINER_ASSIGNMENT_TERMS_VERSION,
      clauses: TRAINER_ASSIGNMENT_TERMS,
    },
  }));
};

const respondToTrainerInvitation = async (
  invitationId,
  trainerId,
  accepted,
  responseReason,
  termsAccepted,
  termsVersion,
  metadata
) => {
  if (typeof accepted !== "boolean") {
    throw new ApiError(400, "accepted must be true or false.");
  }
  const normalizedInvitationId = Number(invitationId);
  if (!Number.isSafeInteger(normalizedInvitationId) || normalizedInvitationId <= 0) {
    throw new ApiError(400, "Invitation ID must be a positive integer.");
  }
  const normalizedReason = String(responseReason || "").trim().slice(0, 1000);

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(${normalizedInvitationId})::text`;
    const invitation = await tx.trainingTrainerInvitation.findUnique({
      where: { id: normalizedInvitationId },
      include: {
        training: true,
        trainer: true,
      },
    });
    if (!invitation || invitation.trainerId !== Number(trainerId)) {
      throw new ApiError(404, "Trainer assignment request not found.");
    }
    if (invitation.status !== "PENDING") {
      throw new ApiError(400, "This trainer assignment request has already been answered.");
    }
    if (!invitation.trainer.isActive) {
      throw new ApiError(403, "Your trainer account is deactivated.");
    }

    if (!accepted) {
      const rejected = await tx.trainingTrainerInvitation.update({
        where: { id: invitation.id },
        data: {
          status: "REJECTED",
          respondedAt: new Date(),
          responseReason: normalizedReason || null,
        },
        include: {
          training: true,
          ...trainerInvitationInclude,
        },
      });
      await createAuditLog(tx, {
        action: "TRAINER_INVITATION_REJECTED",
        entityType: "TRAINER_INVITATION",
        entityId: invitation.id,
        actor: invitation.trainer,
        targetUserId: invitation.trainerId,
        oldValues: { status: "PENDING" },
        newValues: { status: "REJECTED", trainingId: invitation.trainingId },
        reason: normalizedReason || undefined,
      });
      return rejected;
    }

    if (termsAccepted !== true) {
      throw new ApiError(400, "You must accept the trainer assignment terms before accepting this training.");
    }
    if (termsVersion !== TRAINER_ASSIGNMENT_TERMS_VERSION) {
      throw new ApiError(409, "The trainer assignment terms have changed. Review the current terms and try again.");
    }

    if (
      !invitation.training.isActive
      || invitation.training.status !== "ACTIVE"
      || invitation.training.endTime <= new Date()
    ) {
      throw new ApiError(400, "This training is no longer available for assignment.");
    }

    await tx.$queryRaw`SELECT pg_advisory_xact_lock(${Number(trainerId) + 1000000})::text`;
    const overlap = await tx.training.findFirst({
      where: {
        id: { not: invitation.trainingId },
        trainerAssignments: { some: { trainerId: Number(trainerId) } },
        isActive: true,
        status: "ACTIVE",
        startTime: { lt: invitation.training.endTime },
        endTime: { gt: invitation.training.startTime },
      },
      select: { title: true },
    });
    if (overlap) {
      throw new ApiError(
        400,
        `You are already assigned to "${overlap.title}" during this time.`
      );
    }

    await tx.trainingTrainerAssignment.create({
      data: {
        trainingId: invitation.trainingId,
        trainerId: Number(trainerId),
        invitationId: invitation.id,
        agreedAmount: invitation.offeredAmount,
      },
    });
    if (!invitation.training.trainerId) {
      await tx.training.update({
        where: { id: invitation.trainingId },
        data: { trainerId: Number(trainerId) },
      });
    }
    await tx.trainerPayout.upsert({
      where: {
        trainingId_trainerId: {
          trainingId: invitation.trainingId,
          trainerId: Number(trainerId),
        },
      },
      create: {
        trainingId: invitation.trainingId,
        trainerId: Number(trainerId),
        amount: invitation.offeredAmount,
      },
      update: {
        trainerId: Number(trainerId),
        amount: invitation.offeredAmount,
        status: "DUE",
        proofUrl: null,
        paidAt: null,
        paidById: null,
        remarks: null,
      },
    });
    const termsAcceptedAt = new Date();
    const termsSnapshot = {
      version: TRAINER_ASSIGNMENT_TERMS_VERSION,
      clauses: TRAINER_ASSIGNMENT_TERMS,
      assignment: {
        trainingId: invitation.trainingId,
        trainingTitle: invitation.training.title,
        startTime: invitation.training.startTime.toISOString(),
        endTime: invitation.training.endTime.toISOString(),
        timezone: invitation.training.timezone,
        offeredAmountINR: Number(invitation.offeredAmount),
      },
    };
    const acceptedInvitation = await tx.trainingTrainerInvitation.update({
      where: { id: invitation.id },
      data: {
        status: "ACCEPTED",
        respondedAt: new Date(),
        responseReason: normalizedReason || null,
        termsVersion: TRAINER_ASSIGNMENT_TERMS_VERSION,
        termsAcceptedAt,
        termsSnapshot,
      },
      include: {
        training: true,
        ...trainerInvitationInclude,
      },
    });
    await createAuditLog(tx, {
      action: "TRAINER_INVITATION_ACCEPTED",
      entityType: "TRAINER_INVITATION",
      entityId: invitation.id,
      actor: invitation.trainer,
      targetUserId: invitation.trainerId,
      oldValues: { status: "PENDING" },
      newValues: {
        status: "ACCEPTED",
        trainingId: invitation.trainingId,
        offeredAmount: Number(invitation.offeredAmount),
        currency: "INR",
        termsVersion: TRAINER_ASSIGNMENT_TERMS_VERSION,
        termsAcceptedAt,
      },
      reason: normalizedReason || undefined,
      metadata,
    });
    return acceptedInvitation;
  });
};

const updateTrainingContent = async (id, data, trainerId) => {
  const allowedFields = new Set(["title", "description"]);
  const suppliedFields = Object.keys(data || {});
  const disallowedFields = suppliedFields.filter((field) => !allowedFields.has(field));

  if (disallowedFields.length > 0) {
    throw new ApiError(
      403,
      "Trainers may only edit the training title and description."
    );
  }

  if (!suppliedFields.length) {
    throw new ApiError(400, "Title or description must be provided.");
  }

  const trainingId = Number(id);
  if (!Number.isSafeInteger(trainingId) || trainingId <= 0) {
    throw new ApiError(400, "Training ID must be a positive integer.");
  }

  const existingTraining = await prisma.training.findFirst({
    where: {
      id: trainingId,
      trainerAssignments: { some: { trainerId: Number(trainerId) } },
      isActive: true,
    },
  });

  if (!existingTraining) {
    throw new ApiError(404, "Assigned training not found.");
  }

  if (existingTraining.status === "CANCELLED") {
    throw new ApiError(400, "Cancelled trainings cannot be edited.");
  }
  if (new Date(existingTraining.endTime).getTime() <= Date.now()) {
    throw new ApiError(403, "Trainers cannot edit completed trainings.");
  }

  const updateData = {};
  if (data.title !== undefined) {
    updateData.title = requireString(data.title, "Title", { max: 160 });
  }
  if (data.description !== undefined) {
    updateData.description = requireString(data.description, "Description", { max: 5000 });
  }

  return prisma.training.update({
    where: {
      id: trainingId,
    },
    data: updateData,
    select: {
      id: true,
      title: true,
      description: true,
      trainingDate: true,
      startTime: true,
      endTime: true,
      timezone: true,
      mode: true,
      status: true,
    },
  });
};

const updateTraining = async (id, data, user, metadata = {}) => {
  const existingTraining = await prisma.training.findUnique({
    where: {
      id: Number(id),
    },
    include: {
      trainerAssignments: true,
      trainerInvitations: {
        where: { status: "PENDING" },
        orderBy: { createdAt: "desc" },
      },
      applications: {
        select: {
          seatCount: true,
          status: true,
          certificates: { where: { status: "VALID" }, select: { id: true } },
        },
      },
    },
  });

  if (!existingTraining || !existingTraining.isActive) {
    throw new ApiError(404, "Training not found.");
  }

  const title = data.title !== undefined
    ? requireString(data.title, "Title", { max: 160 })
    : existingTraining.title;
  const description = data.description !== undefined
    ? requireString(data.description, "Description", { max: 5000 })
    : existingTraining.description;

  const trainerSelectionProvided = data.trainerId !== undefined;
  const trainerId =
    data.trainerId !== undefined
      ? data.trainerId
      : existingTraining.trainerId;
  const requestedTrainerId = trainerId ? Number(trainerId) : null;
  const pendingInvitation = existingTraining.trainerInvitations[0] || null;
  const pendingTrainerId = pendingInvitation?.trainerId || null;
  const trainerFee = data.trainerFee ?? pendingInvitation?.offeredAmount;
  const trainerIsChanging = trainerSelectionProvided
    && requestedTrainerId !== existingTraining.trainerId
    && requestedTrainerId !== pendingTrainerId;
  const shouldCancelPendingInvitation = trainerSelectionProvided
    && Boolean(pendingTrainerId)
    && requestedTrainerId !== pendingTrainerId;

  const trainingDate =
    data.trainingDate ?? existingTraining.trainingDate;

  const registrationDeadline =
    data.registrationDeadline ??
    existingTraining.registrationDeadline;

  const startTime =
    data.startTime ?? existingTraining.startTime;

  const endTime =
    data.endTime ?? existingTraining.endTime;

  const timezone =
    data.timezone ?? existingTraining.timezone;

  const mode = data.mode ?? existingTraining.mode;

  const price =
    data.price !== undefined
      ? Number(data.price)
      : Number(existingTraining.price);
  const priceUSD =
    data.priceUSD !== undefined
      ? Number(data.priceUSD)
      : Number(existingTraining.priceUSD);

  const capacity =
    data.capacity !== undefined
      ? Number(data.capacity)
      : Number(existingTraining.capacity);

  const meetingLink =
    data.meetingLink !== undefined
      ? data.meetingLink
      : existingTraining.meetingLink;

  const certificatePrefix =
    data.certificatePrefix ??
    existingTraining.certificatePrefix;

  const imageUrl =
    data.imageUrl !== undefined
      ? data.imageUrl
      : existingTraining.imageUrl;

  const {
    trainingDateObj,
    registrationDeadlineObj,
    startTimeObj,
    endTimeObj,
    timezone: normalizedTimezone,
  } = validateTrainingDates(
    trainingDate || startTime,
    registrationDeadline,
    startTime,
    endTime,
    timezone,
    {
      allowPastStart: new Date(existingTraining.startTime) <= new Date(),
      allowPastDeadline: new Date(existingTraining.registrationDeadline) <= new Date(),
    }
  );

  const now = new Date();
  const lifecycle = now <= existingTraining.registrationDeadline
    ? "REGISTRATION_OPEN"
    : now < existingTraining.startTime
      ? "REGISTRATION_CLOSED"
      : now <= existingTraining.endTime
        ? "ONGOING"
        : "COMPLETED";
  const changed = {};
  const recordChange = (field, oldValue, newValue, equal = (a, b) => a === b) => {
    if (!equal(oldValue, newValue)) changed[field] = { oldValue, newValue };
  };
  const sameInstant = (first, second) =>
    new Date(first).getTime() === new Date(second).getTime();
  const sameMinute = (first, second) =>
    Math.floor(new Date(first).getTime() / 60000)
      === Math.floor(new Date(second).getTime() / 60000);
  recordChange("title", existingTraining.title, title);
  recordChange("description", existingTraining.description, description);
  recordChange("trainingDate", existingTraining.trainingDate, trainingDateObj, sameInstant);
  recordChange("registrationDeadline", existingTraining.registrationDeadline, registrationDeadlineObj, sameMinute);
  recordChange("startTime", existingTraining.startTime, startTimeObj, sameMinute);
  recordChange("endTime", existingTraining.endTime, endTimeObj, sameMinute);
  recordChange("timezone", existingTraining.timezone, normalizedTimezone);
  recordChange("mode", existingTraining.mode, mode);
  recordChange("price", Number(existingTraining.price), price);
  recordChange("priceUSD", Number(existingTraining.priceUSD), priceUSD);
  recordChange("capacity", Number(existingTraining.capacity), capacity);
  recordChange("meetingLink", existingTraining.meetingLink || "", meetingLink || "");
  recordChange("certificatePrefix", existingTraining.certificatePrefix, certificatePrefix);
  recordChange("imageUrl", existingTraining.imageUrl || "", imageUrl || "");

  if (trainerSelectionProvided) {
    recordChange(
      "trainerOffers",
      existingTraining.trainerId,
      requestedTrainerId
    );
  } else if (data.trainerFee !== undefined && pendingInvitation) {
    recordChange(
      "trainerOffers",
      Number(pendingInvitation.offeredAmount),
      Number(data.trainerFee)
    );
  }
  if (Array.isArray(data.trainerOffers)) {
    const suppliedTrainerIds = data.trainerOffers
      .filter(offer => offer.trainerId)
      .map(offer => Number(offer.trainerId));
    if (new Set(suppliedTrainerIds).size !== suppliedTrainerIds.length) {
      throw new ApiError(400, "Each trainer may only be added once.");
    }
    const normalizeOffersForComparison = offers => offers
      .map(offer => `${Number(offer.trainerId)}:${Number(offer.offeredAmount).toFixed(2)}`)
      .sort();
    const currentOffers = [
      ...existingTraining.trainerAssignments.map(assignment => ({
        trainerId: assignment.trainerId,
        offeredAmount: assignment.agreedAmount,
      })),
      ...existingTraining.trainerInvitations.map(invitation => ({
        trainerId: invitation.trainerId,
        offeredAmount: invitation.offeredAmount,
      })),
    ];
    recordChange(
      "trainerOffers",
      normalizeOffersForComparison(currentOffers),
      normalizeOffersForComparison(data.trainerOffers.filter(offer => offer.trainerId)),
      (first, second) => JSON.stringify(first) === JSON.stringify(second)
    );
  }

  const allowedByLifecycle = {
    REGISTRATION_OPEN: new Set([
      "title", "description", "trainingDate", "registrationDeadline", "startTime",
      "endTime", "timezone", "mode", "price", "priceUSD", "capacity",
      "meetingLink", "certificatePrefix", "imageUrl", "trainerOffers",
    ]),
    REGISTRATION_CLOSED: new Set([
      "title", "description", "trainingDate", "registrationDeadline", "startTime",
      "endTime", "capacity", "meetingLink", "trainerOffers",
    ]),
    ONGOING: new Set([
      "title", "description", "endTime", "capacity", "meetingLink", "trainerOffers",
    ]),
    COMPLETED: new Set(
      user.role === "SUPER_ADMIN"
        ? ["title", "description", "capacity", "meetingLink", "certificatePrefix", "trainerOffers"]
        : ["title", "description", "capacity", "trainerOffers"]
    ),
  };
  const disallowedChanges = Object.keys(changed)
    .filter(field => !allowedByLifecycle[lifecycle].has(field));
  if (disallowedChanges.length) {
    throw new ApiError(
      403,
      `${lifecycle.replaceAll("_", " ").toLowerCase()} training cannot change: ${disallowedChanges.join(", ")}.`
    );
  }
  if (lifecycle === "ONGOING" && changed.endTime && endTimeObj < existingTraining.endTime) {
    throw new ApiError(400, "An ongoing training's end time may only be extended.");
  }
  if (
    lifecycle === "REGISTRATION_CLOSED"
    && changed.registrationDeadline
    && registrationDeadlineObj <= now
  ) {
    throw new ApiError(400, "Reopened registration must use a future deadline.");
  }
  if (
    lifecycle === "COMPLETED"
    && changed.certificatePrefix
    && existingTraining.applications.some(application => application.certificates.length > 0)
  ) {
    throw new ApiError(400, "Certificate prefix cannot change after certificates have been issued.");
  }
  const occupiedSeats = existingTraining.applications
    .filter(application => application.status !== "REJECTED")
    .reduce((total, application) => total + application.seatCount, 0);
  if (capacity < occupiedSeats) {
    throw new ApiError(400, `Capacity cannot be lower than the ${occupiedSeats} occupied seat(s).`);
  }
  const normalizedEditReason = lifecycle === "REGISTRATION_OPEN" || !Object.keys(changed).length
    ? null
    : requireString(data.editReason, "Edit reason", { max: 1000 });

  validateCapacityAndPrice(capacity, price);
  validateCapacityAndPrice(capacity, priceUSD);

  await validateDuplicateTraining(
    title,
    trainingDateObj,
    startTimeObj,
    id
  );

  if (existingTraining.trainerId) {
    await validateTrainer(existingTraining.trainerId, startTimeObj, endTimeObj, id);
  }
  if (trainerIsChanging && requestedTrainerId) {
    await validateTrainer(requestedTrainerId, startTimeObj, endTimeObj, id);
  }
  if (requestedTrainerId && requestedTrainerId !== existingTraining.trainerId) {
    normalizeTrainerFee(trainerFee);
  }

  const updatedTraining = await prisma.$transaction(async (tx) => {
    const updated = await tx.training.update({
      where: {
        id: Number(id),
      },
      data: {
      title,
      description,

      trainerId: trainerSelectionProvided && !requestedTrainerId
        ? null
        : existingTraining.trainerId,

      trainingDate: changed.trainingDate ? trainingDateObj : existingTraining.trainingDate,
      registrationDeadline:
        changed.registrationDeadline ? registrationDeadlineObj : existingTraining.registrationDeadline,

      startTime: changed.startTime ? startTimeObj : existingTraining.startTime,
      endTime: changed.endTime ? endTimeObj : existingTraining.endTime,
      timezone: normalizedTimezone,

      mode,
      price,
      priceUSD,
      capacity,

      meetingLink,
      certificatePrefix,
      imageUrl,

      updatedById: user.id,
      },
    });

    if (lifecycle !== "COMPLETED" && shouldCancelPendingInvitation) {
      await tx.trainingTrainerInvitation.updateMany({
        where: { trainingId: updated.id, status: "PENDING" },
        data: { status: "CANCELLED", respondedAt: new Date() },
      });
    }
    if (lifecycle !== "COMPLETED" && trainerIsChanging && requestedTrainerId) {
      await createPendingTrainerInvitation(
        tx,
        updated,
        requestedTrainerId,
        trainerFee,
        user
      );
    } else if (
      lifecycle !== "COMPLETED"
      &&
      pendingInvitation
      && requestedTrainerId === pendingTrainerId
      && data.trainerFee !== undefined
    ) {
      await tx.trainingTrainerInvitation.update({
        where: { id: pendingInvitation.id },
        data: { offeredAmount: normalizeTrainerFee(data.trainerFee) },
      });
    }

    if (Array.isArray(data.trainerOffers) && lifecycle === "COMPLETED") {
      const assignedIds = new Set(existingTraining.trainerAssignments.map(item => item.trainerId));
      const newOffers = data.trainerOffers
        .filter(offer => offer.trainerId && !assignedIds.has(Number(offer.trainerId)))
        .map(offer => ({
          trainerId: Number(offer.trainerId),
          offeredAmount: normalizeTrainerFee(offer.offeredAmount),
        }));

      for (const offer of newOffers) {
        await validateTrainer(offer.trainerId, startTimeObj, endTimeObj, id);
        const existingPayout = await tx.trainerPayout.findUnique({
          where: {
            trainingId_trainerId: {
              trainingId: updated.id,
              trainerId: offer.trainerId,
            },
          },
        });
        if (existingPayout?.status === "PAID") {
          throw new ApiError(400, "A paid trainer record already exists and cannot be replaced.");
        }
        await tx.trainingTrainerInvitation.updateMany({
          where: { trainingId: updated.id, trainerId: offer.trainerId, status: "PENDING" },
          data: { status: "CANCELLED", respondedAt: new Date() },
        });
        await tx.trainingTrainerAssignment.create({
          data: {
            trainingId: updated.id,
            trainerId: offer.trainerId,
            agreedAmount: offer.offeredAmount,
            acceptedAt: new Date(),
          },
        });
        await tx.trainerPayout.upsert({
          where: {
            trainingId_trainerId: {
              trainingId: updated.id,
              trainerId: offer.trainerId,
            },
          },
          create: {
            trainingId: updated.id,
            trainerId: offer.trainerId,
            amount: offer.offeredAmount,
            status: "DUE",
          },
          update: {
            amount: offer.offeredAmount,
            status: "DUE",
            proofUrl: null,
            paidAt: null,
            paidById: null,
            remarks: "Directly assigned by administrator after training completion.",
          },
        });
        if (!updated.trainerId) {
          await tx.training.update({
            where: { id: updated.id },
            data: { trainerId: offer.trainerId },
          });
          updated.trainerId = offer.trainerId;
        }
      }
    } else if (Array.isArray(data.trainerOffers)) {
      const assignedIds = new Set(existingTraining.trainerAssignments.map(item => item.trainerId));
      const desiredOffers = data.trainerOffers
        .filter(offer => offer.trainerId)
        .map(offer => ({
          trainerId: Number(offer.trainerId),
          offeredAmount: normalizeTrainerFee(offer.offeredAmount),
        }));
      const desiredIds = new Set(desiredOffers.map(offer => offer.trainerId));
      await tx.trainingTrainerInvitation.updateMany({
        where: {
          trainingId: updated.id,
          status: "PENDING",
          trainerId: { notIn: [...desiredIds] },
        },
        data: { status: "CANCELLED", respondedAt: new Date() },
      });
      for (const invitation of existingTraining.trainerInvitations) {
        const desired = desiredOffers.find(offer => offer.trainerId === invitation.trainerId);
        if (desired) {
          await tx.trainingTrainerInvitation.update({
            where: { id: invitation.id },
            data: { offeredAmount: desired.offeredAmount },
          });
        }
      }
      const pendingIds = new Set(existingTraining.trainerInvitations.map(item => item.trainerId));
      const offers = data.trainerOffers.filter(offer =>
        offer.trainerId && !assignedIds.has(Number(offer.trainerId)) && !pendingIds.has(Number(offer.trainerId))
      );
      for (const offer of offers) {
        await validateTrainer(offer.trainerId, startTimeObj, endTimeObj, id);
        await createPendingTrainerInvitation(
          tx,
          updated,
          offer.trainerId,
          offer.offeredAmount,
          user
        );
      }
    }

    if (Object.keys(changed).length) {
      await createAuditLog(tx, {
        action: "TRAINING_UPDATED",
        entityType: "TRAINING",
        entityId: updated.id,
        actor: user,
        oldValues: Object.fromEntries(
          Object.entries(changed).map(([field, values]) => [field, values.oldValue])
        ),
        newValues: Object.fromEntries(
          Object.entries(changed).map(([field, values]) => [field, values.newValue])
        ),
        reason: normalizedEditReason,
        metadata,
      });
    }

    return tx.training.findUnique({
      where: { id: updated.id },
      include: {
        trainer: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        trainerInvitations: {
          where: { status: "PENDING" },
          include: trainerInvitationInclude,
          orderBy: { createdAt: "desc" },
        },
        trainerAssignments: {
          include: {
            trainer: {
              select: { id: true, firstName: true, lastName: true, email: true },
            },
          },
        },
        trainerPayouts: true,
      },
    });
  });

  updatedTraining.pendingTrainerInvitation = updatedTraining.trainerInvitations[0] || null;
  updatedTraining.pendingTrainerInvitations = updatedTraining.trainerInvitations;
  delete updatedTraining.trainerInvitations;
  updatedTraining.status =
    calculateTrainingStatus(updatedTraining);

  if (existingTraining.imageUrl && existingTraining.imageUrl !== updatedTraining.imageUrl) {
    await removeTrainingImage(existingTraining.imageUrl).catch(error => {
      console.error("Old training image cleanup failed:", error.message);
    });
  }

  return updatedTraining;
};

const deleteTraining = async (id, user, metadata, reason) => {
  const trainingId = Number(id);
  if (!Number.isSafeInteger(trainingId) || trainingId <= 0) {
    throw new ApiError(400, "Training ID must be a positive integer.");
  }

  return prisma.$transaction(async (tx) => {
    // Uses the same lock as registration so cancellation and a new
    // application cannot both succeed at the same time.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(${trainingId})::text`;

    const training = await tx.training.findUnique({
      where: {
        id: trainingId,
      },
    });

    if (!training || !training.isActive) {
      throw new ApiError(404, "Training not found.");
    }

    if (training.status === "CANCELLED") {
      throw new ApiError(400, "Training has already been cancelled.");
    }
    if (calculateTrainingStatus(training) === "COMPLETED") {
      throw new ApiError(400, "Completed trainings cannot be cancelled or deleted.");
    }

    const applicationCount = await tx.application.count({
      where: {
        trainingId,
      },
    });

    if (applicationCount > 0) {
      await tx.training.update({
        where: {
          id: trainingId,
        },
        data: {
          status: "CANCELLED",
          updatedById: user.id,
        },
      });

      await createAuditLog(tx, {
        action: "TRAINING_CANCELLED",
        entityType: "TRAINING",
        entityId: trainingId,
        actor: user,
        oldValues: { status: training.status },
        newValues: { status: "CANCELLED", applicationCount },
        reason,
        metadata,
      });

      return {
        action: "cancelled",
        applicationCount,
        message: "Training cancelled successfully.",
      };
    }

    await tx.training.update({
      where: {
        id: trainingId,
      },
      data: {
        isActive: false,
        updatedById: user.id,
      },
    });

    return {
      action: "deleted",
      applicationCount: 0,
      message: "Training deleted successfully.",
    };
  });
};

const uncancelTraining = async (id, user, metadata) => {
  const trainingId = Number(id);
  if (!Number.isSafeInteger(trainingId) || trainingId <= 0) {
    throw new ApiError(400, "Training ID must be a positive integer.");
  }

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(${trainingId})::text`;

    const training = await tx.training.findUnique({ where: { id: trainingId } });
    if (!training || !training.isActive) {
      throw new ApiError(404, "Training not found.");
    }
    if (training.status !== "CANCELLED") {
      throw new ApiError(400, "Only a cancelled training can be restored.");
    }
    if (training.endTime <= new Date()) {
      throw new ApiError(400, "A training cannot be uncancelled after its end time.");
    }

    const restored = await tx.training.update({
      where: { id: trainingId },
      data: {
        status: "ACTIVE",
        updatedById: user.id,
      },
    });

    await createAuditLog(tx, {
      action: "TRAINING_UNCANCELLED",
      entityType: "TRAINING",
      entityId: trainingId,
      actor: user,
      oldValues: { status: "CANCELLED" },
      newValues: { status: "ACTIVE" },
      metadata,
    });

    restored.status = calculateTrainingStatus(restored);
    return restored;
  });
};

const removeAcceptedTrainer = async (
  trainingIdValue,
  trainerIdValue,
  actor,
  metadata,
  reason
) => {
  const trainingId = Number(trainingIdValue);
  const trainerId = Number(trainerIdValue);
  if (!Number.isSafeInteger(trainingId) || trainingId <= 0) {
    throw new ApiError(400, "Training ID must be a positive integer.");
  }
  if (!Number.isSafeInteger(trainerId) || trainerId <= 0) {
    throw new ApiError(400, "Trainer ID must be a positive integer.");
  }
  const normalizedReason = requireString(reason, "Removal reason", { max: 1000 });

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(${trainingId})::text`;
    const training = await tx.training.findUnique({
      where: { id: trainingId },
      include: {
        trainerAssignments: {
          where: { trainerId },
          include: {
            trainer: {
              select: { id: true, firstName: true, lastName: true, email: true },
            },
          },
        },
        trainerPayouts: {
          where: { trainerId },
        },
      },
    });
    if (!training || !training.isActive) {
      throw new ApiError(404, "Training not found.");
    }
    const lifecycle = calculateTrainingStatus(training);
    if (!["UPCOMING", "ONGOING"].includes(lifecycle)) {
      throw new ApiError(400, "Accepted trainers can be removed only from upcoming or ongoing trainings.");
    }
    const assignment = training.trainerAssignments[0];
    if (!assignment) {
      throw new ApiError(404, "Accepted trainer assignment not found.");
    }
    const payout = training.trainerPayouts[0];
    if (payout?.status === "PAID") {
      throw new ApiError(400, "This trainer has already been paid. Resolve the payment record before removing the assignment.");
    }

    if (payout) {
      await tx.trainerPayout.delete({ where: { id: payout.id } });
    }
    await tx.trainingTrainerAssignment.delete({ where: { id: assignment.id } });
    if (training.trainerId === trainerId) {
      await tx.training.update({
        where: { id: trainingId },
        data: { trainerId: null, updatedById: Number(actor.id) },
      });
    }
    await createAuditLog(tx, {
      action: "TRAINER_REMOVED",
      entityType: "TRAINING_TRAINER_ASSIGNMENT",
      entityId: assignment.id,
      actor,
      targetUserId: trainerId,
      oldValues: {
        trainingId,
        trainerId,
        agreedAmount: Number(assignment.agreedAmount),
        acceptedAt: assignment.acceptedAt,
        payoutStatus: payout?.status || null,
      },
      newValues: {
        assignmentRemoved: true,
        unpaidPayoutRemoved: Boolean(payout),
      },
      reason: normalizedReason,
      metadata,
    });
    return {
      trainingId,
      trainerId,
      removedTrainer: assignment.trainer,
      unpaidPayoutRemoved: Boolean(payout),
    };
  });
};

module.exports = {
  createTraining,
  getAllTrainings,
  getTrainingById,
  getTrainerTrainings,
  getTrainerInvitations,
  respondToTrainerInvitation,
  updateTrainingContent,
  updateTraining,
  deleteTraining,
  uncancelTraining,
  removeAcceptedTrainer,
};
