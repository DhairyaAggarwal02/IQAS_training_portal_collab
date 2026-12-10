const prisma = require("../db/prisma");
const ApiError = require("../utils/apiError");
const crypto = require("crypto");
const {
  requirePositiveInteger,
  requireString,
  requireEnum,
} = require("../utils/inputValidation");
const { optionalGstNumber } = require("../utils/inputValidation");
const { safeTrainingSelect } = require("../utils/trainingSelect");
const { createAuditLog } = require("../utils/audit");
const { withPaymentSummary } = require("../utils/paymentSummary");
const { calculateFee } = require("../utils/feeCalculation");
const calculateTrainingStatus = require("../utils/trainingStatus");

const generateApplicationNumber = () => {
  return `APP-${crypto.randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase()}`;
};

const prepareApplication = async (
  tx,
  userId,
  trainingId,
  { allowExistingUnpaid = false, memberIds = [] } = {}
) => {
  if (!trainingId) {
    throw new ApiError(400, "Training ID is required.");
  }

  const normalizedTrainingId = requirePositiveInteger(trainingId, "Training ID");
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(${normalizedTrainingId})::text`;
  const training = await tx.training.findUnique({
    where: { id: normalizedTrainingId },
  });

  if (!training || !training.isActive) {
    throw new ApiError(404, "Training not found.");
  }

  if (training.status === "CANCELLED") {
    throw new ApiError(400, "Training has been cancelled.");
  }

  if (new Date() >= training.endTime) {
    throw new ApiError(400, "This training has ended and public registration is closed.");
  }

  if (new Date() > training.registrationDeadline) {
    throw new ApiError(400, "Registration deadline has passed.");
  }

  const user = await tx.user.findUnique({
    where: { id: Number(userId) },
    select: {
      accountType: true,
      firstName: true,
      lastName: true,
      certificateDisplayName: true,
    },
  });
  if (!user) throw new ApiError(404, "User not found.");

  const existingApplication = await tx.application.findUnique({
    where: {
      userId_trainingId: {
        userId,
        trainingId: normalizedTrainingId,
      },
    },
    include: { payments: true, attendees: true },
  });

  if (existingApplication) {
    if (user.accountType === "ORGANISATION" && Array.isArray(memberIds) && memberIds.length) {
      const normalizedIds = [...new Set(memberIds.map(Number))];
      if (normalizedIds.some(id => !Number.isSafeInteger(id) || id <= 0)) {
        throw new ApiError(400, "Organisation member IDs must be valid.");
      }
      const alreadyRegisteredIds = new Set(
        existingApplication.attendees
          .map(attendee => attendee.organizationMemberId)
          .filter(Boolean)
      );
      if (normalizedIds.some(id => alreadyRegisteredIds.has(id))) {
        throw new ApiError(
          400,
          "One or more selected members are already registered for this training."
        );
      }
      const members = await tx.organizationMember.findMany({
        where: {
          id: { in: normalizedIds },
          organizationUserId: Number(userId),
          isActive: true,
        },
      });
      if (members.length !== normalizedIds.length) {
        throw new ApiError(400, "One or more selected organisation members are unavailable.");
      }
      const occupied = await tx.application.aggregate({
        where: {
          trainingId: normalizedTrainingId,
          status: { not: "REJECTED" },
        },
        _sum: { seatCount: true },
      });
      const occupiedSeats = occupied._sum.seatCount || 0;
      if (occupiedSeats + members.length > training.capacity) {
        throw new ApiError(
          400,
          `Only ${Math.max(0, training.capacity - occupiedSeats)} seat(s) remain for this training.`
        );
      }
      return {
        training,
        trainingId: normalizedTrainingId,
        existingApplication,
        extendingExisting: true,
        attendees: members.map(member => ({
          organizationMemberId: member.id,
          fullName: member.fullName,
          certificateDisplayName: member.certificateDisplayName,
        })),
        seatCount: members.length,
      };
    }
    if (
      allowExistingUnpaid &&
      existingApplication.status === "PENDING" &&
      !existingApplication.payments.some((payment) => payment.status === "PENDING")
    ) {
      return {
        training,
        trainingId: normalizedTrainingId,
        existingApplication,
        attendees: existingApplication.attendees,
        seatCount: existingApplication.seatCount,
      };
    }
    throw new ApiError(400, "You have already applied for this training.");
  }

  let attendees;
  if (user.accountType === "ORGANISATION") {
    const normalizedIds = [...new Set((Array.isArray(memberIds) ? memberIds : []).map(Number))];
    if (!normalizedIds.length) {
      throw new ApiError(400, "Select at least one organisation member.");
    }
    if (normalizedIds.some(id => !Number.isSafeInteger(id) || id <= 0)) {
      throw new ApiError(400, "Organisation member IDs must be valid.");
    }
    const members = await tx.organizationMember.findMany({
      where: {
        id: { in: normalizedIds },
        organizationUserId: Number(userId),
        isActive: true,
      },
    });
    if (members.length !== normalizedIds.length) {
      throw new ApiError(400, "One or more selected organisation members are unavailable.");
    }
    attendees = members.map(member => ({
      organizationMemberId: member.id,
      fullName: member.fullName,
      certificateDisplayName: member.certificateDisplayName,
    }));
  } else {
    attendees = [{
      fullName: `${user.firstName} ${user.lastName}`.trim(),
      certificateDisplayName: user.certificateDisplayName,
    }];
  }
  const seatCount = attendees.length;

  const occupied = await tx.application.aggregate({
    where: {
      trainingId: normalizedTrainingId,
      status: { not: "REJECTED" },
    },
    _sum: { seatCount: true },
  });
  const occupiedSeats = occupied._sum.seatCount || 0;
  if (occupiedSeats + seatCount > training.capacity) {
    throw new ApiError(
      400,
      `Only ${Math.max(0, training.capacity - occupiedSeats)} seat(s) remain for this training.`
    );
  }

  return {
    training,
    trainingId: normalizedTrainingId,
    existingApplication: null,
    attendees,
    seatCount,
  };
};

const createApplicationRecord = (
  tx,
  userId,
  trainingId,
  status = "PENDING",
  feeAmount = 0,
  currency = "INR",
  gstNumber = null,
  attendees = []
) => {
  const seatCount = Math.max(1, attendees.length);
  const fee = calculateFee(Number(feeAmount) * seatCount, currency);
  const normalizedGstNumber = currency === "INR" ? optionalGstNumber(gstNumber) : null;
  return tx.application.create({
    data: {
      userId,
      trainingId,
      applicationNumber: generateApplicationNumber(),
      status,
      baseFeeAmount: fee.baseFee,
      gstRate: fee.gstRate,
      gstAmount: fee.gstAmount,
      feeAmount: fee.totalFee,
      currency,
      gstNumber: normalizedGstNumber,
      seatCount,
      attendees: {
        create: attendees,
      },
      approvedAt: status === "APPROVED" ? new Date() : null,
    },
  });
};

const applyForTraining = async (userId, trainingId, memberIds = []) => {
  return prisma.$transaction(async (tx) => {
    const prepared = await prepareApplication(tx, userId, trainingId, { memberIds });

    if (Number(prepared.training.price) > 0 || Number(prepared.training.priceUSD) > 0) {
      throw new ApiError(
        400,
        "Payment details are required before applying for this training."
      );
    }

    const createdApplication = prepared.extendingExisting
      ? await tx.application.update({
          where: { id: prepared.existingApplication.id },
          data: {
            seatCount: { increment: prepared.seatCount },
            attendees: { create: prepared.attendees },
          },
        })
      : await createApplicationRecord(
          tx,
          userId,
          prepared.trainingId,
          "APPROVED",
          prepared.training.price,
          "INR",
          null,
          prepared.attendees
        );

    return await tx.application.findUnique({
      where: { id: createdApplication.id },
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        training: {
          select: {
            id: true,
            title: true,
            description: true,
            trainingDate: true,
            registrationDeadline: true,
            startTime: true,
            endTime: true,
            timezone: true,
            mode: true,
            price: true,
            capacity: true,
            status: true,
            trainer: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            },
          },
        },
      },
    });
  });
};

const registerUserWithPaymentWaiver = async (actor, userId, trainingId, metadata, reason) => {
  const normalizedUserId = requirePositiveInteger(userId, "User ID");
  const normalizedTrainingId = requirePositiveInteger(trainingId, "Training ID");

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(${normalizedTrainingId})::text`;

    const [user, training] = await Promise.all([
      tx.user.findUnique({
        where: { id: normalizedUserId },
        select: {
          id: true,
          role: true,
          roleGrants: { select: { role: true } },
          accountType: true,
          firstName: true,
          lastName: true,
          certificateDisplayName: true,
        },
      }),
      tx.training.findUnique({
        where: { id: normalizedTrainingId },
      }),
    ]);

    if (!user || ![user.role, ...user.roleGrants.map(grant => grant.role)].includes("USER")) {
      throw new ApiError(400, "A valid user account must be selected.");
    }
    if (user.accountType === "ORGANISATION") {
      throw new ApiError(
        400,
        "Organisation registrations must select attendees through the organisation account."
      );
    }

    if (!training || !training.isActive) {
      throw new ApiError(404, "Training not found.");
    }

    if (training.status === "CANCELLED") {
      throw new ApiError(400, "Users cannot be registered for a cancelled training.");
    }

    if (new Date() >= training.endTime) {
      throw new ApiError(400, "Users cannot be registered after the training has ended.");
    }

    const existingApplication = await tx.application.findUnique({
      where: {
        userId_trainingId: {
          userId: normalizedUserId,
          trainingId: normalizedTrainingId,
        },
      },
    });

    if (existingApplication) {
      throw new ApiError(400, "This user is already registered for the training.");
    }

    const occupied = await tx.application.aggregate({
      where: {
        trainingId: normalizedTrainingId,
        status: { not: "REJECTED" },
      },
      _sum: { seatCount: true },
    });
    const occupiedSeats = occupied._sum.seatCount || 0;

    if (occupiedSeats >= training.capacity) {
      throw new ApiError(400, "Training capacity has been reached.");
    }

    const fee = calculateFee(training.price);
    const application = await tx.application.create({
      data: {
        userId: normalizedUserId,
        trainingId: normalizedTrainingId,
        applicationNumber: generateApplicationNumber(),
        status: "APPROVED",
        approvedAt: new Date(),
        approvedById: Number(actor.id),
        paymentWaived: true,
        paymentWaivedAt: new Date(),
        paymentWaivedById: Number(actor.id),
        enrollmentSource: "COMPLIMENTARY",
        enrollmentReason: reason ? String(reason).trim().slice(0, 1000) : null,
        adminEnrolledAt: new Date(),
        adminEnrolledById: Number(actor.id),
        baseFeeAmount: fee.baseFee,
        gstRate: fee.gstRate,
        gstAmount: fee.gstAmount,
        feeAmount: fee.totalFee,
        remarks: "Complimentary registration approved by administrator.",
        seatCount: 1,
        attendees: {
          create: {
            fullName: `${user.firstName} ${user.lastName}`.trim(),
            certificateDisplayName: user.certificateDisplayName,
          },
        },
      },
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        training: { select: safeTrainingSelect },
      },
    });

    await createAuditLog(tx, {
      action: "PAYMENT_WAIVED",
      entityType: "APPLICATION",
      entityId: application.id,
      actor,
      targetUserId: normalizedUserId,
      oldValues: { paymentWaived: false, amountDue: Number(training.price) },
      newValues: { paymentWaived: true, amountDue: 0 },
      reason,
      metadata,
    });

    await createAuditLog(tx, {
      action: "COMPLIMENTARY_REGISTRATION",
      entityType: "APPLICATION",
      entityId: application.id,
      actor,
      targetUserId: normalizedUserId,
      newValues: {
        trainingId: normalizedTrainingId,
        applicationNumber: application.applicationNumber,
        status: "APPROVED",
      },
      reason,
      metadata,
    });

    return application;
  });
};

