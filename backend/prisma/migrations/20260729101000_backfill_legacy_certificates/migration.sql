UPDATE "Certificate" c
SET
  "attendeeId" = attendee."id",
  "recipientName" = COALESCE(attendee."certificateDisplayName", u."certificateDisplayName"),
  "trainingTitle" = t."title",
  "trainingStartTime" = t."startTime",
  "trainingEndTime" = t."endTime",
  "trainingTimezone" = t."timezone",
  "status" = 'LEGACY'
FROM "Application" a
JOIN "User" u ON u."id" = a."userId"
JOIN "Training" t ON t."id" = a."trainingId"
LEFT JOIN LATERAL (
  SELECT aa."id", aa."certificateDisplayName"
  FROM "ApplicationAttendee" aa
  WHERE aa."applicationId" = a."id"
  ORDER BY aa."id"
  LIMIT 1
) attendee ON true
WHERE c."applicationId" = a."id" AND c."storageKey" IS NULL;
