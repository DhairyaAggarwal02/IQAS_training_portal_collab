CREATE TYPE "AssessorPreRegistrationStatus" AS ENUM (
  'SUBMITTED', 'CHANGES_REQUESTED', 'REJECTED', 'APPROVED',
  'PAYMENT_PENDING', 'PAYMENT_UNDER_REVIEW', 'REGISTERED'
);

ALTER TABLE "AssessorAccount"
ADD COLUMN "applicationTypes" "AssessorApplicationType"[] NOT NULL DEFAULT ARRAY[]::"AssessorApplicationType"[];

UPDATE "AssessorAccount"
SET "applicationTypes" = ARRAY["applicationType"]::"AssessorApplicationType"[];

DROP INDEX IF EXISTS "AssessorAccount_applicationType_idx";
ALTER TABLE "AssessorAccount" DROP COLUMN "applicationType";

CREATE TABLE "AssessorCoursePreRegistration" (
  "id" SERIAL NOT NULL,
  "courseId" INTEGER NOT NULL,
  "accountId" INTEGER NOT NULL,
  "status" "AssessorPreRegistrationStatus" NOT NULL DEFAULT 'SUBMITTED',
  "currentOrganizationName" TEXT NOT NULL,
  "designation" TEXT NOT NULL,
  "expertiseAreas" TEXT[] NOT NULL,
  "relevantExperienceYears" DECIMAL(5,2) NOT NULL,
  "permanentAddress" TEXT NOT NULL,
  "state" TEXT NOT NULL,
  "postalCode" TEXT NOT NULL,
  "qualificationStorageKey" TEXT NOT NULL,
  "qualificationOriginalName" TEXT NOT NULL,
  "qadxStorageKey" TEXT,
  "qadxOriginalName" TEXT,
  "cvStorageKey" TEXT NOT NULL,
  "cvOriginalName" TEXT NOT NULL,
  "reviewReason" TEXT,
  "reviewedById" INTEGER,
  "reviewedAt" TIMESTAMP(3),
  "paymentCurrency" "PaymentCurrency",
  "paymentMethod" "PaymentMethod",
  "gstNumber" TEXT,
  "transactionId" TEXT,
  "paymentProofStorageKey" TEXT,
  "paymentProofOriginalName" TEXT,
  "paymentAmount" DECIMAL(10,2),
  "paymentReceived" DECIMAL(10,2),
  "paymentStatus" "PaymentStatus",
  "paymentRemarks" TEXT,
  "paymentReviewedById" INTEGER,
  "paymentReviewedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AssessorCoursePreRegistration_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AssessorCoursePreRegistration_courseId_accountId_key"
ON "AssessorCoursePreRegistration"("courseId", "accountId");
CREATE INDEX "AssessorCoursePreRegistration_status_createdAt_idx"
ON "AssessorCoursePreRegistration"("status", "createdAt");
CREATE INDEX "AssessorCoursePreRegistration_paymentStatus_updatedAt_idx"
ON "AssessorCoursePreRegistration"("paymentStatus", "updatedAt");

ALTER TABLE "AssessorCoursePreRegistration"
ADD CONSTRAINT "AssessorCoursePreRegistration_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "AssessorCourse"("id") ON DELETE CASCADE ON UPDATE CASCADE,
ADD CONSTRAINT "AssessorCoursePreRegistration_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "AssessorAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE,
ADD CONSTRAINT "AssessorCoursePreRegistration_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
ADD CONSTRAINT "AssessorCoursePreRegistration_paymentReviewedById_fkey" FOREIGN KEY ("paymentReviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "AssessorEnrollment" ADD COLUMN "preRegistrationId" INTEGER;
CREATE UNIQUE INDEX "AssessorEnrollment_preRegistrationId_key" ON "AssessorEnrollment"("preRegistrationId");
ALTER TABLE "AssessorEnrollment"
ADD CONSTRAINT "AssessorEnrollment_preRegistrationId_fkey" FOREIGN KEY ("preRegistrationId") REFERENCES "AssessorCoursePreRegistration"("id") ON DELETE SET NULL ON UPDATE CASCADE;
