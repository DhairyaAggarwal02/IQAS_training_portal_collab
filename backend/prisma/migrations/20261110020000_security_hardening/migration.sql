CREATE TABLE "ManagedConversionRequest" (
  "id" TEXT NOT NULL,
  "targetId" INTEGER NOT NULL,
  "requestedById" INTEGER NOT NULL,
  "contact" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "consent" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ManagedConversionRequest_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ManagedConversionRequest_targetId_fkey" FOREIGN KEY ("targetId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ManagedConversionRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ManagedConversionRequest_targetId_key" ON "ManagedConversionRequest"("targetId");
