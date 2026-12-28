# Invitation email

Owner-created and reissued invitations use SMTP under BR-21. The email names
its verified Studio and roles, explains account setup, and includes an **Accept
Invitation** button, the stored expiry and a plain-text link fallback. Customer,
Staff and Trainer each have their own welcome copy; multiple roles are combined
in one email. Both formats include an Open StudioFlow application link derived
from the same configured application origin. Existing Studio Calendar by
PROSPERA branding is retained.

## Server environment

Configure these variables in the deployed Vercel project and relevant deployment
scopes, then deploy the code. Local ignored environment files are not uploaded.

- `SMTP_HOST`: SMTP hostname.
- `SMTP_PORT`: `465` for implicit TLS; other ports require STARTTLS.
- `SMTP_USER`: authenticated sender email address.
- `SMTP_PASSWORD`: sender's app password. Never use a `NEXT_PUBLIC_` prefix.
- `APP_URL`: stable public HTTPS URL for the intended environment. If omitted on
  Vercel, the deployment URL is used. Local development defaults to localhost:3000;
  set `APP_URL` explicitly when using a different port or sharing real invitations.

Invitation recipients come from the verified studio Invitation, not
`CONTACT_TO_EMAIL`. That contact-form setting does not receive invitation copies.

Provider: the existing **Nodemailer SMTP transport**, using whichever SMTP account
the operator configures (previously verified with Gmail). No paid provider,
additional service, new dependency or Firebase email extension is introduced.
For Gmail, the account must allow SMTP authentication with an app password.
The sender must be authorized by the configured server. Keep credentials server-only;
set a stable `APP_URL` for each environment before sending real invitations.
No environment files or credential values were inspected or changed in this slice.

## Sending and recovery

SMTP acceptance is shown as submitted, not inbox delivery. The send runs after
the Invitation commit; email failure never activates access or rolls back the
Invitation. The copyable link remains available when sending is unconfirmed.
Owner reissue creates a replacement token and emails it, invalidating the earlier
link. There is no automatic retry. Delivery attempts and outcomes are recorded
under the verified Studio without passwords, raw tokens or provider error dumps.

Sending rechecks current Owner Membership and active Studio in the claim
transaction. Each token generation permits one SMTP attempt. Receipt replay,
concurrent requests and repeated send calls do not automatically retry uncertain
delivery. Missing/invalid SMTP configuration also records an unconfirmed attempt.
Reissue resets delivery state on the same Invitation; the old attempt retains its
own audit result but cannot overwrite the replacement's state. SMTP success means
the intended recipient was accepted by the server. If final status persistence
fails, submission remains unconfirmed; there is no claim of inbox delivery.

Security and expiry policy remain BR-21. Raw tokens are used only to construct
the existing acceptance link and authorized copy/share result; neither tokens nor
full acceptance URLs enter Firestore delivery metadata or audit records. Existing
acceptance still verifies the signed-in email and current token/expiry. No changes
to Membership activation, role authority or commercial usage are included.

## Verification — 4 December 2026

Automated verification uses mocked SMTP and local demo Firestore only. No live
mail was sent, no deployment was made and no production data was modified.
Passed: 37 template/SMTP/action/invitation-rule tests, 5 local Firestore emulator
creation/resend/concurrency tests, 4 quota-guard regression tests and 2 Firestore
policy checks (**48 total**). Full
`npm run lint`, `npm run typecheck` and `npm run build` passed locally.
Real inbox placement and provider acceptance with the deployment's credentials
remain an operator check after environment configuration.

Historical check: Gmail SMTP connection and authentication were verified on
2026-11-23 without sending an email; that earlier task did not rerun lint/build.

## Live testing verification — 8 December 2026

The user authorized real invitation emails to their controlled Gmail inbox.
Unique Customer, Staff and Trainer plus-address aliases were used in the
isolated testing Studio `invitation-verification-8513d275`. Both Firebase
configuration and the public application's browser configuration were checked
against testing project `bookingsystem-27cdc` before any fixture writes.

- Six real SMTP submissions were accepted: initial invitation and resend for
  each role. All submission outcomes were recorded on the testing invitations
  and their audit events. Inbox placement still requires recipient confirmation.
- Every original link opened account setup, and became unavailable after resend.
  Wrong-email acceptance was rejected. Resend retained one Invitation per account.
- Firebase account setup, application session creation and the application's
  actual acceptance form succeeded for all three roles. Each Invitation became
  accepted by its registered identity with the correct active Membership and
  matching membership index. Subsequent normal password sign-in routed Customer
  to `/customer`, Staff to `/studio`, and Trainer to `/trainer`.
- Initial HTTP assertions expected standalone redirects. Durable test records
  confirmed acceptance had succeeded; the harness was corrected to handle Next.js
  streamed redirects. Existing-run inspection completed all three live tests
  without resending email. Only these newly generated test accounts received
  fresh random test passwords during sign-in verification.
- The local regression run passed 45 tests, including new email-bound acceptance,
  invalidated-token, resend and one-time commercial-membership-count checks for
  all three roles. Three final live verification tests passed. Scoped ESLint and
  TypeScript checks were also run; application routes and product code were not
  changed by this verification task.

The test Studio, accounts and audit evidence remain in the **testing** project
for inspection. No existing studios/accounts, production data, hosting settings
or deployments were modified. Passwords, session cookies and raw invitation
tokens are omitted from the local verification result.

`tests/invitation-email.testing.test.ts` is skipped by default. A deliberate live
run requires `STUDIOFLOW_INVITATION_LIVE_TEST=testing-only` and an explicit
`INVITATION_TEST_RECIPIENT` Gmail inbox; it fails closed on another Firebase
project, credential project or application origin. Each fresh run creates a
new isolated testing fixture and sends six messages. Set
`STUDIOFLOW_INVITATION_VERIFY_RUN` to an existing run identifier to inspect its
recorded delivery/acceptance and test password sign-in without sending more mail.
