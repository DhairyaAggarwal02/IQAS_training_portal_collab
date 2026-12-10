ALTER TABLE "Application"
ADD COLUMN "feeAmount" DECIMAL(10,2) NOT NULL DEFAULT 0;

UPDATE "Application" AS application
SET "feeAmount" = training."price"
FROM "Training" AS training
WHERE training."id" = application."trainingId";

ALTER TABLE "Payment"
DROP CONSTRAINT IF EXISTS "Payment_applicationId_key";

