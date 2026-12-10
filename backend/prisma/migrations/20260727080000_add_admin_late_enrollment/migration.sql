CREATE TYPE "EnrollmentSource" AS ENUM (
  'STANDARD',
  'COMPLIMENTARY',
  'ADMIN_LATE',
  'SUPER_ADMIN_RETROACTIVE'
);

ALTER TYPE "AuditAction" ADD VALUE 'ADMIN_LATE_ENROLLMENT';
ALTER TYPE "AuditAction" ADD VALUE 'RETROACTIVE_ENROLLMENT';
ALTER TYPE "AuditAction" ADD VALUE 'ATTENDANCE_CONFIRMED';

ALTER TABLE "Application"
ADD COLUMN "enrollmentSource" "EnrollmentSource" NOT NULL DEFAULT 'STANDARD',
ADD COLUMN "enrollmentReason" TEXT,
ADD COLUMN "adminEnrolledAt" TIMESTAMP(3),
ADD COLUMN "adminEnrolledById" INTEGER,
ADD COLUMN "attendanceConfirmed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "attendanceConfirmedAt" TIMESTAMP(3),
ADD COLUMN "attendanceConfirmedById" INTEGER;

UPDATE "Application"
SET "enrollmentSource" = 'COMPLIMENTARY',
    "adminEnrolledAt" = COALESCE("paymentWaivedAt", "appliedAt"),
    "adminEnrolledById" = "paymentWaivedById",
    "enrollmentReason" = COALESCE("remarks", 'Existing complimentary registration')
WHERE "paymentWaived" = true;

CREATE INDEX "Application_adminEnrolledById_idx" ON "Application"("adminEnrolledById");
CREATE INDEX "Application_attendanceConfirmedById_idx" ON "Application"("attendanceConfirmedById");
CREATE INDEX "Application_enrollmentSource_idx" ON "Application"("enrollmentSource");

ALTER TABLE "Application"
ADD CONSTRAINT "Application_adminEnrolledById_fkey"
FOREIGN KEY ("adminEnrolledById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Application"
ADD CONSTRAINT "Application_attendanceConfirmedById_fkey"
FOREIGN KEY ("attendanceConfirmedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
