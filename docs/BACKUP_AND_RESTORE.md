# Database and file recovery

A PostgreSQL-only backup cannot recover payment evidence, resumes, materials,
QR images or signed PDFs. Retain the database and runtime files together.

## Create an encrypted recovery bundle

1. Pause portal writes and the background worker in a maintenance window.
2. On the backend host, provide `DATABASE_URL`, `PRIVATE_STORAGE_ROOT`, an existing
   absolute `BACKUP_OUTPUT_DIR` outside runtime storage, and a separate random
   32-byte hex `BACKUP_ENCRYPTION_KEY` from your secret manager. Do not commit keys.
3. Set `BACKUP_MAINTENANCE_CONFIRMED=yes` and run `node scripts/backup-portal.js`
   from the backend folder. The host needs PostgreSQL client tools and `tar`.
4. Resume the portal and worker. Copy the `.iqasbak` file to independent storage.
   Protect it with retention and access controls. Keep the encryption key elsewhere.

The bundle contains a custom PostgreSQL dump, private storage, legacy uploads and
a manifest. It excludes application environment secrets. AES-256-GCM authenticates
the encrypted archive. Temporary plaintext is deleted after completion or failure;
use a host with encrypted disks and sufficient temporary space.

## Restore drill (never start against production)

1. Create an isolated database, file directory and test deployment. Disable outbound
   email. Retrieve the matching encryption key from the secret manager.
2. Run `node scripts/decrypt-backup.js <backup.iqasbak> <new-output.tar.gz>` with
   `BACKUP_ENCRYPTION_KEY` set. Authentication must succeed before proceeding.
3. Inspect archive entries with `tar -tzf`; extract into a new empty directory.
4. Restore `database.dump` using `pg_restore --no-owner --exit-on-error` into the
   isolated database. Do not use `--clean` on an existing production database.
5. Configure that deployment's private storage and legacy uploads to the recovered
   directories. Restore environment secrets separately; run schema migrations.
6. Check login, receipt access, materials, unsigned/signed certificates, QR
   verification and one application per programme. Keep email disabled throughout.
7. Record the date, duration, backup timestamp and result of the drill.

## Hosting configuration still required

The integration suite now creates an encrypted database-and-files bundle,
decrypts it, restores it into a newly created disposable database, compares record
counts and verifies file bytes. This runs in CI as well as locally. It tests the
recovery tooling with test data; it is not a restore of your production backup.

If legacy public uploads live outside `backend/uploads`, set
`BACKUP_LEGACY_UPLOADS_ROOT` to their absolute directory. Private storage nested
inside that directory is excluded from the legacy copy to avoid archiving it twice.

These scripts do not configure Railway backups or schedule downtime automatically.
Enable provider database/volume backups, choose retention and an off-host destination,
and schedule recurring restore drills. A daily backup and a monthly restore drill
are a starting operational policy, not a guarantee of zero data loss. Confirm the
acceptable recovery point and recovery time with the portal owner.