const adminEnrollUser = async (
  actor,
  userId,
  trainingId,
  currency,
  attendanceConfirmed,
  memberIds,
  metadata,
  reason
) => {
  const normalizedUserId = requirePositiveInteger(userId, "User ID");
  const normalizedTrainingId = requirePositiveInteger(trainingId, "Training ID");
  const normalizedCurrency = requireEnum(
    String(currency || "INR").toUpperCase(),
    "Currency",
    ["INR", "USD"]
  );
  const normalizedReason = requireString(reason, "Enrollment reason", { max: 1000 });

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(${normalizedTrainingId})::text`;
    const [user, training] = await Promise.all([
      tx.user.findUnique({
        where: { id: normalizedUserId },
        select: {
          id: true,
          role: true,
          roleGrants: { select: { role: true } },
          accountType: true,
          firstName: true,
          lastName: true,
          certificateDisplayName: true,
          organizationName: true,
        },
      }),
      tx.training.findUnique({ where: { id: normalizedTrainingId } }),
    ]);

    if (!user || ![user.role, ...user.roleGrants.map(grant => grant.role)].includes("USER")) {
      throw new ApiError(400, "Select a valid user account.");
    }
    if (!training || !training.isActive) throw new ApiError(404, "Training not found.");
    if (training.status === "CANCELLED") {
      throw new ApiError(400, "Users cannot be enrolled in a cancelled training.");
    }

    const trainingStatus = calculateTrainingStatus(training);
    const registrationClosed = new Date() > training.registrationDeadline;
    if (!registrationClosed) {
      throw new ApiError(
        400,
        "Registration is still open. The user should register through the normal portal."
      );
    }
    const isRetroactive = trainingStatus === "COMPLETED";
    if (isRetroactive && actor.role !== "SUPER_ADMIN") {
      throw new ApiError(
        403,
        "Only a Super Admin can create a retroactive enrollment for completed training."
      );
    }
    if (isRetroactive && attendanceConfirmed !== true) {
      throw new ApiError(
        400,
        "Attendance confirmation is required for retroactive enrollment."
      );
    }

    const existingApplication = await tx.application.findUnique({
      where: {
        userId_trainingId: {
          userId: normalizedUserId,
          trainingId: normalizedTrainingId,
        },
      },
    });
    if (existingApplication) {
      throw new ApiError(400, "This account already has an application for the training.");
    }

    let attendees;
    if (user.accountType === "ORGANISATION") {
      if (!Array.isArray(memberIds) || memberIds.length === 0) {
        throw new ApiError(400, "Select at least one organisation member who attended the training.");
      }
      const normalizedMemberIds = [...new Set(
        memberIds.map(memberId => requirePositiveInteger(memberId, "Organisation member ID"))
      )];
      if (normalizedMemberIds.length !== memberIds.length) {
        throw new ApiError(400, "Each organisation member may be selected only once.");
      }
      const members = await tx.organizationMember.findMany({
        where: {
          id: { in: normalizedMemberIds },
          organizationUserId: normalizedUserId,
          isActive: true,
        },
        select: {
          id: true,
          fullName: true,
          certificateDisplayName: true,
        },
      });
      if (members.length !== normalizedMemberIds.length) {
        throw new ApiError(400, "One or more selected organisation members are unavailable.");
      }
      const memberById = new Map(members.map(member => [member.id, member]));
      attendees = normalizedMemberIds.map(memberId => {
        const member = memberById.get(memberId);
        return {
          organizationMemberId: member.id,
          fullName: member.fullName,
          certificateDisplayName: member.certificateDisplayName,
        };
      });
    } else {
      attendees = [{
        fullName: `${user.firstName} ${user.lastName}`.trim(),
        certificateDisplayName: user.certificateDisplayName,
      }];
    }
    const seatCount = attendees.length;

    const occupied = await tx.application.aggregate({
      where: {
        trainingId: normalizedTrainingId,
        status: { not: "REJECTED" },
      },
      _sum: { seatCount: true },
    });
    if ((occupied._sum.seatCount || 0) + seatCount > training.capacity) {
      throw new ApiError(400, `Only ${Math.max(0, training.capacity - (occupied._sum.seatCount || 0))} seat(s) remain.`);
    }

    const selectedPrice = normalizedCurrency === "USD"
      ? Number(training.priceUSD)
      : Number(training.price);
    if (selectedPrice < 0 || (normalizedCurrency === "USD" && selectedPrice === 0 && Number(training.price) > 0)) {
      throw new ApiError(400, "A valid USD price is not configured for this training.");
    }
    const fee = calculateFee(selectedPrice * seatCount, normalizedCurrency);
    const now = new Date();
    const source = isRetroactive ? "SUPER_ADMIN_RETROACTIVE" : "ADMIN_LATE";
    const status = fee.totalFee === 0 ? "APPROVED" : "PENDING";
    const application = await tx.application.create({
      data: {
        userId: normalizedUserId,
        trainingId: normalizedTrainingId,
        applicationNumber: generateApplicationNumber(),
        status,
        approvedAt: status === "APPROVED" ? now : null,
        approvedById: status === "APPROVED" ? Number(actor.id) : null,
        baseFeeAmount: fee.baseFee,
        gstRate: fee.gstRate,
        gstAmount: fee.gstAmount,
        feeAmount: fee.totalFee,
        currency: normalizedCurrency,
        seatCount,
        enrollmentSource: source,
        enrollmentReason: normalizedReason,
        adminEnrolledAt: now,
        adminEnrolledById: Number(actor.id),
        attendanceConfirmed: isRetroactive,
        attendanceConfirmedAt: isRetroactive ? now : null,
        attendanceConfirmedById: isRetroactive ? Number(actor.id) : null,
        remarks: isRetroactive
          ? "Retroactive enrollment created by Super Admin."
          : "Late enrollment created by administrator.",
        attendees: {
          create: attendees,
        },
      },
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            accountType: true,
            organizationName: true,
          },
        },
        training: { select: safeTrainingSelect },
        payments: true,
        attendees: true,
      },
    });

    await createAuditLog(tx, {
      action: isRetroactive ? "RETROACTIVE_ENROLLMENT" : "ADMIN_LATE_ENROLLMENT",
      entityType: "APPLICATION",
      entityId: application.id,
      actor,
      targetUserId: normalizedUserId,
      newValues: {
        trainingId: normalizedTrainingId,
        applicationNumber: application.applicationNumber,
        enrollmentSource: source,
        currency: normalizedCurrency,
        feeAmount: Number(fee.totalFee),
        seatCount,
        organizationMemberIds: attendees
          .map(attendee => attendee.organizationMemberId)
          .filter(Boolean),
        attendanceConfirmed: isRetroactive,
      },
      reason: normalizedReason,
      metadata,
    });
    return withPaymentSummary(application);
  });
};

const confirmAttendance = async (actor, applicationId, metadata, reason) => {
  const id = requirePositiveInteger(applicationId, "Application ID");
  const normalizedReason = requireString(reason, "Attendance confirmation reason", { max: 1000 });
  return prisma.$transaction(async (tx) => {
    const application = await tx.application.findUnique({
      where: { id },
      include: { training: true },
    });
    if (!application) throw new ApiError(404, "Application not found.");
    if (!["ADMIN_LATE", "SUPER_ADMIN_RETROACTIVE"].includes(application.enrollmentSource)) {
      throw new ApiError(400, "Attendance confirmation applies only to administrative enrollments.");
    }
    if (application.attendanceConfirmed) {
      throw new ApiError(400, "Attendance has already been confirmed.");
    }
    if (calculateTrainingStatus(application.training) !== "COMPLETED") {
      throw new ApiError(400, "Attendance can be confirmed only after the training has ended.");
    }
    const now = new Date();
    const updated = await tx.application.update({
      where: { id },
      data: {
        attendanceConfirmed: true,
        attendanceConfirmedAt: now,
        attendanceConfirmedById: Number(actor.id),
      },
    });
    await createAuditLog(tx, {
      action: "ATTENDANCE_CONFIRMED",
      entityType: "APPLICATION",
      entityId: id,
      actor,
      targetUserId: application.userId,
      oldValues: { attendanceConfirmed: false },
      newValues: { attendanceConfirmed: true, attendanceConfirmedAt: now },
      reason: normalizedReason,
      metadata,
    });
    return updated;
  });
};

const getMyApplications = async (userId) => {
  const applications = await prisma.application.findMany({
    where: {
      userId,
    },
    include: {
      training: { select: { ...safeTrainingSelect, meetingLink: true } },
      payments: true,
      certificates: { where: { status: "VALID" } },
      feedback: true,
      feedbackSubmissions: true,
      attendees: true,
    },
    orderBy: {
      appliedAt: "desc",
    },
  });
  return applications.map(application => {
    const summarized = withPaymentSummary(application);
    const registrationComplete = application.status === "APPROVED"
      && (application.paymentWaived || summarized.paymentSummary.fullyPaid || Number(summarized.paymentSummary.fee) === 0);
    const feedbackCompleted = !application.feedbackRequired
      || Boolean(application.feedback)
      || application.feedbackSubmissions.length > 0;
    return {
      ...summarized,
      feedbackStatus: application.feedbackRequired
        ? (feedbackCompleted ? "COMPLETED" : "REQUIRED")
        : "NOT_REQUIRED",
      training: application.training
        ? {
            ...application.training,
            lifecycleStatus: calculateTrainingStatus(application.training),
            meetingLink: registrationComplete ? application.training.meetingLink : null,
          }
        : null,
      certificate: application.certificates?.[0] || null,
    };
  });
};

const getApplicationById = async (applicationId) => {
  const application = await prisma.application.findUnique({
    where: {
      id: Number(applicationId),
    },
    include: {
      user: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          phone: true,
          accountType: true,
          organizationName: true,
        },
      },
      training: {
        include: {
          trainer: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
            },
          },
        },
      },
      payments: true,
      certificates: { where: { status: "VALID" } },
      feedback: true,
      feedbackSubmissions: true,
      attendees: true,
      approvedBy: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
        },
      },
      paymentWaivedBy: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
        },
      },
      adminEnrolledBy: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          accountType: true,
          organizationName: true,
        },
      },
      attendanceConfirmedBy: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
        },
      },
      feedbackWaivedBy: {
        select: { id: true, firstName: true, lastName: true, email: true },
      },
    },
  });

  if (!application) {
    throw new ApiError(404, "Application not found.");
  }

  return {
    ...withPaymentSummary(application),
    certificate: application.certificates?.[0] || null,
  };
};

const getAllApplications = async (trainingId) => {
  const applications = await prisma.application.findMany({
    where: { trainingId: require('../utils/queryId')(trainingId) },
    include: {
      user: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: true,
          accountType: true,
          organizationName: true,
        },
      },
      training: {
        select: {
          id: true,
          title: true,
          trainingDate: true,
          endTime: true,
          mode: true,
          price: true,
          timezone: true,
          status: true,
          materialOriginalName: true,
          materialMimeType: true,
          materialUploadedAt: true,
        },
      },
      payments: true,
      attendees: true,
      certificates: { where: { status: "VALID" } },
      feedback: true,
      feedbackSubmissions: true,
    },
    orderBy: {
      appliedAt: "desc",
    },
  });
  return applications.map(application => ({
    ...withPaymentSummary(application),
    certificate: application.certificates?.[0] || null,
  }));
};

const setFeedbackRequirement = async (actor, applicationId, required, metadata, reason) => {
  const id = requirePositiveInteger(applicationId, "Application ID");
  const feedbackRequired = required !== false;
  const normalizedReason = feedbackRequired
    ? null
    : requireString(reason, "Feedback waiver reason", { min: 3, max: 1000 });
  return prisma.$transaction(async tx => {
    const existing = await tx.application.findUnique({
      where: { id },
      include: { user: true, training: true, feedbackSubmissions: true, feedback: true },
    });
    if (!existing) throw new ApiError(404, "Application not found.");
    if (!feedbackRequired && (existing.feedback || existing.feedbackSubmissions.length)) {
      throw new ApiError(409, "Feedback has already been submitted for this registration.");
    }
    const updated = await tx.application.update({
      where: { id },
      data: feedbackRequired ? {
        feedbackRequired: true,
        feedbackWaivedAt: null,
        feedbackWaivedById: null,
        feedbackWaiverReason: null,
      } : {
        feedbackRequired: false,
        feedbackWaivedAt: new Date(),
        feedbackWaivedById: Number(actor.id),
        feedbackWaiverReason: normalizedReason,
      },
    });
    await createAuditLog(tx, {
      action: feedbackRequired ? "FEEDBACK_REQUIREMENT_RESTORED" : "FEEDBACK_REQUIREMENT_WAIVED",
      entityType: "APPLICATION",
      entityId: id,
      actor,
      targetUserId: existing.userId,
      oldValues: { feedbackRequired: existing.feedbackRequired },
      newValues: { feedbackRequired },
      reason: normalizedReason || reason,
      metadata,
    });
    return updated;
  });
};

module.exports = {
  applyForTraining,
  registerUserWithPaymentWaiver,
  adminEnrollUser,
  confirmAttendance,
  setFeedbackRequirement,
  prepareApplication,
  createApplicationRecord,
  getMyApplications,
  getApplicationById,
  getAllApplications,
};
