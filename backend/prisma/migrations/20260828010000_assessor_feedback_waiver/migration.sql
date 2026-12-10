ALTER TABLE "AssessorEnrollment"
ADD COLUMN "feedbackRequired" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "feedbackWaiverReason" TEXT,
ADD COLUMN "feedbackWaivedById" INTEGER,
ADD COLUMN "feedbackWaivedAt" TIMESTAMP(3);

ALTER TABLE "AssessorEnrollment"
ADD CONSTRAINT "AssessorEnrollment_feedbackWaivedById_fkey"
FOREIGN KEY ("feedbackWaivedById") REFERENCES "User"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "AssessorEnrollment_feedbackRequired_feedbackWaivedAt_idx"
ON "AssessorEnrollment"("feedbackRequired", "feedbackWaivedAt");
