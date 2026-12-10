ALTER TYPE "AuditAction" ADD VALUE 'PAYMENT_SETTINGS_UPDATED';

CREATE TABLE "PaymentSettings" (
  "id" INTEGER NOT NULL DEFAULT 1,
  "qrStorageKey" TEXT,
  "recipientName" TEXT,
  "upiId" TEXT,
  "instructions" TEXT,
  "isEnabled" BOOLEAN NOT NULL DEFAULT false,
  "version" INTEGER NOT NULL DEFAULT 1,
  "updatedById" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PaymentSettings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PaymentSettings_singleton_check" CHECK ("id" = 1)
);

CREATE INDEX "PaymentSettings_updatedById_idx" ON "PaymentSettings"("updatedById");

ALTER TABLE "PaymentSettings"
ADD CONSTRAINT "PaymentSettings_updatedById_fkey"
FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
