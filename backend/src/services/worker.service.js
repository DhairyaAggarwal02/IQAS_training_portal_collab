const jobs = require("./backgroundJob.service");
const { deliverQueuedMail } = require("./mail.service");
const { recordEvent } = require("./operations.service");

const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

const processJob = async job => {
  if (job.type === "EMAIL") return deliverQueuedMail(job.payload);
  if (job.type === "CERTIFICATE_BATCH") return require('./certificateBatch.service').processBatch(job);
  const error = new Error(`Unsupported background job type: ${job.type}`);
  error.retryable = false;
  throw error;
};

const startBackgroundWorker = ({ pollMs = Number(process.env.WORKER_POLL_MS || 3000) } = {}) => {
  const workerId = jobs.workerIdentity();
  let stopping = false;
  let activePromise;

  const run = async () => {
    let lastHeartbeat = 0;
    let lastCleanup = 0;
    let lastRecovery = 0;

    while (!stopping) {
      try {
        if (Date.now() - lastRecovery > 60_000) {
          await jobs.recoverStaleJobs();
          lastRecovery = Date.now();
        }
        if (Date.now() - lastHeartbeat > 30_000) {
          await jobs.heartbeat(workerId);
          lastHeartbeat = Date.now();
        }
        if (Date.now() - lastCleanup > 24 * 60 * 60 * 1000) {
          await jobs.cleanup();
          lastCleanup = Date.now();
        }

        const job = await jobs.claimNext(workerId);
        if (!job) {
          await delay(pollMs);
          continue;
        }

        let renewing = false;
        const leaseTimer = setInterval(async () => {
          if (renewing) return;
          renewing = true;
          try {
            await jobs.renewLease(job);
            await jobs.heartbeat(workerId);
          } catch (error) {
            console.error("Background job lease renewal failed:", error.message);
          } finally {
            renewing = false;
          }
        }, 30_000);
        leaseTimer.unref();
        try {
          await processJob(job);
          await jobs.complete(job);
        } catch (error) {
          await jobs.fail(job, error);
          if (error?.retryable === false) {
            await recordEvent({
              level: "WARNING",
              source: "BACKGROUND_WORKER",
              message: error.message,
              context: { jobId: job.id, type: job.type, attempts: job.attempts },
            });
          }
        } finally {
          clearInterval(leaseTimer);
        }
      } catch (error) {
        await recordEvent({
          level: "ERROR",
          source: "BACKGROUND_WORKER",
          message: error.message,
          context: { workerId },
        });
        await delay(Math.max(pollMs, 5000));
      }
    }
  };

  activePromise = run();
  return {
    workerId,
    async stop() {
      stopping = true;
      await activePromise;
    },
  };
};

module.exports = { processJob, startBackgroundWorker };
