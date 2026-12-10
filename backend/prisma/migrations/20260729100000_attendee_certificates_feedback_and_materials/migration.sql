DROP INDEX IF EXISTS "Certificate_applicationId_key";

ALTER TABLE "Training"
ADD COLUMN "materialStorageKey" TEXT,
ADD COLUMN "materialOriginalName" TEXT,
ADD COLUMN "materialMimeType" TEXT,
ADD COLUMN "materialUploadedAt" TIMESTAMP(3),
ADD COLUMN "materialUploadedById" INTEGER;

ALTER TABLE "Certificate"
ADD COLUMN "attendeeId" INTEGER,
ADD COLUMN "storageKey" TEXT,
ADD COLUMN "verificationTokenHash" TEXT,
ADD COLUMN "status" TEXT NOT NULL DEFAULT 'VALID',
ADD COLUMN "recipientName" TEXT,
ADD COLUMN "trainingTitle" TEXT,
ADD COLUMN "trainingStartTime" TIMESTAMP(3),
ADD COLUMN "trainingEndTime" TIMESTAMP(3),
ADD COLUMN "trainingTimezone" TEXT,
ADD COLUMN "templateVersion" TEXT,
ADD COLUMN "revokedAt" TIMESTAMP(3),
ADD COLUMN "replacesCertificateId" INTEGER;

CREATE TABLE "TrainingFeedback" (
  "id" SERIAL NOT NULL,
  "applicationId" INTEGER NOT NULL,
  "rating" INTEGER NOT NULL,
  "writtenFeedback" TEXT NOT NULL,
  "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TrainingFeedback_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "TrainingFeedback_rating_check" CHECK ("rating" BETWEEN 1 AND 5)
);

CREATE UNIQUE INDEX "TrainingFeedback_applicationId_key" ON "TrainingFeedback"("applicationId");
CREATE INDEX "TrainingFeedback_rating_idx" ON "TrainingFeedback"("rating");
CREATE INDEX "TrainingFeedback_submittedAt_idx" ON "TrainingFeedback"("submittedAt");
CREATE UNIQUE INDEX "Certificate_verificationTokenHash_key" ON "Certificate"("verificationTokenHash");
CREATE UNIQUE INDEX "Certificate_replacesCertificateId_key" ON "Certificate"("replacesCertificateId");
CREATE INDEX "Certificate_applicationId_status_idx" ON "Certificate"("applicationId", "status");
CREATE INDEX "Certificate_attendeeId_status_idx" ON "Certificate"("attendeeId", "status");
CREATE INDEX "Training_materialUploadedById_idx" ON "Training"("materialUploadedById");

ALTER TABLE "TrainingFeedback"
ADD CONSTRAINT "TrainingFeedback_applicationId_fkey"
FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Certificate"
ADD CONSTRAINT "Certificate_attendeeId_fkey"
FOREIGN KEY ("attendeeId") REFERENCES "ApplicationAttendee"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Certificate"
ADD CONSTRAINT "Certificate_replacesCertificateId_fkey"
FOREIGN KEY ("replacesCertificateId") REFERENCES "Certificate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Training"
ADD CONSTRAINT "Training_materialUploadedById_fkey"
FOREIGN KEY ("materialUploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
