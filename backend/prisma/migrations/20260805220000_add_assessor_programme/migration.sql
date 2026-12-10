CREATE TYPE "AssessorApplicationType" AS ENUM ('TESTING_CALIBRATION', 'MEDICAL_TESTING', 'PROFICIENCY_TESTING_PROVIDER', 'REFERENCE_MATERIAL_PRODUCER', 'INSPECTION_BODY');
CREATE TYPE "AssessorPathway" AS ENUM ('ASSESSOR_TRAINING', 'INDUCTION');
CREATE TYPE "AssessorApplicationStatus" AS ENUM ('PENDING_REVIEW', 'CHANGES_REQUESTED', 'REJECTED', 'APPROVED', 'COURSE_ASSIGNED', 'PASSED', 'FAILED', 'PROMOTED_TO_ASSESSOR');
CREATE TYPE "AssessorCourseStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'COMPLETED', 'CANCELLED');
CREATE TYPE "AssessorEnrollmentStatus" AS ENUM ('ASSIGNED', 'IN_PROGRESS', 'AWAITING_RESULT', 'PASSED', 'FAILED', 'PROMOTED');

CREATE TABLE "AssessorAccount" (
  "id" SERIAL NOT NULL, "firstName" TEXT NOT NULL, "lastName" TEXT NOT NULL,
  "email" TEXT NOT NULL, "password" TEXT NOT NULL, "phone" TEXT NOT NULL,
  "address" TEXT NOT NULL, "city" TEXT NOT NULL, "state" TEXT NOT NULL,
  "country" TEXT NOT NULL, "postalCode" TEXT NOT NULL, "dateOfBirth" TIMESTAMP(3) NOT NULL,
  "applicationType" "AssessorApplicationType" NOT NULL, "isActive" BOOLEAN NOT NULL DEFAULT true,
  "isAssessor" BOOLEAN NOT NULL DEFAULT false, "promotedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AssessorAccount_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AssessorAccount_email_key" ON "AssessorAccount"("email");
CREATE INDEX "AssessorAccount_isAssessor_isActive_idx" ON "AssessorAccount"("isAssessor", "isActive");
CREATE INDEX "AssessorAccount_applicationType_idx" ON "AssessorAccount"("applicationType");

CREATE TABLE "AssessorApplication" (
  "id" SERIAL NOT NULL, "accountId" INTEGER NOT NULL, "pathway" "AssessorPathway" NOT NULL,
  "status" "AssessorApplicationStatus" NOT NULL DEFAULT 'PENDING_REVIEW', "reviewReason" TEXT,
  "reviewedById" INTEGER, "reviewedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "AssessorApplication_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AssessorApplication_accountId_pathway_key" ON "AssessorApplication"("accountId", "pathway");
CREATE INDEX "AssessorApplication_pathway_status_createdAt_idx" ON "AssessorApplication"("pathway", "status", "createdAt");

CREATE TABLE "AssessorCourse" (
  "id" SERIAL NOT NULL, "pathway" "AssessorPathway" NOT NULL, "title" TEXT NOT NULL,
  "description" TEXT NOT NULL, "startTime" TIMESTAMP(3) NOT NULL, "endTime" TIMESTAMP(3) NOT NULL,
  "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata', "mode" "TrainingMode" NOT NULL,
  "meetingLink" TEXT, "location" TEXT, "capacity" INTEGER NOT NULL, "isFree" BOOLEAN NOT NULL DEFAULT true,
  "status" "AssessorCourseStatus" NOT NULL DEFAULT 'DRAFT', "createdById" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AssessorCourse_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AssessorCourse_pathway_status_startTime_idx" ON "AssessorCourse"("pathway", "status", "startTime");

CREATE TABLE "AssessorEnrollment" (
  "id" SERIAL NOT NULL, "courseId" INTEGER NOT NULL, "accountId" INTEGER NOT NULL,
  "applicationId" INTEGER NOT NULL, "status" "AssessorEnrollmentStatus" NOT NULL DEFAULT 'ASSIGNED',
  "attendanceConfirmed" BOOLEAN NOT NULL DEFAULT false, "resultNotes" TEXT,
  "confirmedById" INTEGER, "confirmedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "AssessorEnrollment_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AssessorEnrollment_courseId_accountId_key" ON "AssessorEnrollment"("courseId", "accountId");
CREATE INDEX "AssessorEnrollment_applicationId_status_idx" ON "AssessorEnrollment"("applicationId", "status");

CREATE TABLE "AssessorAuthSession" (
  "id" TEXT NOT NULL, "accountId" INTEGER NOT NULL, "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3), "revocationReason" TEXT, "ipAddress" TEXT, "userAgent" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AssessorAuthSession_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AssessorAuthSession_accountId_revokedAt_expiresAt_idx" ON "AssessorAuthSession"("accountId", "revokedAt", "expiresAt");

ALTER TABLE "AssessorApplication" ADD CONSTRAINT "AssessorApplication_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "AssessorAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AssessorApplication" ADD CONSTRAINT "AssessorApplication_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AssessorCourse" ADD CONSTRAINT "AssessorCourse_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AssessorEnrollment" ADD CONSTRAINT "AssessorEnrollment_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "AssessorCourse"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AssessorEnrollment" ADD CONSTRAINT "AssessorEnrollment_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "AssessorAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AssessorEnrollment" ADD CONSTRAINT "AssessorEnrollment_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "AssessorApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AssessorEnrollment" ADD CONSTRAINT "AssessorEnrollment_confirmedById_fkey" FOREIGN KEY ("confirmedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AssessorAuthSession" ADD CONSTRAINT "AssessorAuthSession_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "AssessorAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;
