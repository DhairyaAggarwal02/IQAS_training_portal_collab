CREATE TABLE "AuthStepChallenge" (
  "tokenHash" TEXT NOT NULL PRIMARY KEY,
  "userId" INTEGER NOT NULL,
  "purpose" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "usedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "AuthStepChallenge_userId_usedAt_idx" ON "AuthStepChallenge"("userId", "usedAt");
CREATE INDEX "AuthStepChallenge_expiresAt_idx" ON "AuthStepChallenge"("expiresAt");
ALTER TABLE "AuthStepChallenge" ADD CONSTRAINT "AuthStepChallenge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
