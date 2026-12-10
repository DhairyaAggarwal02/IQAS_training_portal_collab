# Admin-managed participant accounts

## Staff workflow

In **People & Accounts**, select **Create managed account**, or open an existing
participant's profile and select **Set up admin management**. Record the real
email, primary contact, reason and authorisation (who agreed, when and how).
Creation and conversion requests require a fresh authenticator code. Existing
self-managed accounts are not converted immediately: a different Super Admin must
open the same management page, independently verify the owner's authorisation,
record evidence and approve using fresh TOTP within 24 hours. Until approval the
owner keeps access. The requester cannot approve their own request. See
[security hardening](SECURITY_HARDENING.md) for release requirements.

An account can be an individual or organisation. Management is not an access
role: trainer, administrator and super-administrator accounts cannot be managed.
The creator becomes the assigned administrator. A Super Admin can reassign it.
Only the assigned administrator and Super Admins can unlock the workspace.

The workspace offers:

- General training registration, organisation member selection, payment proof
  uploads and additional payments, retaining ordinary capacity/deadline checks.
- Existing individual complimentary and late/retrospective registration rules;
  retrospective registration still requires a Super Admin. The existing general
  complimentary service does not support organisation group waivers.
- Organisation member maintenance and contact profile updates.
- Individual assessor/induction account applications, profile change requests,
  category-specific course pre-registration and document uploads, and payments.
  Existing eligibility and profile review queues remain mandatory. Free programme
  courses enroll after pre-registration approval, not immediately on submission.
- Payment and registration status, with links to the existing general training
  workspace for certificates, feedback waivers and other administrative work.

Staff management does not impersonate a participant session. A visible banner
identifies the account and actual administrator. Access requires fresh TOTP,
expires after 15 minutes and is tied to that administrator's current login session.
End it explicitly with **End management**. Expired, revoked, inactive and
reassigned access is checked on the server, not just the screen.

## Payment controls

Both general and programme payment submissions store `submittedByAdminId`.
The uploader cannot approve their own payment through the normal review APIs.
A Super Admin can use **Management & handover → Exceptional payment self-review**
for their own pending uploads, with a reason and another fresh TOTP. This creates
an explicit exception audit entry. Submission itself never marks payment received.

No managed action fabricates feedback answers or completion. Continue using the
existing administrator feedback waiver workflow when appropriate.

## Owner handover

The managing administrator authorises handover from the unlocked workspace.
The owner visits `/account-handover`, verifies their own email using a one-time
code, and explicitly accepts. Staff authorisation lasts 24 hours. The email proof
is single-use, purpose-bound and expires after ten minutes.

Acceptance changes the mode to self-managed, ends all management grants, revokes
existing general and programme sessions and preserves registrations, payments,
members, certificates and audit history. The owner then signs in using email OTP.
Do not ask the owner to share the code with staff. Codes are not copied to staff.

Managed accounts cannot log in through participant OTP before handover. Creating
one does not falsely mark the email verified. Existing verification is preserved
when converting an existing account. New programme accounts created by staff
remain unverified unless the linked email was previously verified.

## Implementation and deployment

- Database migration: `20261110010000_managed_accounts`; also deploy the preceding
  `20261109010000_participant_email_otp` migration if it is not yet applied.
- API: `/api/v1/managed-accounts`; authenticated management uses the opaque
  `X-Managed-Access` header. These responses are not cacheable.
- Management mode, contact, authorisation and assigned administrator are stored
  on `User`; access grants live in `ManagedAccessSession`.
- Backend-only async context attributes delegated payment uploads. Request body
  fields cannot set that context or grant self-review exceptions.
- `MANAGED_ACCOUNT_ACTION` audit events distinguish creation, conversion,
  access, requests, completed actions, reassignment, handover and exceptions.
  Existing workflow audit entries still record payment approvals and waivers.
- Delegated mutations and handover are serialised per account. A request audit
  is persisted before workflow execution; existing workflow transactions remain
  authoritative. If a response is interrupted, refresh the records before retrying.
- No new external service or environment variable is required. Existing TOTP,
  SMTP/background delivery and private document storage are reused.

Before production release, run migrations, rebuild the frontend, and verify an
owner handover email using the production SMTP setup. Local automated checks do
not prove live email delivery.
