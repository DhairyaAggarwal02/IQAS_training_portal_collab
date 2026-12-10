# Reliability and workflow improvements

## Changes included

- Administrator authentication challenges are stored as hashes, expire, and are
  consumed once. Enrollment cannot replace an already verified authenticator.
  Authenticator and recovery-code consumption is serialized per identity.
- Password changes/resets, role changes, and deactivation revoke linked general
  and assessor sessions and outstanding authentication challenges. Assessor
  authentication also checks the linked identity's active status.
- Temporary database failures return a retryable service error instead of an
  invalid-login response. Protected pages keep their URL and offer retry when
  the initial session check fails because of an outage.
- Workers periodically reclaim stale jobs and renew active leases. Older
  attempts cannot complete, fail or renew a newer worker's job.
- Certificate batches run in the existing worker with confirmation, persisted
  progress and per-record outcomes. General issuance rechecks eligibility;
  assessor generation keeps the unsigned/signed/issuance workflow intact.
  Induction records are not issued to participants. Requests are idempotent;
  validations that fail on one record do not undo other successful records.
- The account directory performs search, filtering and pagination on the server
  (25 accounts per page). Filters/page remain in the URL. Existing list endpoints
  used by selectors retain their response contract; they are not all paginated.
- Assessor overview queries omit detailed payment/document histories until a
  course/profile is opened. Shared scheduling logic replaces a duplicate backend
  implementation. This reduces payloads; it is not full pagination of every
  programme query.
- Individual general-training workspaces use the same combined Applications &
  Payments view as the programme workspace. Existing links remain compatible.
- Unsaved-form navigation protection includes browser Back/Forward and in-app
  navigation. WebP receipt viewing works consistently with accepted uploads.
- Private certificate/document files use a small local-storage boundary with
  opaque keys, restrictive permissions and traversal rejection.
- Tests include authentication replay, linked-session revocation, stale worker
  attempts, certificate batches, directory pagination, service outages, browser
  navigation, and an encrypted database-and-files restore drill.
- Compatible dependency updates remove the upload, email and query-string parser
  vulnerabilities reported by the final production dependency audit.

## Deployment requirements

1. Use Node 22.x, at least 22.13. `.nvmrc`, package engines and CI agree on Node 22.
   Remove any obsolete `RAILPACK_NODE_VERSION=20...` override in the hosting
   dashboard and select Node 22 for both services. No hosting setting is changed
   by this commit.
2. Run pending Prisma migrations before serving the new backend using a separate
   release job (`npm run db:deploy`, with MIGRATION_DATABASE_URL). The normal
   backend start command no longer performs schema changes. Existing TOTP
   credentials remain valid; an in-progress old login must be restarted.
3. Keep the background worker enabled. By default it runs inside the API process.
   A separate worker must use the same database **and the same durable file
   storage**. Pending batches wait when no worker is available.
4. Current files are still local-volume files, not S3 objects. Do not add replicas
   with independent disks. Adopting object storage requires a provider, credentials,
   file migration and replacing local-path delivery with streams/private URLs.
5. Configure scheduled production backups, off-host retention and real restore
   drills using [the recovery procedure](BACKUP_AND_RESTORE.md). These require
   hosting access and a chosen backup destination; they are not configured by code.

Signed-PDF identity/revision checks do not cryptographically validate a DSC. The
existing upload notice remains explicit about that boundary. This release does
not sign PDFs, replace external signing, or add new email notifications.
