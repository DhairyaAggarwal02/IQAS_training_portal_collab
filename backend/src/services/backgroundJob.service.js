const os = require("node:os");
const prisma = require("../db/prisma");

const WORKER_HEARTBEAT = "background-worker";
const STALE_LOCK_MS = 10 * 60 * 1000;
const RETRY_DELAYS_MS = [30_000, 2 * 60_000, 10 * 60_000, 30 * 60_000];

const workerIdentity = () => `${os.hostname()}:${process.pid}`;

const enqueue = async ({ type, payload, uniqueKey = null, maxAttempts = 5, availableAt = new Date() }) => {
  const boundedMaxAttempts = Math.min(5, Math.max(1, Number(maxAttempts) || 5));
  const data = { type, payload, uniqueKey, maxAttempts: boundedMaxAttempts, availableAt };
  if (!uniqueKey) return prisma.backgroundJob.create({ data });

  try {
    return await prisma.backgroundJob.create({ data });
  } catch (error) {
    if (error.code !== "P2002") throw error;
    return prisma.backgroundJob.findUnique({ where: { uniqueKey } });
  }
};

const recoverStaleJobs = () => prisma.backgroundJob.updateMany({
  where: {
    status: "PROCESSING",
    lockedAt: { lt: new Date(Date.now() - STALE_LOCK_MS) },
  },
  data: {
    status: "PENDING",
    lockedAt: null,
    lockedBy: null,
    lastError: "Recovered after a worker stopped before completing the job.",
  },
});

const claimNext = async (workerId = workerIdentity()) => {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = await prisma.backgroundJob.findFirst({
      where: {
        status: "PENDING",
        availableAt: { lte: new Date() },
      },
      orderBy: [{ availableAt: "asc" }, { createdAt: "asc" }],
    });
    if (!candidate) return null;
    if (candidate.attempts >= candidate.maxAttempts) {
      await fail(candidate, Object.assign(new Error(candidate.lastError || "Maximum attempts reached."), { retryable: false }));
      continue;
    }

    const claimed = await prisma.backgroundJob.updateMany({
      where: { id: candidate.id, status: "PENDING", lockedAt: null },
      data: {
        status: "PROCESSING",
        lockedAt: new Date(),
        lockedBy: workerId,
        attempts: { increment: 1 },
      },
    });
    if (claimed.count === 1) return prisma.backgroundJob.findUnique({ where: { id: candidate.id } });
  }
  return null;
};

// Attempts fence off an older worker even when a recovered job is claimed by
// the same process. Never let a stale attempt complete or fail a newer lease.
const ownedAttempt = job => ({ id: job.id, status: job.status, lockedBy: job.lockedBy, attempts: job.attempts });

const renewLease = job => prisma.backgroundJob.updateMany({
  where: { ...ownedAttempt(job), status: "PROCESSING" },
  data: { lockedAt: new Date() },
});

const complete = job => prisma.backgroundJob.updateMany({
  where: { ...ownedAttempt(job), status: "PROCESSING" },
  data: {
    status: "COMPLETED",
    payload: { redacted: true },
    lockedAt: null,
    lockedBy: null,
    lastError: null,
    completedAt: new Date(),
  },
});

const fail = (job, error) => {
  const retryable = error?.retryable !== false && job.attempts < job.maxAttempts;
  const delay = RETRY_DELAYS_MS[Math.min(Math.max(job.attempts - 1, 0), RETRY_DELAYS_MS.length - 1)];
  return prisma.$transaction(async tx => {
    const changed = await tx.backgroundJob.updateMany({
      where: ownedAttempt(job),
      data: {
        status: retryable ? "PENDING" : "FAILED",
        availableAt: retryable ? new Date(Date.now() + delay) : job.availableAt,
        lockedAt: null,
        lockedBy: null,
        lastError: String(error?.message || "Background job failed.").slice(0, 2000),
        ...(!retryable && { payload: { redacted: true }, completedAt: new Date() }),
      },
    });
    if (!changed.count) return changed;
    if (!retryable && job.type === 'EMAIL' && job.payload?.deliveryId) {
      await tx.emailDelivery.updateMany({
        where: { id: job.payload.deliveryId, status: 'QUEUED' },
        data: { status: 'FAILED', failureReason: String(error?.message || 'Delivery retries exhausted.').slice(0, 1000) },
      });
    }
    return changed;
  });
};

const heartbeat = (workerId = workerIdentity()) => prisma.serviceHeartbeat.upsert({
  where: { name: WORKER_HEARTBEAT },
  create: { name: WORKER_HEARTBEAT, lastSeenAt: new Date(), metadata: { workerId } },
  update: { lastSeenAt: new Date(), metadata: { workerId } },
});

const cleanup = () => prisma.$transaction([prisma.emailLoginChallenge.deleteMany({
  where: { createdAt: { lt: new Date(Date.now() - 7 * 86400000) } },
}), prisma.participantSupportSession.deleteMany({
  where: { expiresAt: { lt: new Date(Date.now() - 30 * 86400000) } },
}), prisma.authStepChallenge.deleteMany({
  where: { expiresAt: { lt: new Date() } },
}), prisma.backgroundJob.deleteMany({
  where: {
    status: { in: ["COMPLETED", "CANCELLED"] },
    completedAt: { lt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
  },
})]);

module.exports = {
  WORKER_HEARTBEAT,
  claimNext,
  cleanup,
  complete,
  enqueue,
  fail,
  heartbeat,
  recoverStaleJobs,
  renewLease,
  workerIdentity,
};
