CREATE TYPE "TrainerInvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED', 'CANCELLED');

ALTER TYPE "AuditAction" ADD VALUE 'TRAINER_INVITED';
ALTER TYPE "AuditAction" ADD VALUE 'TRAINER_INVITATION_ACCEPTED';
ALTER TYPE "AuditAction" ADD VALUE 'TRAINER_INVITATION_REJECTED';

CREATE TABLE "TrainingTrainerInvitation" (
  "id" SERIAL NOT NULL,
  "trainingId" INTEGER NOT NULL,
  "trainerId" INTEGER NOT NULL,
  "invitedById" INTEGER NOT NULL,
  "status" "TrainerInvitationStatus" NOT NULL DEFAULT 'PENDING',
  "respondedAt" TIMESTAMP(3),
  "responseReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TrainingTrainerInvitation_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "TrainingTrainerInvitation_trainingId_status_idx"
ON "TrainingTrainerInvitation"("trainingId", "status");

CREATE INDEX "TrainingTrainerInvitation_trainerId_status_idx"
ON "TrainingTrainerInvitation"("trainerId", "status");

CREATE INDEX "TrainingTrainerInvitation_invitedById_idx"
ON "TrainingTrainerInvitation"("invitedById");

ALTER TABLE "TrainingTrainerInvitation"
ADD CONSTRAINT "TrainingTrainerInvitation_trainingId_fkey"
FOREIGN KEY ("trainingId") REFERENCES "Training"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "TrainingTrainerInvitation"
ADD CONSTRAINT "TrainingTrainerInvitation_trainerId_fkey"
FOREIGN KEY ("trainerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "TrainingTrainerInvitation"
ADD CONSTRAINT "TrainingTrainerInvitation_invitedById_fkey"
FOREIGN KEY ("invitedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
