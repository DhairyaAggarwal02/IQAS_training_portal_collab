ALTER TABLE "TrainingTrainerInvitation"
ADD COLUMN "termsVersion" TEXT,
ADD COLUMN "termsAcceptedAt" TIMESTAMP(3),
ADD COLUMN "termsSnapshot" JSONB;
