CREATE TABLE "TotpCredential" (
  "id" TEXT NOT NULL,
  "userId" INTEGER NOT NULL,
  "encryptedSecret" TEXT NOT NULL,
  "recoveryCodeHashes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "verifiedAt" TIMESTAMP(3),
  "enrollmentExpiresAt" TIMESTAMP(3),
  "lastUsedStep" BIGINT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TotpCredential_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TotpCredential_userId_key" ON "TotpCredential"("userId");
ALTER TABLE "TotpCredential" ADD CONSTRAINT "TotpCredential_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

DROP TABLE IF EXISTS "WebAuthnChallenge";
DROP TABLE IF EXISTS "PasskeyCredential";
