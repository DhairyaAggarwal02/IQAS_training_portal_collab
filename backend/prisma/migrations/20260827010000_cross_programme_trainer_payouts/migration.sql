ALTER TABLE "TrainerPayout" ALTER COLUMN "trainingId" DROP NOT NULL;
ALTER TABLE "TrainerPayout" ADD COLUMN "assessorCourseId" INTEGER;
ALTER TABLE "AssessorCourse" ADD COLUMN "trainerAmount" DECIMAL(10,2);

CREATE UNIQUE INDEX "TrainerPayout_assessorCourseId_key" ON "TrainerPayout"("assessorCourseId");
CREATE INDEX "AssessorCourse_trainerId_idx" ON "AssessorCourse"("trainerId");

ALTER TABLE "TrainerPayout"
ADD CONSTRAINT "TrainerPayout_assessorCourseId_fkey"
FOREIGN KEY ("assessorCourseId") REFERENCES "AssessorCourse"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "TrainerPayout"
ADD CONSTRAINT "TrainerPayout_exactly_one_programme_check"
CHECK (("trainingId" IS NOT NULL AND "assessorCourseId" IS NULL)
    OR ("trainingId" IS NULL AND "assessorCourseId" IS NOT NULL));
