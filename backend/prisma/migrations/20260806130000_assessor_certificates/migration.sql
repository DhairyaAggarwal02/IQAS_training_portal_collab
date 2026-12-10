CREATE TYPE "AssessorCertificateType" AS ENUM ('ASSESSOR_PASSED','PARTICIPATION','INDUCTION_INTERNAL');
CREATE TYPE "AssessorCertificateStatus" AS ENUM ('GENERATED','SIGNED_UPLOADED','ISSUED');
ALTER TABLE "AssessorAccount" ADD COLUMN "certificateName" TEXT;
UPDATE "AssessorAccount" SET "certificateName" = TRIM("firstName" || ' ' || "lastName");
ALTER TABLE "AssessorAccount" ALTER COLUMN "certificateName" SET NOT NULL;
ALTER TABLE "AssessorCourse" ADD COLUMN "certificateDetails" JSONB,
 ADD COLUMN "certificateApprovedAt" TIMESTAMP(3),
 ADD COLUMN "certificateApprovedById" INTEGER;
CREATE TABLE "AssessorCertificate" (
 "id" SERIAL PRIMARY KEY, "enrollmentId" INTEGER NOT NULL UNIQUE, "certificateNumber" TEXT NOT NULL UNIQUE,
 "type" "AssessorCertificateType" NOT NULL, "status" "AssessorCertificateStatus" NOT NULL DEFAULT 'GENERATED',
 "verificationTokenHash" TEXT NOT NULL UNIQUE, "printSnapshot" JSONB NOT NULL, "revision" INTEGER NOT NULL DEFAULT 1, "unsignedStorageKey" TEXT NOT NULL, "signedStorageKey" TEXT,
 "signedFileName" TEXT, "signedChecksum" TEXT, "generatedById" INTEGER NOT NULL, "uploadedById" INTEGER,
 "uploadedAt" TIMESTAMP(3), "issuedById" INTEGER, "issuedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "AssessorCertificate_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "AssessorEnrollment"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "AssessorCertificate_generatedById_fkey" FOREIGN KEY ("generatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 CONSTRAINT "AssessorCertificate_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
 CONSTRAINT "AssessorCertificate_issuedById_fkey" FOREIGN KEY ("issuedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
ALTER TABLE "AssessorCourse" ADD CONSTRAINT "AssessorCourse_certificateApprovedById_fkey" FOREIGN KEY ("certificateApprovedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "AssessorCertificate_status_type_idx" ON "AssessorCertificate"("status","type");
