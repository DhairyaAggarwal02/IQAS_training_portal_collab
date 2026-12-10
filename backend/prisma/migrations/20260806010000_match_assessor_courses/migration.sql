ALTER TABLE "AssessorCourse" ADD COLUMN "applicationType" "AssessorApplicationType";
ALTER TABLE "AssessorCourse" ADD COLUMN "registrationDeadline" TIMESTAMP(3);
ALTER TABLE "AssessorCourse" ADD COLUMN "imageUrl" TEXT;
ALTER TABLE "AssessorCourse" ADD COLUMN "trainerId" INTEGER;

UPDATE "AssessorCourse"
SET "applicationType" = 'TESTING_CALIBRATION',
    "registrationDeadline" = "startTime" - INTERVAL '1 day';

ALTER TABLE "AssessorCourse" ALTER COLUMN "applicationType" SET NOT NULL;
ALTER TABLE "AssessorCourse" ALTER COLUMN "registrationDeadline" SET NOT NULL;

DROP INDEX IF EXISTS "AssessorCourse_pathway_status_startTime_idx";
CREATE INDEX "AssessorCourse_pathway_applicationType_status_startTime_idx"
ON "AssessorCourse"("pathway", "applicationType", "status", "startTime");

ALTER TABLE "AssessorCourse" ADD CONSTRAINT "AssessorCourse_trainerId_fkey"
FOREIGN KEY ("trainerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "AssessorCourseMaterial" (
  "id" SERIAL NOT NULL,
  "courseId" INTEGER NOT NULL,
  "storageKey" TEXT NOT NULL,
  "originalName" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AssessorCourseMaterial_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AssessorCourseMaterial_storageKey_key" ON "AssessorCourseMaterial"("storageKey");
CREATE INDEX "AssessorCourseMaterial_courseId_uploadedAt_idx" ON "AssessorCourseMaterial"("courseId", "uploadedAt");
ALTER TABLE "AssessorCourseMaterial" ADD CONSTRAINT "AssessorCourseMaterial_courseId_fkey"
FOREIGN KEY ("courseId") REFERENCES "AssessorCourse"("id") ON DELETE CASCADE ON UPDATE CASCADE;
