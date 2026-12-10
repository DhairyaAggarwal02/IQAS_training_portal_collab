ALTER TABLE "Application"
ADD COLUMN "paymentWaived" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "paymentWaivedAt" TIMESTAMP(3),
ADD COLUMN "paymentWaivedById" INTEGER;

CREATE INDEX "Application_paymentWaivedById_idx"
ON "Application"("paymentWaivedById");

ALTER TABLE "Application"
ADD CONSTRAINT "Application_paymentWaivedById_fkey"
FOREIGN KEY ("paymentWaivedById") REFERENCES "User"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
