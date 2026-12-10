# Security hardening — 10 November 2026

These are local implementation changes, not a claim that production has been
configured or penetration-tested. Existing OTP and managed-account work is
preserved. No production data has been modified by this task.

## Findings and decisions

1. **Dependency advisories:** refreshed both lockfiles within the existing stack;
   upgraded Multer to 2.5 and Nodemailer to 10.5, Axios to a patched 1.20-or-newer
   version, and constrained the archiver glob dependency to patched minimatch 11.
   This explicit major-version override needs ZIP regression tests whenever
   archiver changes. Do not use forced audit fixes. CI already audits production
   dependencies; a clean audit is not a guarantee of no application vulnerabilities.
2. **Authenticator guessing:** every TOTP credential check, login verification,
   recovery-code check through login, and enrollment verification shares a database
   budget of ten attempts per administrator per 15 minutes. The counter is outside
   the business transaction so rejecting a code cannot roll back the counter.
   Successful attempts also count: conservative throttling rather than a lockout
   reset that could be abused. A new browser/IP/challenge does not reset it.
   Password changes also have an account budget. Exceeding the budget records a
   security warning. Database unavailability fails closed. Existing replay checks
   remain in place. This is a fixed-window limit, not progressive backoff.
3. **Public trainer uploads:** rate-limit invitation routes under a stable key,
   validate the token before multipart parsing, and bound file/field/part sizes.
   A four-upload per-process concurrency bulkhead and request/header deadlines
   supplement the per-file bounds. Edge rate/concurrency limits are still needed
   for distributed attacks; these controls are not DDoS protection by themselves.
4. **Existing-account takeover by staff:** conversion now creates a 24-hour request.
   A different active Super Admin must independently check owner authorisation,
   supply evidence and fresh TOTP, and approve the exact request ID. The requester
   cannot approve their own request, even as Super Admin. Sessions and management
   mode remain unchanged until approval. The approved account is assigned to the
   requester; approval revokes participant sessions, audits the change and queues
   an owner notification. Newly created managed accounts keep the original flow.
   This is a two-person exception process, not cryptographic proof of owner consent.
   If only one Super Admin exists, another administrator can request and that
   Super Admin can independently approve. Do not share administrator identities.
5. **Malicious documents:** user-supplied documents, materials, signed certificates,
   images, payment proofs and resumes are scanned through private ClamAV INSTREAM
   before persistence. Production rejects uploads if scanning is unconfigured,
   unreachable, times out or produces an unrecognised/error result. Infected files
   are rejected. Local development/tests may run without a configured scanner.
   Bytes are not rewritten, preserving external DSC signatures. There is no
   durable quarantine: rejected/unscanned bytes are discarded from bounded memory.
   ClamAV is a defence layer, not proof a file is safe. Existing stored files need
   a separate scan; they are not automatically declared clean by this change.
6. **DSC claims:** retained external signing rather than implementing a certificate
   trust infrastructure. Each exact checksum/revision needs explicit administrator
   attestation that both expected signatures and post-signing integrity were checked
   in a trusted signature viewer. The audit stores actor/time/checksum/revision.
   Issuance checks that attestation, including previously uploaded but unissued
   copies. Such legacy copies must be uploaded/reviewed again. Previously issued
   records are not silently revoked. The portal checks matching, not signature
   cryptography, signer trust chains or revocation. A checkbox cannot detect a
   dishonest reviewer; automated DSC validation would be a separate integration.
7. **OTP disruption:** requesting again preserves the existing unexpired challenge
   instead of invalidating the legitimate owner's code. It also preserves the
   attempt counter, including exhausted challenges until expiry. The response
   remains generic. After expiry a new request can send a fresh code, subject to
   the existing cooldown/hourly limit. Resend during validity intentionally does
   not send a duplicate email; use the existing message. CAPTCHA and rate limits
   remain important: this reduces code-replacement abuse, not all targeted denial
   of login or mailbox compromise/phishing risks.
