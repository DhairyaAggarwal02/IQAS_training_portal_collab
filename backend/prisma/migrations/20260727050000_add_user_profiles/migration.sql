CREATE TYPE "AccountType" AS ENUM ('INDIVIDUAL', 'ORGANISATION');
ALTER TYPE "AuditAction" ADD VALUE 'CERTIFICATE_DISPLAY_NAME_CHANGED';

ALTER TABLE "User"
ADD COLUMN "certificateDisplayName" TEXT,
ADD COLUMN "accountType" "AccountType" NOT NULL DEFAULT 'INDIVIDUAL',
ADD COLUMN "organizationName" TEXT,
ADD COLUMN "designation" TEXT,
ADD COLUMN "addressLine" TEXT,
ADD COLUMN "city" TEXT,
ADD COLUMN "state" TEXT,
ADD COLUMN "addressCountry" TEXT,
ADD COLUMN "postalCode" TEXT,
ADD COLUMN "gstNumber" VARCHAR(15);

UPDATE "User"
SET "certificateDisplayName" = CONCAT("firstName", ' ', "lastName")
WHERE "certificateDisplayName" IS NULL;
