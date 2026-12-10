ALTER TABLE "User" ADD COLUMN "certificateTitle" TEXT;
ALTER TABLE "User" ADD COLUMN "certificateCustomTitle" TEXT;
ALTER TABLE "OrganizationMember" ADD COLUMN "certificateTitle" TEXT;
ALTER TABLE "OrganizationMember" ADD COLUMN "certificateCustomTitle" TEXT;

UPDATE "User"
SET "certificateDisplayName" = TRIM(CONCAT("firstName", ' ', "lastName"))
WHERE "role" = 'USER'
  AND "accountType" = 'INDIVIDUAL'
  AND ("certificateDisplayName" IS NULL OR TRIM("certificateDisplayName") = '');

CREATE TABLE "TrainingMaterial" (
    "id" SERIAL NOT NULL,
    "trainingId" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "uploadedById" INTEGER,
    CONSTRAINT "TrainingMaterial_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "TrainingMaterial_trainingId_uploadedAt_idx" ON "TrainingMaterial"("trainingId", "uploadedAt");
ALTER TABLE "TrainingMaterial" ADD CONSTRAINT "TrainingMaterial_trainingId_fkey"
  FOREIGN KEY ("trainingId") REFERENCES "Training"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "TrainingMaterial" ("trainingId", "storageKey", "originalName", "mimeType", "sizeBytes", "uploadedAt", "uploadedById")
SELECT "id", "materialStorageKey", COALESCE("materialOriginalName", 'training-material'),
       COALESCE("materialMimeType", 'application/octet-stream'), 0,
       COALESCE("materialUploadedAt", CURRENT_TIMESTAMP), "materialUploadedById"
FROM "Training"
WHERE "materialStorageKey" IS NOT NULL;
