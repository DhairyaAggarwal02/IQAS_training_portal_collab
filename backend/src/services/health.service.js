const prisma = require("../db/prisma");
const { WORKER_HEARTBEAT } = require("./backgroundJob.service");
const { validatePrivateStorage } = require("./storageHealth.service");

const WORKER_STALE_MS = Number(process.env.WORKER_STALE_MS || 120_000);

const live = () => ({ status: "ok" });

const ready = async () => {
  await prisma.$queryRaw`SELECT 1`;
  await validatePrivateStorage();
  return { status: "ok", database: "ok", privateStorage: "ok" };
};

const worker = async () => {
  const record = await prisma.serviceHeartbeat.findUnique({ where: { name: WORKER_HEARTBEAT } });
  const ageMs = record ? Date.now() - record.lastSeenAt.getTime() : Number.POSITIVE_INFINITY;
  return {
    healthy: ageMs <= WORKER_STALE_MS,
    status: ageMs <= WORKER_STALE_MS ? "ok" : "stale",
    lastSeenAt: record?.lastSeenAt || null,
  };
};

module.exports = { live, ready, worker };
