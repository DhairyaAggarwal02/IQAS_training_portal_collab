CREATE TYPE "TrainerProfileChangeStatus" AS ENUM ('PENDING', 'CHANGES_REQUESTED', 'REJECTED');

ALTER TYPE "AuditAction" ADD VALUE 'TRAINER_PROFILE_CHANGE_SUBMITTED';
ALTER TYPE "AuditAction" ADD VALUE 'TRAINER_PROFILE_CHANGE_APPROVED';
ALTER TYPE "AuditAction" ADD VALUE 'TRAINER_PROFILE_CHANGE_CHANGES_REQUESTED';
ALTER TYPE "AuditAction" ADD VALUE 'TRAINER_PROFILE_CHANGE_REJECTED';
ALTER TYPE "AuditAction" ADD VALUE 'TRAINER_PROFILE_CHANGE_WITHDRAWN';

CREATE TABLE "TrainerProfileChangeRequest" (
    "id" SERIAL NOT NULL,
    "trainerId" INTEGER NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "phone" TEXT,
    "expertise" TEXT,
    "yearsExperience" INTEGER,
    "resumeFilename" TEXT,
    "resumeOriginalName" TEXT,
    "status" "TrainerProfileChangeStatus" NOT NULL DEFAULT 'PENDING',
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" INTEGER,
    "reviewReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TrainerProfileChangeRequest_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TrainerProfileChangeRequest_trainerId_key" ON "TrainerProfileChangeRequest"("trainerId");
CREATE INDEX "TrainerProfileChangeRequest_status_submittedAt_idx" ON "TrainerProfileChangeRequest"("status", "submittedAt");
ALTER TABLE "TrainerProfileChangeRequest" ADD CONSTRAINT "TrainerProfileChangeRequest_trainerId_fkey"
  FOREIGN KEY ("trainerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
