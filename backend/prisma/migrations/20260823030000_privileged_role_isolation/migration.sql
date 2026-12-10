-- Privileged workspaces are dedicated identities. If any account briefly gained
-- combined access before this policy was introduced, keep only its highest
-- privileged role. Existing sessions with a removed active role fail closed.
UPDATE "User" AS app_user
SET "role" = CASE
  WHEN app_user."role" = 'SUPER_ADMIN' OR EXISTS (
    SELECT 1 FROM "UserRoleGrant" AS grant_row
    WHERE grant_row."userId" = app_user."id" AND grant_row."role" = 'SUPER_ADMIN'
  ) THEN 'SUPER_ADMIN'::"Role"
  ELSE 'ADMIN'::"Role"
END
WHERE app_user."role" IN ('ADMIN', 'SUPER_ADMIN')
   OR EXISTS (
     SELECT 1 FROM "UserRoleGrant" AS grant_row
     WHERE grant_row."userId" = app_user."id" AND grant_row."role" IN ('ADMIN', 'SUPER_ADMIN')
   );

DELETE FROM "UserRoleGrant" AS grant_row
USING "User" AS app_user
WHERE grant_row."userId" = app_user."id"
  AND app_user."role" IN ('ADMIN', 'SUPER_ADMIN')
  AND grant_row."role" <> app_user."role";

INSERT INTO "UserRoleGrant" ("userId", "role")
SELECT app_user."id", app_user."role"
FROM "User" AS app_user
WHERE app_user."role" IN ('ADMIN', 'SUPER_ADMIN')
ON CONFLICT ("userId", "role") DO NOTHING;

UPDATE "AssessorAccount" AS assessor
SET "userId" = NULL,
    "isActive" = FALSE
FROM "User" AS app_user
WHERE assessor."userId" = app_user."id"
  AND app_user."role" IN ('ADMIN', 'SUPER_ADMIN');
