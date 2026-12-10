CREATE TYPE "AuditAction" AS ENUM (
  'ROLE_CHANGED',
  'TRAINER_ACTIVATED',
  'TRAINER_DEACTIVATED',
  'PAYMENT_APPROVED',
  'PAYMENT_REJECTED',
  'PAYMENT_WAIVED',
  'TRAINING_CANCELLED',
  'COMPLIMENTARY_REGISTRATION',
  'CERTIFICATE_ISSUED',
  'SUPER_ADMIN_CREATED'
);

CREATE TABLE "AuditLog" (
  "id" SERIAL NOT NULL,
  "action" "AuditAction" NOT NULL,
  "entityType" TEXT NOT NULL,
  "entityId" TEXT NOT NULL,
  "actorId" INTEGER NOT NULL,
  "actorRole" "Role" NOT NULL,
  "targetUserId" INTEGER,
  "oldValues" JSONB,
  "newValues" JSONB,
  "reason" TEXT,
  "ipAddress" TEXT,
  "userAgent" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");
CREATE INDEX "AuditLog_action_idx" ON "AuditLog"("action");
CREATE INDEX "AuditLog_actorId_idx" ON "AuditLog"("actorId");
CREATE INDEX "AuditLog_targetUserId_idx" ON "AuditLog"("targetUserId");
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");

ALTER TABLE "AuditLog"
ADD CONSTRAINT "AuditLog_actorId_fkey"
FOREIGN KEY ("actorId") REFERENCES "User"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
