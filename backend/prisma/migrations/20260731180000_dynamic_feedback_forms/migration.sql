CREATE TYPE "FeedbackQuestionType" AS ENUM ('STAR_RATING', 'SINGLE_CHOICE', 'SHORT_PARAGRAPH');

CREATE TABLE "FeedbackTemplate" (
  "id" INTEGER NOT NULL DEFAULT 1,
  "name" TEXT NOT NULL DEFAULT 'Default training feedback',
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FeedbackTemplate_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FeedbackTemplateQuestion" (
  "id" SERIAL NOT NULL,
  "templateId" INTEGER NOT NULL,
  "prompt" TEXT NOT NULL,
  "type" "FeedbackQuestionType" NOT NULL,
  "required" BOOLEAN NOT NULL DEFAULT true,
  "position" INTEGER NOT NULL,
  "options" JSONB,
  CONSTRAINT "FeedbackTemplateQuestion_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TrainingFeedbackForm" (
  "id" SERIAL NOT NULL,
  "trainingId" INTEGER NOT NULL,
  "sourceTemplateVersion" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TrainingFeedbackForm_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TrainingFeedbackQuestion" (
  "id" SERIAL NOT NULL,
  "formId" INTEGER NOT NULL,
  "prompt" TEXT NOT NULL,
  "type" "FeedbackQuestionType" NOT NULL,
  "required" BOOLEAN NOT NULL DEFAULT true,
  "position" INTEGER NOT NULL,
  "options" JSONB,
  CONSTRAINT "TrainingFeedbackQuestion_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TrainingFeedbackSubmission" (
  "id" SERIAL NOT NULL,
  "formId" INTEGER NOT NULL,
  "applicationId" INTEGER NOT NULL,
  "attendeeId" INTEGER NOT NULL,
  "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TrainingFeedbackSubmission_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TrainingFeedbackAnswer" (
  "id" SERIAL NOT NULL,
  "submissionId" INTEGER NOT NULL,
  "questionId" INTEGER NOT NULL,
  "value" JSONB NOT NULL,
  CONSTRAINT "TrainingFeedbackAnswer_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TrainingFeedbackForm_trainingId_key" ON "TrainingFeedbackForm"("trainingId");
CREATE INDEX "FeedbackTemplateQuestion_templateId_position_idx" ON "FeedbackTemplateQuestion"("templateId", "position");
CREATE INDEX "TrainingFeedbackForm_createdAt_idx" ON "TrainingFeedbackForm"("createdAt");
CREATE INDEX "TrainingFeedbackQuestion_formId_position_idx" ON "TrainingFeedbackQuestion"("formId", "position");
CREATE UNIQUE INDEX "TrainingFeedbackSubmission_formId_attendeeId_key" ON "TrainingFeedbackSubmission"("formId", "attendeeId");
CREATE INDEX "TrainingFeedbackSubmission_applicationId_idx" ON "TrainingFeedbackSubmission"("applicationId");
CREATE INDEX "TrainingFeedbackSubmission_submittedAt_idx" ON "TrainingFeedbackSubmission"("submittedAt");
CREATE UNIQUE INDEX "TrainingFeedbackAnswer_submissionId_questionId_key" ON "TrainingFeedbackAnswer"("submissionId", "questionId");
CREATE INDEX "TrainingFeedbackAnswer_questionId_idx" ON "TrainingFeedbackAnswer"("questionId");

ALTER TABLE "FeedbackTemplateQuestion" ADD CONSTRAINT "FeedbackTemplateQuestion_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "FeedbackTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TrainingFeedbackForm" ADD CONSTRAINT "TrainingFeedbackForm_trainingId_fkey" FOREIGN KEY ("trainingId") REFERENCES "Training"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TrainingFeedbackQuestion" ADD CONSTRAINT "TrainingFeedbackQuestion_formId_fkey" FOREIGN KEY ("formId") REFERENCES "TrainingFeedbackForm"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TrainingFeedbackSubmission" ADD CONSTRAINT "TrainingFeedbackSubmission_formId_fkey" FOREIGN KEY ("formId") REFERENCES "TrainingFeedbackForm"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TrainingFeedbackSubmission" ADD CONSTRAINT "TrainingFeedbackSubmission_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TrainingFeedbackSubmission" ADD CONSTRAINT "TrainingFeedbackSubmission_attendeeId_fkey" FOREIGN KEY ("attendeeId") REFERENCES "ApplicationAttendee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TrainingFeedbackAnswer" ADD CONSTRAINT "TrainingFeedbackAnswer_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "TrainingFeedbackSubmission"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TrainingFeedbackAnswer" ADD CONSTRAINT "TrainingFeedbackAnswer_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "TrainingFeedbackQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "FeedbackTemplate" ("id", "name", "version", "createdAt", "updatedAt")
VALUES (1, 'Default training feedback', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
INSERT INTO "FeedbackTemplateQuestion" ("templateId", "prompt", "type", "required", "position", "options") VALUES
  (1, 'How would you rate this training?', 'STAR_RATING', true, 0, NULL),
  (1, 'Tell us about your training experience.', 'SHORT_PARAGRAPH', true, 1, NULL);
