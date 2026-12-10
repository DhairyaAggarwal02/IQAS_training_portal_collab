-- Trainings created before timezone support were interpreted by the
-- administrator's browser in America/Vancouver. Preserve those displayed
-- wall-clock values rather than silently shifting their schedules.
UPDATE "Training"
SET "timezone" = 'America/Vancouver';
