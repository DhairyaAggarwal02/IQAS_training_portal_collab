DELETE FROM "PasskeyCredential"
WHERE "userId" IN (
  SELECT "id"
  FROM "User"
  WHERE "role" IN ('USER', 'TRAINER')
);
