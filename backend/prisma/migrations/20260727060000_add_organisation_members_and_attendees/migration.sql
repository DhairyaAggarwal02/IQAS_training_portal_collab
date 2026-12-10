ALTER TABLE "Application"
ADD COLUMN "seatCount" INTEGER NOT NULL DEFAULT 1;

CREATE TABLE "OrganizationMember" (
  "id" SERIAL NOT NULL,
  "organizationUserId" INTEGER NOT NULL,
  "fullName" TEXT NOT NULL,
  "certificateDisplayName" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "OrganizationMember_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ApplicationAttendee" (
  "id" SERIAL NOT NULL,
  "applicationId" INTEGER NOT NULL,
  "organizationMemberId" INTEGER,
  "fullName" TEXT NOT NULL,
  "certificateDisplayName" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ApplicationAttendee_pkey" PRIMARY KEY ("id")
);

INSERT INTO "ApplicationAttendee" (
  "applicationId", "fullName", "certificateDisplayName"
)
SELECT a."id", CONCAT(u."firstName", ' ', u."lastName"), u."certificateDisplayName"
FROM "Application" a
JOIN "User" u ON u."id" = a."userId";

CREATE INDEX "OrganizationMember_organizationUserId_isActive_idx"
ON "OrganizationMember"("organizationUserId", "isActive");
CREATE UNIQUE INDEX "ApplicationAttendee_applicationId_organizationMemberId_key"
ON "ApplicationAttendee"("applicationId", "organizationMemberId");
CREATE INDEX "ApplicationAttendee_applicationId_idx" ON "ApplicationAttendee"("applicationId");
CREATE INDEX "ApplicationAttendee_organizationMemberId_idx" ON "ApplicationAttendee"("organizationMemberId");

ALTER TABLE "OrganizationMember"
ADD CONSTRAINT "OrganizationMember_organizationUserId_fkey"
FOREIGN KEY ("organizationUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ApplicationAttendee"
ADD CONSTRAINT "ApplicationAttendee_applicationId_fkey"
FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ApplicationAttendee"
ADD CONSTRAINT "ApplicationAttendee_organizationMemberId_fkey"
FOREIGN KEY ("organizationMemberId") REFERENCES "OrganizationMember"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
