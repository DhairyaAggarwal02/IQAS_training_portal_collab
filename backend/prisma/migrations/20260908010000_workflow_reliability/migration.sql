ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'ASSESSOR_REVIEWED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'ASSESSOR_RESULT_RECORDED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'ASSESSOR_RETEST_ASSIGNED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'ASSESSOR_CERTIFICATE_PREPARED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'ASSESSOR_CERTIFICATE_UPLOADED';

CREATE TABLE "AssessorPaymentSubmission" (
  "id" SERIAL PRIMARY KEY,
  "preRegistrationId" INTEGER NOT NULL REFERENCES "AssessorCoursePreRegistration"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "currency" "PaymentCurrency" NOT NULL,
  "amount" DECIMAL(10,2) NOT NULL,
  "receivedAmount" DECIMAL(10,2),
  "paymentMethod" "PaymentMethod" NOT NULL,
  "transactionId" TEXT NOT NULL,
  "proofStorageKey" TEXT,
  "proofOriginalName" TEXT,
  "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
  "remarks" TEXT,
  "reviewedById" INTEGER,
  "reviewedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "AssessorPaymentSubmission_preRegistrationId_createdAt_idx" ON "AssessorPaymentSubmission"("preRegistrationId", "createdAt");
CREATE UNIQUE INDEX "AssessorPaymentSubmission_one_pending" ON "AssessorPaymentSubmission"("preRegistrationId") WHERE "status" = 'PENDING';

-- Preserve the available legacy evidence. Earlier overwritten proofs cannot be reconstructed.
INSERT INTO "AssessorPaymentSubmission" ("preRegistrationId", "currency", "amount", "receivedAmount", "paymentMethod", "transactionId", "proofStorageKey", "proofOriginalName", "status", "remarks", "reviewedById", "reviewedAt", "createdAt")
SELECT "id", "paymentCurrency", COALESCE("paymentAmount", 0),
  CASE WHEN "paymentStatus" = 'SUCCESS' THEN "paymentReceived" ELSE NULL END,
  "paymentMethod", COALESCE("transactionId", 'Legacy payment'), "paymentProofStorageKey", "paymentProofOriginalName", "paymentStatus",
  CONCAT('Migrated legacy payment summary. ', COALESCE("paymentRemarks", '')),
  "paymentReviewedById", "paymentReviewedAt", "createdAt"
FROM "AssessorCoursePreRegistration"
WHERE "paymentCurrency" IS NOT NULL AND "paymentMethod" IS NOT NULL AND "paymentStatus" IS NOT NULL;
