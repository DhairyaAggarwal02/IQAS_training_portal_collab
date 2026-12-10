CREATE TYPE "AccountStatus" AS ENUM ('INVITED', 'ACTIVE', 'DEACTIVATED', 'INVITATION_EXPIRED');
CREATE TYPE "TrainerVerificationStatus" AS ENUM ('NOT_SUBMITTED', 'PENDING_REVIEW', 'CHANGES_REQUESTED', 'VERIFIED', 'REJECTED');

ALTER TYPE "AuditAction" ADD VALUE 'TRAINER_ACCOUNT_INVITED';
ALTER TYPE "AuditAction" ADD VALUE 'TRAINER_VERIFICATION_SUBMITTED';
ALTER TYPE "AuditAction" ADD VALUE 'TRAINER_VERIFICATION_APPROVED';
ALTER TYPE "AuditAction" ADD VALUE 'TRAINER_VERIFICATION_CHANGES_REQUESTED';
ALTER TYPE "AuditAction" ADD VALUE 'TRAINER_VERIFICATION_REJECTED';

ALTER TABLE "User"
ADD COLUMN "accountStatus" "AccountStatus" NOT NULL DEFAULT 'ACTIVE',
ADD COLUMN "trainerVerificationStatus" "TrainerVerificationStatus" NOT NULL DEFAULT 'NOT_SUBMITTED',
ADD COLUMN "trainerInvitationTokenHash" TEXT,
ADD COLUMN "trainerInvitationExpiresAt" TIMESTAMP(3),
ADD COLUMN "emailVerifiedAt" TIMESTAMP(3);

UPDATE "User"
SET "trainerVerificationStatus" = 'VERIFIED',
    "emailVerifiedAt" = COALESCE("emailVerifiedAt", "createdAt")
WHERE "role" = 'TRAINER';

CREATE UNIQUE INDEX "User_trainerInvitationTokenHash_key" ON "User"("trainerInvitationTokenHash");

CREATE TABLE "TrainerVerificationProfile" (
  "id" SERIAL NOT NULL,
  "trainerId" INTEGER NOT NULL,
  "resumeFilename" TEXT NOT NULL,
  "resumeOriginalName" TEXT NOT NULL,
  "expertise" TEXT,
  "yearsExperience" INTEGER,
  "termsVersion" TEXT NOT NULL,
  "termsAcceptedAt" TIMESTAMP(3) NOT NULL,
  "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewedAt" TIMESTAMP(3),
  "reviewedById" INTEGER,
  "reviewReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TrainerVerificationProfile_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TrainerVerificationProfile_trainerId_key" ON "TrainerVerificationProfile"("trainerId");
CREATE INDEX "TrainerVerificationProfile_submittedAt_idx" ON "TrainerVerificationProfile"("submittedAt");
ALTER TABLE "TrainerVerificationProfile"
ADD CONSTRAINT "TrainerVerificationProfile_trainerId_fkey"
FOREIGN KEY ("trainerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
