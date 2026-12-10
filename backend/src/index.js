require("dotenv").config();

const app = require("./app");
const prisma = require("./db/prisma");
const { validatePrivateStorage } = require("./services/storageHealth.service");
const { startBackgroundWorker } = require("./services/worker.service");

const PORT = process.env.PORT || 5000;

if (process.env.NODE_ENV === "production" && (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)) {
  throw new Error("JWT_SECRET must contain at least 32 characters in production.");
}
if (process.env.NODE_ENV === "production" && (!process.env.TOTP_ENCRYPTION_KEY || process.env.TOTP_ENCRYPTION_KEY.length < 32)) {
  throw new Error("TOTP_ENCRYPTION_KEY must contain at least 32 characters in production.");
}

let server;
let worker;

const shutdown = async (signal) => {
  console.log(`${signal} received. Shutting down.`);
  if (worker) await worker.stop();
  if (!server) {
    await prisma.$disconnect();
    process.exit(0);
    return;
  }
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

const start = async () => {
  await validatePrivateStorage();
  await prisma.$queryRaw`SELECT 1`;
  await require('./services/mail.service').protectLegacyJobs();
  server = app.listen(PORT, () => {
    console.log(`IQAS API is running on port ${PORT}.`);
  });
  server.requestTimeout = 120000;
  server.headersTimeout = 15000;
  if (String(process.env.RUN_BACKGROUND_WORKER || "true").toLowerCase() !== "false") {
    worker = startBackgroundWorker();
    console.log(`IQAS background worker ${worker.workerId} is running with the API.`);
  }
};

start().catch(async error => {
  console.error("IQAS startup failed:", error);
  await prisma.$disconnect().catch(() => {});
  process.exitCode = 1;
});
