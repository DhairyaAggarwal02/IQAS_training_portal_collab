# Participant sign-in and read-only support

General participants and organisations, assessor participants, induction participants and promoted assessors sign in using an email code. Trainer passwords and administrator/super-administrator passwords plus TOTP remain required. An OTP-authenticated participant session cannot switch into trainer or administrator access.

Registration verifies email first. A ten-minute, single-use proof binds the registration to that email. Existing linked trainer credentials are preserved. Password columns remain for compatibility and shared identities; new participant-only accounts receive an unknown random credential, never a participant-chosen password. Participant password login and password-change routes are disabled. Trainer/admin password recovery still works.

## Codes and email

- Six digits, five-minute expiry, single use, five verification attempts.
- Sixty-second per-email resend cooldown; ten requests per email per hour, plus request-IP limits and Turnstile.
- Requests preserve an existing unexpired code and its attempt budget. During that window the participant should use the existing email; no duplicate is sent. Once expired, a fresh request can create a new code. Responses remain generic and the verification screen accepts the current email/portal challenge.
- Codes are HMAC-protected in the challenge table. Queued message content is AES-GCM encrypted, using a key derived from JWT_SECRET with domain separation. Never copy codes to staff mailboxes or expose them in support tools.
- Keep JWT_SECRET stable and secret across web and worker services. Changing it invalidates proofs/sessions and makes pending encrypted OTP messages unreadable.
- The existing email worker sends through SMTP. Expired/superseded codes are skipped before sending. Completed jobs have their payload redacted using the existing worker policy.
- SMTP accepted means the provider accepted the email, not confirmed inbox delivery. Failed, queued and skipped records are separate states. No inbox-reading access is added.

## Support access

People & Accounts → View Profile → Login assistance & support access.

Admins can inspect recent OTP request/sending statuses, refresh them, and request another code sent only to the participant. No code or authentication proof is returned to staff.

Read-only support requires an active admin session, an enrolled TOTP authenticator, a fresh unused TOTP code, a reason, and an active participant-only target. Trainer/admin/super-admin targets (including accounts holding those roles) are excluded. It opens a separate account/course-status snapshot, not an impersonated participant session. No participant cookie is created or changed. There are no profile-edit, feedback-submit, payment-upload or declaration-accept actions in this view.

Support grants expire after fifteen minutes, are bound to the originating administrator session, and can be ended immediately. Start, view, end and OTP-resend actions are audited. Expired grants cannot read records even if the browser is modified. Normal authorised admin actions remain in the existing admin pages. General-training snapshots show the latest 200 applications.

## Rollout

1. Back up the database and deploy the Prisma migration with the backend and worker code.
2. Ensure SMTP credentials, OUTBOUND_EMAIL_MODE=live, JWT_SECRET, Turnstile and the email worker are correctly configured. Do not enable this on production until a test recipient confirms delivery.
3. Deploy the frontend alongside the backend. Existing participant sessions are revoked by the migration; privileged sessions are retained. No course, payment, certificate or account history is deleted.
4. Test general/organisation, assessor/induction, trainer, admin and super-admin sign-in. Check admin TOTP and an actual SMTP email on the deployed environment.
5. Test support start/end, expiry and audit entries. Never collect a participant's OTP for support.

Local automated tests disable outbound mail. A passing test suite does not verify production SMTP, DNS reputation, inbox placement or the deployed worker configuration.
