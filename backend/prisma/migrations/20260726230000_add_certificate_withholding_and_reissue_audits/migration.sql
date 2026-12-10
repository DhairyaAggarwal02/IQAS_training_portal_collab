ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'CERTIFICATE_REISSUED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'CERTIFICATE_WITHHELD';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'CERTIFICATE_RELEASED';

ALTER TABLE "Application"
ADD COLUMN "certificateWithheld" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "certificateWithheldReason" TEXT,
ADD COLUMN "certificateWithheldAt" TIMESTAMP(3),
ADD COLUMN "certificateWithheldById" INTEGER;

CREATE INDEX "Application_certificateWithheldById_idx"
ON "Application"("certificateWithheldById");

ALTER TABLE "Application"
ADD CONSTRAINT "Application_certificateWithheldById_fkey"
FOREIGN KEY ("certificateWithheldById") REFERENCES "User"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
