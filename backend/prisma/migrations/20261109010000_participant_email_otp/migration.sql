ALTER TYPE "AuditAction" ADD VALUE 'SUPPORT_STARTED';
ALTER TYPE "AuditAction" ADD VALUE 'SUPPORT_VIEWED';
ALTER TYPE "AuditAction" ADD VALUE 'SUPPORT_ENDED';
ALTER TYPE "AuditAction" ADD VALUE 'LOGIN_OTP_RESENT';
ALTER TABLE "AuthSession" ADD COLUMN "authenticationMethod" TEXT NOT NULL DEFAULT 'PASSWORD';
CREATE TABLE "EmailLoginChallenge" (
 "id" TEXT PRIMARY KEY, "email" TEXT NOT NULL, "purpose" TEXT NOT NULL,
 "codeHash" TEXT NOT NULL, "expiresAt" TIMESTAMP(3) NOT NULL,
 "attempts" INTEGER NOT NULL DEFAULT 0, "usedAt" TIMESTAMP(3), "proofUsedAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "EmailLoginChallenge_email_purpose_createdAt_idx" ON "EmailLoginChallenge"("email", "purpose", "createdAt");
CREATE INDEX "EmailLoginChallenge_expiresAt_idx" ON "EmailLoginChallenge"("expiresAt");
CREATE TABLE "ParticipantSupportSession" (
 "id" TEXT PRIMARY KEY, "adminSessionId" TEXT NOT NULL, "actorId" INTEGER NOT NULL,
 "targetId" INTEGER NOT NULL, "portal" TEXT NOT NULL, "reason" TEXT NOT NULL,
 "expiresAt" TIMESTAMP(3) NOT NULL, "endedAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "ParticipantSupportSession_adminSessionId_expiresAt_idx" ON "ParticipantSupportSession"("adminSessionId", "expiresAt");
-- Existing participant password sessions must authenticate again using email OTP.
UPDATE "AuthSession" SET "revokedAt" = CURRENT_TIMESTAMP, "revocationReason" = 'AUTH_METHOD_CHANGED'
 WHERE "activeRole" = 'USER' AND "revokedAt" IS NULL;
UPDATE "AssessorAuthSession" SET "revokedAt" = CURRENT_TIMESTAMP, "revocationReason" = 'AUTH_METHOD_CHANGED'
 WHERE "revokedAt" IS NULL;
