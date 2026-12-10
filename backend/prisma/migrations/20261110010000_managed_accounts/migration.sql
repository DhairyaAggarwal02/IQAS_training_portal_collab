ALTER TYPE "AuditAction" ADD VALUE 'MANAGED_ACCOUNT_ACTION';
ALTER TABLE "User"
 ADD COLUMN "managementMode" TEXT NOT NULL DEFAULT 'SELF',
 ADD COLUMN "managedById" INTEGER,
 ADD COLUMN "managementContact" TEXT,
 ADD COLUMN "managementReason" TEXT,
 ADD COLUMN "managementConsent" TEXT,
 ADD COLUMN "managedSince" TIMESTAMP(3),
 ADD COLUMN "handoverRequestedAt" TIMESTAMP(3);
ALTER TABLE "User" ADD CONSTRAINT "User_managementMode_check" CHECK ("managementMode" IN ('SELF', 'ADMIN_MANAGED'));
ALTER TABLE "Payment" ADD COLUMN "submittedByAdminId" INTEGER;
ALTER TABLE "AssessorPaymentSubmission" ADD COLUMN "submittedByAdminId" INTEGER;
CREATE TABLE "ManagedAccessSession" (
 "id" TEXT PRIMARY KEY, "adminSessionId" TEXT NOT NULL, "actorId" INTEGER NOT NULL,
 "targetId" INTEGER NOT NULL, "expiresAt" TIMESTAMP(3) NOT NULL,
 "endedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "ManagedAccessSession_targetId_expiresAt_idx" ON "ManagedAccessSession"("targetId", "expiresAt");
