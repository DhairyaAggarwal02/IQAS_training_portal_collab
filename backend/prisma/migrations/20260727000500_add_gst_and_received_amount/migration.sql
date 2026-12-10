ALTER TABLE "Application"
ADD COLUMN "baseFeeAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN "gstRate" DECIMAL(5,2) NOT NULL DEFAULT 0,
ADD COLUMN "gstAmount" DECIMAL(10,2) NOT NULL DEFAULT 0;

UPDATE "Application"
SET "baseFeeAmount" = "feeAmount";

ALTER TABLE "Payment"
ADD COLUMN "receivedAmount" DECIMAL(10,2);

UPDATE "Payment"
SET "receivedAmount" = "amount"
WHERE "status" = 'SUCCESS';

