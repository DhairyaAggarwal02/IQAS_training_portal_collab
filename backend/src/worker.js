require("dotenv").config();

const prisma = require("./db/prisma");
const { validatePrivateStorage } = require("./services/storageHealth.service");
const { startBackgroundWorker } = require("./services/worker.service");

const start = async () => {
  await validatePrivateStorage();
  await prisma.$queryRaw`SELECT 1`;
  await require('./services/mail.service').protectLegacyJobs();
  const worker = startBackgroundWorker();
  console.log(`IQAS background worker ${worker.workerId} is running.`);

  const shutdown = async signal => {
    console.log(`${signal} received. Stopping background worker.`);
    await worker.stop();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
};

start().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
