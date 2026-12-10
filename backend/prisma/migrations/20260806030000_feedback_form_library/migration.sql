CREATE TYPE "FeedbackProgrammeType" AS ENUM ('NORMAL_TRAINING', 'ASSESSOR_TRAINING', 'INDUCTION_TRAINING');

CREATE SEQUENCE IF NOT EXISTS "FeedbackTemplate_id_seq";
SELECT setval('"FeedbackTemplate_id_seq"', COALESCE((SELECT MAX("id") FROM "FeedbackTemplate"), 0) + 1, false);
ALTER TABLE "FeedbackTemplate" ALTER COLUMN "id" SET DEFAULT nextval('"FeedbackTemplate_id_seq"');
ALTER SEQUENCE "FeedbackTemplate_id_seq" OWNED BY "FeedbackTemplate"."id";

CREATE TABLE "FeedbackTemplateAssignment" (
  "id" SERIAL NOT NULL,
  "programmeType" "FeedbackProgrammeType" NOT NULL,
  "templateId" INTEGER NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FeedbackTemplateAssignment_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "FeedbackTemplateAssignment_programmeType_key" ON "FeedbackTemplateAssignment"("programmeType");
CREATE INDEX "FeedbackTemplateAssignment_templateId_idx" ON "FeedbackTemplateAssignment"("templateId");
ALTER TABLE "FeedbackTemplateAssignment" ADD CONSTRAINT "FeedbackTemplateAssignment_templateId_fkey"
FOREIGN KEY ("templateId") REFERENCES "FeedbackTemplate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "FeedbackTemplateAssignment" ("programmeType", "templateId", "updatedAt")
SELECT programme_type::"FeedbackProgrammeType", "id", CURRENT_TIMESTAMP
FROM "FeedbackTemplate"
CROSS JOIN (VALUES ('NORMAL_TRAINING'), ('ASSESSOR_TRAINING'), ('INDUCTION_TRAINING')) AS types(programme_type)
ORDER BY "id"
LIMIT 3
ON CONFLICT ("programmeType") DO NOTHING;
