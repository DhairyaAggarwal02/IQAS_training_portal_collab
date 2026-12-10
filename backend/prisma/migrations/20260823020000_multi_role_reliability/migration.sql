CREATE TYPE "EmailDeliveryStatus" AS ENUM ('QUEUED', 'SENT', 'DELIVERED', 'BOUNCED', 'COMPLAINED', 'FAILED', 'SKIPPED');
CREATE TYPE "OperationalEventLevel" AS ENUM ('INFO', 'WARNING', 'ERROR', 'CRITICAL');
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'ROLE_GRANTED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'ROLE_REVOKED';

ALTER TABLE "AuthSession" ADD COLUMN "activeRole" "Role";
ALTER TABLE "AssessorAccount" ADD COLUMN "userId" INTEGER;
ALTER TABLE "Notification" ADD COLUMN "link" TEXT;
ALTER TABLE "Notification" ADD COLUMN "category" TEXT NOT NULL DEFAULT 'GENERAL';

CREATE TABLE "UserRoleGrant" (
  "id" SERIAL NOT NULL,
  "userId" INTEGER NOT NULL,
  "role" "Role" NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "UserRoleGrant_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "EmailSuppression" (
  "id" SERIAL NOT NULL,
  "email" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "source" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EmailSuppression_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "EmailDelivery" (
  "id" TEXT NOT NULL,
  "recipient" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "status" "EmailDeliveryStatus" NOT NULL DEFAULT 'QUEUED',
  "providerMessageId" TEXT,
  "failureReason" TEXT,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EmailDelivery_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "OperationalEvent" (
  "id" TEXT NOT NULL,
  "level" "OperationalEventLevel" NOT NULL,
  "source" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "context" JSONB,
  "resolvedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OperationalEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "UserRoleGrant_userId_role_key" ON "UserRoleGrant"("userId", "role");
CREATE INDEX "UserRoleGrant_role_idx" ON "UserRoleGrant"("role");
CREATE UNIQUE INDEX "AssessorAccount_userId_key" ON "AssessorAccount"("userId");
CREATE UNIQUE INDEX "EmailSuppression_email_key" ON "EmailSuppression"("email");
CREATE INDEX "EmailSuppression_createdAt_idx" ON "EmailSuppression"("createdAt");
CREATE INDEX "EmailDelivery_recipient_createdAt_idx" ON "EmailDelivery"("recipient", "createdAt");
CREATE INDEX "EmailDelivery_status_createdAt_idx" ON "EmailDelivery"("status", "createdAt");
CREATE INDEX "OperationalEvent_level_createdAt_idx" ON "OperationalEvent"("level", "createdAt");
CREATE INDEX "OperationalEvent_resolvedAt_createdAt_idx" ON "OperationalEvent"("resolvedAt", "createdAt");

ALTER TABLE "UserRoleGrant" ADD CONSTRAINT "UserRoleGrant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AssessorAccount" ADD CONSTRAINT "AssessorAccount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "UserRoleGrant" ("userId", "role")
SELECT "id", "role" FROM "User"
ON CONFLICT ("userId", "role") DO NOTHING;

UPDATE "AssessorAccount" AS assessor
SET "userId" = app_user."id"
FROM "User" AS app_user
WHERE LOWER(assessor."email") = LOWER(app_user."email")
  AND assessor."userId" IS NULL;
