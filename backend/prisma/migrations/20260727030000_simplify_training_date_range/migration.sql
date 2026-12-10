-- Training already stores the earliest start, latest end, and shared meeting link.
-- Remove the session-level representation now that a training is one continuous date range.
DROP TABLE "TrainingSession";
