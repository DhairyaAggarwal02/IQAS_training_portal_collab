/*
  Warnings:

  - The values [UPCOMING,COMPLETED] on the enum `TrainingStatus` will be removed. If these variants are still used in the database, this will fail.

*/
-- AlterEnum
BEGIN;
CREATE TYPE "TrainingStatus_new" AS ENUM ('ACTIVE', 'CANCELLED');
ALTER TABLE "Training" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Training" ALTER COLUMN "status" TYPE "TrainingStatus_new" USING ("status"::text::"TrainingStatus_new");
ALTER TYPE "TrainingStatus" RENAME TO "TrainingStatus_old";
ALTER TYPE "TrainingStatus_new" RENAME TO "TrainingStatus";
DROP TYPE "TrainingStatus_old";
ALTER TABLE "Training" ALTER COLUMN "status" SET DEFAULT 'ACTIVE';
COMMIT;

-- DropForeignKey
ALTER TABLE "Training" DROP CONSTRAINT "Training_trainerId_fkey";

-- AlterTable
ALTER TABLE "Training" ALTER COLUMN "trainerId" DROP NOT NULL,
ALTER COLUMN "status" SET DEFAULT 'ACTIVE';

-- AddForeignKey
ALTER TABLE "Training" ADD CONSTRAINT "Training_trainerId_fkey" FOREIGN KEY ("trainerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
