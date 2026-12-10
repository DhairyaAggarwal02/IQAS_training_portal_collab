// Revoke every login surface belonging to one identity in the caller's transaction.
const lockIdentity = (tx, userId) => tx.$queryRaw`SELECT pg_advisory_xact_lock(1010, CAST(${Number(userId)} AS INTEGER))::text`;
const revokeIdentitySessions = async (tx, userId, reason) => {
  const revokedAt = new Date();
  await tx.authSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt, revocationReason: reason } });
  await tx.assessorAuthSession.updateMany({ where: { account: { userId }, revokedAt: null }, data: { revokedAt, revocationReason: reason } });
  await tx.authStepChallenge.updateMany({ where: { userId, usedAt: null }, data: { usedAt: revokedAt } });
};
module.exports = { revokeIdentitySessions, lockIdentity };
