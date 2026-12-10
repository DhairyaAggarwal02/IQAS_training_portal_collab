const prisma = require("../db/prisma");

const calculateTrainingStatus = require("../utils/trainingStatus");
const { summarizePayments } = require("../utils/paymentSummary");

const getAdminDashboard = async (role) => {
  const [
    userCounts,
    trainings,
    applicationCounts,
    paymentCounts,
    revenueRows,
    certificates,
    pendingTrainerVerifications,
    pendingAssessorApplications,
    unresolvedErrors,
  ] = await Promise.all([
    prisma.user.findMany({ select: { role: true, roleGrants: { select: { role: true } } } }),

    prisma.training.findMany({
      select: {
        id: true,
        status: true,
        trainingDate: true,
        startTime: true,
        endTime: true,
        isActive: true,
      },
    }),

    prisma.application.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.payment.groupBy({ by: ["status"], _count: { _all: true } }),
    role === "SUPER_ADMIN"
      ? prisma.$queryRaw`SELECT COALESCE(SUM(COALESCE("receivedAmount", "amount")), 0)::text AS "total" FROM "Payment" WHERE "status" = 'SUCCESS'`
      : Promise.resolve([]),

    prisma.certificate.count(),
    prisma.user.count({ where: { trainerVerificationStatus: "PENDING_REVIEW" } }),
    prisma.assessorApplication.count({ where: { status: "PENDING_REVIEW" } }),
    prisma.operationalEvent.count({ where: { resolvedAt: null, level: { in: ["ERROR", "CRITICAL"] } } }),
  ]);

  // Users
  const countFor = (groups, value) => groups.find(group => group.role === value || group.status === value)?._count._all || 0;
  const totalUsers = userCounts.length;
  const roleCount = role => userCounts.filter(user => [user.role, ...user.roleGrants.map(grant => grant.role)].includes(role)).length;
  const admins = roleCount("ADMIN");
  const superAdmins = roleCount("SUPER_ADMIN");
  const trainers = roleCount("TRAINER");
  const normalUsers = roleCount("USER");

  // Trainings
  const totalTrainings = trainings.length;

  const activeTrainings = trainings.filter(
    training => training.status === "ACTIVE"
  ).length;

  const cancelledTrainings = trainings.filter(
    training => training.status === "CANCELLED"
  ).length;

  let upcomingTrainings = 0;
  let ongoingTrainings = 0;
  let completedTrainings = 0;

  trainings.forEach(training => {
    const status = calculateTrainingStatus(training);

    if (status === "UPCOMING") {
      upcomingTrainings++;
    } else if (status === "ONGOING") {
      ongoingTrainings++;
    } else if (status === "COMPLETED") {
      completedTrainings++;
    }
  });

  // Applications
  const totalApplications = applicationCounts.reduce((total, group) => total + group._count._all, 0);
  const pendingApplications = countFor(applicationCounts, "PENDING");
  const approvedApplications = countFor(applicationCounts, "APPROVED");
  const rejectedApplications = countFor(applicationCounts, "REJECTED");

  // Payments
  const pendingPayments = countFor(paymentCounts, "PENDING");
  const successfulPayments = countFor(paymentCounts, "SUCCESS");
  const failedPayments = countFor(paymentCounts, "FAILED");
  const totalPayments = paymentCounts.reduce((total, group) => total + group._count._all, 0);
  const totalRevenue = role === "SUPER_ADMIN" ? Number(revenueRows[0]?.total || 0) : undefined;

  return {
    users: {
      total: totalUsers,
      admins,
      superAdmins,
      trainers,
      users: normalUsers,
    },

    trainings: {
      total: totalTrainings,
      active: activeTrainings,
      cancelled: cancelledTrainings,
      upcoming: upcomingTrainings,
      ongoing: ongoingTrainings,
      completed: completedTrainings,
    },

    applications: {
      total: totalApplications,
      pending: pendingApplications,
      approved: approvedApplications,
      rejected: rejectedApplications,
    },

    payments: {
      total: totalPayments,
      pending: pendingPayments,
      success: successfulPayments,
      failed: failedPayments,
      ...(role === "SUPER_ADMIN" && { revenue: totalRevenue }),
    },

    certificates: {
      issued: certificates,
    },
    actionQueue: {
      pendingApplications,
      pendingPayments,
      pendingTrainerVerifications,
      pendingAssessorApplications,
      unresolvedErrors,
    },
  };
};

const getUserDashboard = async (userId) => {
  const [
    applications,
    payments,
    certificates,
    meetingApplications,
  ] = await Promise.all([
    prisma.application.findMany({
      where: {
        userId: Number(userId),
      },

      select: {
        status: true,
        training: {
          select: {
            status: true,
            startTime: true,
            endTime: true,
            timezone: true,
          },
        },
      },
    }),

    prisma.payment.findMany({
      where: {
        application: {
          userId: Number(userId),
        },
      },

      select: {
        status: true,
        amount: true,
      },
    }),

    prisma.certificate.count({
      where: {
        application: {
          userId: Number(userId),
        },
      },
    }),

    prisma.application.findMany({
      where: {
        userId: Number(userId),
        status: "APPROVED",
        training: {
          is: {
            isActive: true,
            status: "ACTIVE",
            endTime: { gte: new Date() },
            meetingLink: { not: null },
          },
        },
      },
      select: {
        id: true,
        feeAmount: true,
        paymentWaived: true,
        payments: {
          select: { amount: true, status: true },
        },
        training: {
          select: {
            id: true,
            title: true,
            trainingDate: true,
            startTime: true,
            endTime: true,
            timezone: true,
            mode: true,
            meetingLink: true,
          },
        },
      },
      orderBy: {
        training: { startTime: "asc" },
      },
    }),
  ]);

  // Applications
  const totalApplications = applications.length;

  const pendingApplications = applications.filter(
    application => application.status === "PENDING"
  ).length;

  const approvedApplications = applications.filter(
    application => application.status === "APPROVED"
  ).length;

  const rejectedApplications = applications.filter(
    application => application.status === "REJECTED"
  ).length;

  // Trainings
  let upcomingTrainings = 0;
  let ongoingTrainings = 0;
  let completedTrainings = 0;

  applications.forEach(application => {
    const status = calculateTrainingStatus(application.training);

    if (status === "UPCOMING") {
      upcomingTrainings++;
    } else if (status === "ONGOING") {
      ongoingTrainings++;
    } else if (status === "COMPLETED") {
      completedTrainings++;
    }
  });

  // Payments
  const pendingPayments = payments.filter(
    payment => payment.status === "PENDING"
  ).length;

  const successfulPayments = payments.filter(
    payment => payment.status === "SUCCESS"
  ).length;

  const failedPayments = payments.filter(
    payment => payment.status === "FAILED"
  ).length;

  return {
    applications: {
      total: totalApplications,
      pending: pendingApplications,
      approved: approvedApplications,
      rejected: rejectedApplications,
    },

    trainings: {
      upcoming: upcomingTrainings,
      ongoing: ongoingTrainings,
      completed: completedTrainings,
    },

    payments: {
      total: payments.length,
      pending: pendingPayments,
      success: successfulPayments,
      failed: failedPayments,
    },

    certificates: {
      issued: certificates,
    },
    meetings: meetingApplications
      .filter((application) => summarizePayments(application).fullyPaid)
      .map(({ id, training }) => ({
        applicationId: id,
        ...training,
        lifecycleStatus: calculateTrainingStatus(training),
      })),
  };
};

module.exports = {
  getAdminDashboard,
  getUserDashboard,
};
