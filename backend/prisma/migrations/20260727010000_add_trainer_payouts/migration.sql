CREATE TYPE "TrainerPayoutStatus" AS ENUM ('DUE', 'PAID');

ALTER TYPE "AuditAction" ADD VALUE 'TRAINER_PAYOUT_RECORDED';

ALTER TABLE "TrainingTrainerInvitation"
ADD COLUMN "offeredAmount" DECIMAL(10,2) NOT NULL DEFAULT 0;

CREATE TABLE "TrainerPayout" (
  "id" SERIAL NOT NULL,
  "trainingId" INTEGER NOT NULL,
  "trainerId" INTEGER NOT NULL,
  "amount" DECIMAL(10,2) NOT NULL,
  "status" "TrainerPayoutStatus" NOT NULL DEFAULT 'DUE',
  "proofUrl" TEXT,
  "paidAt" TIMESTAMP(3),
  "paidById" INTEGER,
  "remarks" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TrainerPayout_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TrainerPayout_trainingId_key" ON "TrainerPayout"("trainingId");
CREATE INDEX "TrainerPayout_trainerId_status_idx" ON "TrainerPayout"("trainerId", "status");
CREATE INDEX "TrainerPayout_status_idx" ON "TrainerPayout"("status");
CREATE INDEX "TrainerPayout_paidById_idx" ON "TrainerPayout"("paidById");

ALTER TABLE "TrainerPayout"
ADD CONSTRAINT "TrainerPayout_trainingId_fkey"
FOREIGN KEY ("trainingId") REFERENCES "Training"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "TrainerPayout"
ADD CONSTRAINT "TrainerPayout_trainerId_fkey"
FOREIGN KEY ("trainerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "TrainerPayout"
ADD CONSTRAINT "TrainerPayout_paidById_fkey"
FOREIGN KEY ("paidById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
