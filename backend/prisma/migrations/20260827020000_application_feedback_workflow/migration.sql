ALTER TABLE "Application"
ADD COLUMN "feedbackRequired" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "feedbackWaivedAt" TIMESTAMP(3),
ADD COLUMN "feedbackWaivedById" INTEGER,
ADD COLUMN "feedbackWaiverReason" TEXT;

CREATE INDEX "Application_feedbackWaivedById_idx" ON "Application"("feedbackWaivedById");

ALTER TABLE "Application"
ADD CONSTRAINT "Application_feedbackWaivedById_fkey"
FOREIGN KEY ("feedbackWaivedById") REFERENCES "User"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
