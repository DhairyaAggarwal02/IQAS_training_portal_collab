CREATE TYPE "AssessorProfileChangeStatus" AS ENUM ('PENDING', 'CHANGES_REQUESTED', 'REJECTED');

CREATE TABLE "AssessorProfileChangeRequest" (
  "id" SERIAL NOT NULL,
  "accountId" INTEGER NOT NULL,
  "proposedData" JSONB NOT NULL,
  "status" "AssessorProfileChangeStatus" NOT NULL DEFAULT 'PENDING',
  "reviewReason" TEXT,
  "reviewedById" INTEGER,
  "reviewedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AssessorProfileChangeRequest_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AssessorProfileChangeRequest_accountId_key" ON "AssessorProfileChangeRequest"("accountId");
CREATE INDEX "AssessorProfileChangeRequest_status_createdAt_idx" ON "AssessorProfileChangeRequest"("status", "createdAt");

ALTER TABLE "AssessorProfileChangeRequest"
ADD CONSTRAINT "AssessorProfileChangeRequest_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "AssessorAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE,
ADD CONSTRAINT "AssessorProfileChangeRequest_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
