CREATE TYPE "AssessorEnrollmentSource" AS ENUM ('STANDARD', 'COMPLIMENTARY', 'ELIGIBILITY_OVERRIDE', 'RETEST');

DROP INDEX IF EXISTS "AssessorEnrollment_preRegistrationId_key";

ALTER TABLE "AssessorEnrollment"
ADD COLUMN "source" "AssessorEnrollmentSource" NOT NULL DEFAULT 'STANDARD',
ADD COLUMN "paymentWaived" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "waiverReason" TEXT,
ADD COLUMN "assignedById" INTEGER,
ADD COLUMN "assignedAt" TIMESTAMP(3),
ADD COLUMN "attemptNumber" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN "previousEnrollmentId" INTEGER;

CREATE INDEX "AssessorEnrollment_preRegistrationId_idx" ON "AssessorEnrollment"("preRegistrationId");
CREATE INDEX "AssessorEnrollment_previousEnrollmentId_idx" ON "AssessorEnrollment"("previousEnrollmentId");

ALTER TABLE "AssessorEnrollment" ADD CONSTRAINT "AssessorEnrollment_assignedById_fkey" FOREIGN KEY ("assignedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AssessorEnrollment" ADD CONSTRAINT "AssessorEnrollment_previousEnrollmentId_fkey" FOREIGN KEY ("previousEnrollmentId") REFERENCES "AssessorEnrollment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
