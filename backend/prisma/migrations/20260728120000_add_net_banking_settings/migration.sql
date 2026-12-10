ALTER TABLE "PaymentSettings"
ADD COLUMN "bankAccountName" TEXT,
ADD COLUMN "bankAddress" TEXT,
ADD COLUMN "bankAccountNumber" TEXT,
ADD COLUMN "bankIfsc" TEXT,
ADD COLUMN "bankDetailsEnabled" BOOLEAN NOT NULL DEFAULT false;
