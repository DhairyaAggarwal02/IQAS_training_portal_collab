-- Preserve every certificate revision instead of deleting the previously issued file.
ALTER TYPE "AssessorCertificateStatus" ADD VALUE IF NOT EXISTS 'REVOKED';
CREATE TABLE "AssessorCertificateRevision" (
    "id" SERIAL NOT NULL,
    "certificateId" INTEGER NOT NULL,
    "revision" INTEGER NOT NULL,
    "verificationTokenHash" TEXT NOT NULL,
    "printSnapshot" JSONB NOT NULL,
    "unsignedStorageKey" TEXT NOT NULL,
    "signedStorageKey" TEXT,
    "signedFileName" TEXT,
    "signedChecksum" TEXT,
    "status" "AssessorCertificateStatus" NOT NULL,
    "generatedById" INTEGER NOT NULL,
    "uploadedById" INTEGER,
    "uploadedAt" TIMESTAMP(3),
    "issuedById" INTEGER,
    "issuedAt" TIMESTAMP(3),
    "revokedById" INTEGER,
    "revokedAt" TIMESTAMP(3),
    "revocationReason" TEXT,
    "archivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AssessorCertificateRevision_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AssessorCertificateRevision_verificationTokenHash_key" ON "AssessorCertificateRevision"("verificationTokenHash");
CREATE UNIQUE INDEX "AssessorCertificateRevision_certificateId_revision_key" ON "AssessorCertificateRevision"("certificateId", "revision");
CREATE INDEX "AssessorCertificateRevision_certificateId_status_idx" ON "AssessorCertificateRevision"("certificateId", "status");
ALTER TABLE "AssessorCertificateRevision" ADD CONSTRAINT "AssessorCertificateRevision_certificateId_fkey" FOREIGN KEY ("certificateId") REFERENCES "AssessorCertificate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Snapshot feedback forms for assessor and induction course runs.
CREATE TABLE "AssessorCourseFeedbackForm" (
    "id" SERIAL NOT NULL,
    "courseId" INTEGER NOT NULL,
    "sourceTemplateVersion" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AssessorCourseFeedbackForm_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AssessorCourseFeedbackQuestion" (
    "id" SERIAL NOT NULL,
    "formId" INTEGER NOT NULL,
    "prompt" TEXT NOT NULL,
    "type" "FeedbackQuestionType" NOT NULL,
    "required" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL,
    "options" JSONB,
    CONSTRAINT "AssessorCourseFeedbackQuestion_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AssessorCourseFeedbackSubmission" (
    "id" SERIAL NOT NULL,
    "formId" INTEGER NOT NULL,
    "enrollmentId" INTEGER NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AssessorCourseFeedbackSubmission_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AssessorCourseFeedbackAnswer" (
    "id" SERIAL NOT NULL,
    "submissionId" INTEGER NOT NULL,
    "questionId" INTEGER NOT NULL,
    "value" JSONB NOT NULL,
    CONSTRAINT "AssessorCourseFeedbackAnswer_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AssessorCourseFeedbackForm_courseId_key" ON "AssessorCourseFeedbackForm"("courseId");
CREATE INDEX "AssessorCourseFeedbackForm_createdAt_idx" ON "AssessorCourseFeedbackForm"("createdAt");
CREATE INDEX "AssessorCourseFeedbackQuestion_formId_position_idx" ON "AssessorCourseFeedbackQuestion"("formId", "position");
CREATE UNIQUE INDEX "AssessorCourseFeedbackSubmission_enrollmentId_key" ON "AssessorCourseFeedbackSubmission"("enrollmentId");
CREATE INDEX "AssessorCourseFeedbackSubmission_formId_submittedAt_idx" ON "AssessorCourseFeedbackSubmission"("formId", "submittedAt");
CREATE UNIQUE INDEX "AssessorCourseFeedbackAnswer_submissionId_questionId_key" ON "AssessorCourseFeedbackAnswer"("submissionId", "questionId");
CREATE INDEX "AssessorCourseFeedbackAnswer_questionId_idx" ON "AssessorCourseFeedbackAnswer"("questionId");

ALTER TABLE "AssessorCourseFeedbackForm" ADD CONSTRAINT "AssessorCourseFeedbackForm_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "AssessorCourse"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AssessorCourseFeedbackQuestion" ADD CONSTRAINT "AssessorCourseFeedbackQuestion_formId_fkey" FOREIGN KEY ("formId") REFERENCES "AssessorCourseFeedbackForm"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AssessorCourseFeedbackSubmission" ADD CONSTRAINT "AssessorCourseFeedbackSubmission_formId_fkey" FOREIGN KEY ("formId") REFERENCES "AssessorCourseFeedbackForm"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AssessorCourseFeedbackSubmission" ADD CONSTRAINT "AssessorCourseFeedbackSubmission_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "AssessorEnrollment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AssessorCourseFeedbackAnswer" ADD CONSTRAINT "AssessorCourseFeedbackAnswer_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "AssessorCourseFeedbackSubmission"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AssessorCourseFeedbackAnswer" ADD CONSTRAINT "AssessorCourseFeedbackAnswer_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "AssessorCourseFeedbackQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Existing draft course runs become visible under the automatic lifecycle.
UPDATE "AssessorCourse" SET "status" = 'PUBLISHED' WHERE "status" = 'DRAFT';
ALTER TABLE "AssessorCourse" ALTER COLUMN "status" SET DEFAULT 'PUBLISHED';
