CREATE TYPE "PaymentCurrency" AS ENUM ('INR', 'USD');

ALTER TABLE "Training"
ADD COLUMN "priceUSD" DECIMAL(10,2) NOT NULL DEFAULT 0;

ALTER TABLE "Application"
ADD COLUMN "currency" "PaymentCurrency" NOT NULL DEFAULT 'INR';

CREATE TABLE "TrainingSession" (
  "id" SERIAL NOT NULL,
  "trainingId" INTEGER NOT NULL,
  "sessionNumber" INTEGER NOT NULL,
  "startTime" TIMESTAMP(3) NOT NULL,
  "endTime" TIMESTAMP(3) NOT NULL,
  "meetingLink" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TrainingSession_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TrainingTrainerAssignment" (
  "id" SERIAL NOT NULL,
  "trainingId" INTEGER NOT NULL,
  "trainerId" INTEGER NOT NULL,
  "invitationId" INTEGER,
  "agreedAmount" DECIMAL(10,2) NOT NULL,
  "acceptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TrainingTrainerAssignment_pkey" PRIMARY KEY ("id")
);

INSERT INTO "TrainingSession" ("trainingId", "sessionNumber", "startTime", "endTime", "meetingLink", "updatedAt")
SELECT "id", 1, "startTime", "endTime", "meetingLink", CURRENT_TIMESTAMP
FROM "Training";

INSERT INTO "TrainingTrainerAssignment" ("trainingId", "trainerId", "agreedAmount", "acceptedAt", "updatedAt")
SELECT t."id", t."trainerId", COALESCE(p."amount", 0), COALESCE(i."respondedAt", CURRENT_TIMESTAMP), CURRENT_TIMESTAMP
FROM "Training" t
LEFT JOIN "TrainerPayout" p ON p."trainingId" = t."id"
LEFT JOIN LATERAL (
  SELECT "respondedAt" FROM "TrainingTrainerInvitation"
  WHERE "trainingId" = t."id" AND "trainerId" = t."trainerId" AND "status" = 'ACCEPTED'
  ORDER BY "respondedAt" DESC NULLS LAST LIMIT 1
) i ON TRUE
WHERE t."trainerId" IS NOT NULL;

DROP INDEX IF EXISTS "TrainerPayout_trainingId_key";
CREATE UNIQUE INDEX "TrainerPayout_trainingId_trainerId_key" ON "TrainerPayout"("trainingId", "trainerId");
CREATE UNIQUE INDEX "TrainingSession_trainingId_sessionNumber_key" ON "TrainingSession"("trainingId", "sessionNumber");
CREATE INDEX "TrainingSession_trainingId_startTime_idx" ON "TrainingSession"("trainingId", "startTime");
CREATE UNIQUE INDEX "TrainingTrainerAssignment_invitationId_key" ON "TrainingTrainerAssignment"("invitationId");
CREATE UNIQUE INDEX "TrainingTrainerAssignment_trainingId_trainerId_key" ON "TrainingTrainerAssignment"("trainingId", "trainerId");
CREATE INDEX "TrainingTrainerAssignment_trainerId_trainingId_idx" ON "TrainingTrainerAssignment"("trainerId", "trainingId");
ALTER TABLE "TrainingSession"
ADD CONSTRAINT "TrainingSession_trainingId_fkey" FOREIGN KEY ("trainingId") REFERENCES "Training"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TrainingTrainerAssignment"
ADD CONSTRAINT "TrainingTrainerAssignment_trainingId_fkey" FOREIGN KEY ("trainingId") REFERENCES "Training"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TrainingTrainerAssignment"
ADD CONSTRAINT "TrainingTrainerAssignment_trainerId_fkey" FOREIGN KEY ("trainerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TrainingTrainerAssignment"
ADD CONSTRAINT "TrainingTrainerAssignment_invitationId_fkey" FOREIGN KEY ("invitationId") REFERENCES "TrainingTrainerInvitation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
