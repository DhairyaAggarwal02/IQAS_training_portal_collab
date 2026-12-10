CREATE TYPE "AssessorScheduleType" AS ENUM ('EXACT', 'TO_BE_ANNOUNCED');
CREATE TYPE "AssessorRegistrationStatus" AS ENUM ('OPEN', 'PAUSED', 'CLOSED');

ALTER TABLE "AssessorCourse"
ADD COLUMN "scheduleType" "AssessorScheduleType" NOT NULL DEFAULT 'EXACT',
ADD COLUMN "registrationStatus" "AssessorRegistrationStatus" NOT NULL DEFAULT 'OPEN';

ALTER TABLE "AssessorCourse" ALTER COLUMN "startTime" DROP NOT NULL;
ALTER TABLE "AssessorCourse" ALTER COLUMN "endTime" DROP NOT NULL;
ALTER TABLE "AssessorCourse" ALTER COLUMN "registrationDeadline" DROP NOT NULL;