8. **Queued secrets:** all new email bodies—not only OTPs—use authenticated
   encryption. Reset/invitation links are not persisted as plaintext in new jobs.
   API/worker startup upgrades existing plaintext email jobs using compare-and-swap;
   terminal plaintext jobs are redacted. Completed/terminal jobs already redact
   bodies. Encryption uses the existing JWT-derived delivery key for compatibility;
   rotate JWT_SECRET only after draining/cancelling pending encrypted mail, or
   requeue messages under the new key. Old backups require their original key.
   SMTP requires TLS; recipient addresses use the structured Nodemailer format.
9. **Public certificate PDFs:** public QR verification still returns certificate
   identity/status, but no full-PDF link. The old public file route returns 403.
   Owner/admin authenticated downloads remain. A certificate already downloaded
   or shared elsewhere cannot be recalled by this change.

Additional privacy measures: API responses are non-cacheable; error records use
route templates rather than token-bearing URLs; Sentry request bodies/cookies,
URL and authentication/managed-access headers are stripped. Hosting/access logs
and historical telemetry must be checked separately. Sensitive managed-account
changes appear as security warnings without warning on every ordinary view.

## Required release steps — do not skip

1. Take a verified database **and files** backup before migrations/deployment.
2. Provision a private, maintained ClamAV daemon. Set CLAMAV_HOST and CLAMAV_PORT
   on the backend. Do not publish port 3310. Configure automatic signature updates,
   archive scanning, limits that reject excessive decompression and encrypted or
   unscannable content, and StreamMaxLength >= the largest permitted upload.
   Test a clean file, an approved antivirus test file, scanner downtime and a
   signed PDF. Validate signatures before and after upload/download. Never submit
   real customer documents to a public scanning website. Production upload
   functionality WILL be blocked until the scanner is available.
3. **Migration deployment changed:** npm start no longer migrates. Configure a
   separate release job to run `npm run db:deploy` with MIGRATION_DATABASE_URL.
   Apply all pending migrations, including OTP, managed accounts and
   20261110020000_security_hardening, before starting the updated API. The migration
   credential belongs only to that job; the API and worker use DATABASE_URL with
   a non-owner, non-superuser role and required table/sequence DML privileges.
   Arrange default grants for newly migrated tables. Never grant CREATE ROLE,
   CREATE DATABASE, schema ownership or table ownership to the runtime identity.
4. Run `npm run security:preflight` against the production runtime environment.
   It is read-only and checks secret placeholders/separation, scanner connectivity,
   email/CAPTCHA/HTTPS-origin configuration, database privileges and private storage.
   It does not verify SMTP delivery, scanner signature freshness or backups.
5. Test the actual Vercel → Railway proxy path and direct backend URL. Verify
   spoofed forwarded-IP headers do not bypass limits and independent customers do
   not share one IP bucket. TRUST_PROXY is still deployment-specific; do not assume
   one proxy hop is right without measuring. Apply edge upload/body/concurrency
   restrictions matching the largest legitimate certificate batch, and prevent
   bypass through an unprotected origin if an edge WAF is used.
6. Configure MFA for hosting, GitHub and mailbox access, strong unrelated production
   secrets, separate staging credentials, and a process for staff offboarding.
   Rotate any credentials previously exposed; no actual secrets were rotated here.
7. Existing database-backup automation does NOT by itself back up private uploads.
   Enable monitored database and private-volume backups, an off-host encrypted copy,
   and restore drills. Verify a restored resume, payment proof and signed certificate
   alongside the database. Choose acceptable recovery-point/recovery-time targets.
8. Connect external monitoring/alerts to security warnings, API/worker health,
   upload failures, email failure, disk usage and backup failure. System Health/audit
   records alone do not notify an off-duty administrator. Test delivery to a real
   responsible person. Do not log OTPs or raw recovery/invitation URLs.
9. Agree retention/deletion/access-request procedures with the organisation's
   privacy/legal owner. No arbitrary automatic deletion of financial evidence,
   qualifications or audit records was introduced. OWASP ASVS can guide technical
   verification, but passing tests does not establish legal compliance.

## Remaining independent verification

Test cross-account identifiers and document access for every role on staging;
test compromised-session and expired-grant cases; load-test upload and OTP limits;
perform an independent security assessment. Do not load-test production without a
separate approved plan. Hosting, scanner provisioning, real email, backup restore
and legal/privacy sign-off are external prerequisites, not completed by this patch.
