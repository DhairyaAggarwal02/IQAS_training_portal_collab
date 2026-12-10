const prisma = require('../db/prisma');
const ApiError = require('../utils/apiError');
const jobs = require('./backgroundJob.service');

const publicSelect = { id: true, status: true, result: true, lastError: true, createdAt: true, completedAt: true };
const start = async (body, actor, metadata = {}) => {
  if (!['GENERAL_ISSUE', 'ASSESSOR_GENERATE'].includes(body.kind)) throw new ApiError(400, 'Choose a valid certificate operation.');
  if (!Array.isArray(body.ids)) throw new ApiError(400, 'Choose the records to process.');
  const ids = [...new Set(body.ids.map(Number))];
  if (!ids.length || ids.length > 100 || ids.some(id => !Number.isSafeInteger(id) || id < 1)) throw new ApiError(400, 'Choose between 1 and 100 valid records.');
  if (!/^[a-zA-Z0-9-]{16,80}$/.test(body.requestKey || '')) throw new ApiError(400, 'A unique request key is required.');
  const uniqueKey = `certificates:${actor.id}:${body.requestKey}`;
  const existing = await prisma.backgroundJob.findUnique({ where: { uniqueKey }, select: publicSelect });
  if (existing) return existing;
  try {
    return await prisma.backgroundJob.create({
      data: {
        type: 'CERTIFICATE_BATCH', uniqueKey, requestedById: actor.id,
        payload: { kind: body.kind, ids, actorRole: actor.role, metadata },
        result: { kind: body.kind, total: ids.length, items: [] },
      }, select: publicSelect,
    });
  } catch (error) {
    if (error.code !== 'P2002') throw error;
    return prisma.backgroundJob.findUnique({ where: { uniqueKey }, select: publicSelect });
  }
};

const get = async (id, actor) => {
  const job = await prisma.backgroundJob.findFirst({ where: { id, type: 'CERTIFICATE_BATCH', requestedById: actor.id }, select: publicSelect });
  if (!job) throw new ApiError(404, 'Certificate operation not found.');
  return job;
};

const processBatch = async job => {
  const { kind, ids, actorRole, metadata } = job.payload;
  const items = [...(job.result?.items || [])];
  for (const id of ids) {
    if (items.some(item => item.id === id)) continue;
    if (!(await jobs.renewLease(job)).count) throw Object.assign(new Error('This operation was resumed by another worker.'), { retryable: false });
    const user = await prisma.user.findUnique({ where: { id: job.requestedById }, include: { roleGrants: true } });
    if (!user?.isActive || !['ADMIN', 'SUPER_ADMIN'].includes(actorRole) || ![user.role, ...user.roleGrants.map(grant => grant.role)].includes(actorRole)) {
      throw Object.assign(new Error('The requesting administrator no longer has permission. Ask an active administrator to start a new operation.'), { retryable: false });
    }
    const actor = { id: user.id, role: actorRole, email: user.email };
    try {
      const certificates = kind === 'GENERAL_ISSUE'
        ? await require('./certificate.service').issueCertificate(id, actor, metadata)
        : await require('./assessorCertificate.service').generate([id], actor);
      items.push({ id, status: 'COMPLETED', message: `${certificates.length} certificate(s) ready.` });
    } catch (error) {
      // Retry infrastructure failures at job level. Validation failures belong to
      // individual records and must not hide successful work on other records.
      if (!error.statusCode || error.statusCode >= 500) throw error;
      const alreadyDone = /all selected attendees already have certificates/i.test(error.message);
      items.push({ id, status: alreadyDone ? 'COMPLETED' : 'FAILED', message: error.message });
    }
    const updated = await prisma.backgroundJob.updateMany({
      where: { id: job.id, status: 'PROCESSING', lockedBy: job.lockedBy, attempts: job.attempts },
      data: { result: { kind, total: ids.length, items } },
    });
    if (!updated.count) throw Object.assign(new Error('This operation was resumed by another worker.'), { retryable: false });
  }
};

module.exports = { start, get, processBatch };
