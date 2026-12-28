# Studio WhatsApp

## Live Owner master revocation/restoration verified — 9 December 2026

The user-requested master Off/On check used Sheetal's authenticated Studio Owner
through the deployed settings PATCH endpoint. The master changed to Off at
settings revision 2 while platform access and individual switches stayed On.
The Owner retained editing access, independently of effective message sending.
Normal customer pause/resume actions created jobs
`b2646ef2386e527145db744921081b7439c37770a3691985875e39ed557661bf`
and `58b201b0e95a3600fae34a350fff99e009a6efea94f9f969326ca15328523e27`.
Both automatically became `skipped/switch_off`, with no provider message ID or
outgoing conversation. No manual worker or sender was invoked.

The Owner restored master On at revision 3. Saved trigger preferences and the
Super Admin grant remain unchanged; terminal skipped jobs are not replayed.
Ruchita is active again with 15 available/one reserved session, unchanged
effective validity and credit ledger, and her previous confirmed booking intact.
The temporary session was removed. Private before/after and audited evidence is
under ignored `.vercel/sheetal-whatsapp-master-toggle-*` and
`.vercel/sheetal-master-*`. Testing only; scheduler and production unchanged.

## Live platform revocation and restoration verified — 9 December 2026

The user-requested Off/On test used the deployed `whatsappAutomationAccessAction`
under the authenticated active Super Admin. Sheetal access changed from revision
1/On to revision 2/Off. The Owner's settings response reported no access/editing,
and a normal attempted Owner switch mutation returned 403. Existing switches,
including the master and pause/resume flags, remained On but ineffective.

Normal deployed customer pause and resume actions on Ruchita's current testing
membership created notification jobs
`ca0dd3e6a6ab4c67a2ec12245efb983b61f25c421af553373f893c3cad96c300`
and `7a2cdae31fba0d6b1b0c00db6e67cac52ec368ac2d31864c32f369d4d142dc4f`.
Both were automatically skipped with `platform_access_disabled`; neither has a
provider message ID or outgoing conversation. No manual worker or sender was
invoked. The normal platform action then restored revision 3/On, with Owner
editing enabled and all preferences preserved. Skipped jobs remain terminal,
so restoring access does not replay these blocked messages.

Ruchita is active again with 15 available/one reserved session. Same-day
pause/resume preserved effective validity, credit ledger and her existing
confirmed waitlist-promoted booking. The temporary session was removed. Private
before/after/job evidence is under ignored `.vercel/sheetal-whatsapp-access-toggle-*`
and `.vercel/sheetal-access-*`. Testing only; scheduler and production unchanged.

## Per-Studio platform automation access — 9 December 2026

BR-22 access controls are deployed on the protected
[testing app](https://studioflow-615s-7hnrp77ex-ruchitagodses-projects.vercel.app/super-admin),
deployment `dpl_8CLcMUH2pfS9xBkC3V9hzk2ACggi`. Super Admin management cards
expose the access switch; Studio Owners see locked controls without access.
Sheetal was explicitly granted access through the current active Super Admin
service. Its existing master/trigger preferences are preserved; other testing
Studios have no grant. Main production and production Firebase are unchanged.

Storage: `studios/{studioId}.whatsappAutomationAccess` contains `enabled`,
`revision`, `enabledSinceMs`, `updatedAt` and `updatedBy`. Missing metadata denies
access. `platformWhatsAppAccessOperations/{requestId}` stores the request identity;
platform and tenant audit records retain before/after state. The transaction
rechecks current platform authority. Owner switch changes check current access
inside their existing tenant authority transaction. Workers check access during
claim and again before provider submission; reminder/expiry sweeps also check it.
Manual inbox messages and festival campaigns retain their own authority paths.

Validation: 33 affected service/UI/route tests and 17 Firestore emulator tests
pass, including every trigger denied without access and revocation after claim.
Lint, TypeScript and production build pass. Hosted checks verified Sheetal's
Super Admin switch On, Owner editing enabled, Staff read-only and rejection of
forged platform fields through the studio API. No WhatsApp message was sent for
this rollout. Private grant/hosted evidence is under ignored
`.vercel/sheetal-whatsapp-access-*`. The daily scheduler keeps `30 3 * * *` and
targets this testing release; no new indexes are required.

## Normal waitlist promotion verified — 9 December 2026

The requested Sheetal test used a separate one-seat Reformer class for
10 December at 15:00 IST, slot `b407183c-11f1-4df4-a129-10a2caf94eb8`, created
through the normal deployed staff action. A temporary customer with an accounted
test membership and no WhatsApp permission booked the seat normally. Ruchita
joined the full slot through `joinWaitlistAction`. Read-only evidence before
cancellation shows an active entry, no notification job and unchanged
16 available/zero reserved sessions.

The temporary customer's normal `cancelBookingAction` opened capacity and
automatically promoted Ruchita's FIFO entry. Her Booking is confirmed and her
membership now has 15 available/one reserved session. Deterministic
`waitlistConfirmations` job
`d1833718d55bf0a5798ce10530957fc7f4bc78d2a35ed3e02e147f6a2ebd6ca4`
automatically reached Meta Accepted as `system:whatsapp-automation`. The user
confirmed receiving the waitlist confirmation. No manual promotion, worker or
sender was invoked; recipient receipt is audited separately from provider
callback evidence.

The temporary customer is deactivated with shared membership usage accounting,
Auth access disabled and the local session removed. Its cancelled booking and
ledger history remain intact. Ruchita's promoted booking is retained. Testing
Firebase only; existing class capacities and bookings were untouched. Private
evidence is under ignored `.vercel/sheetal-waitlist-*`.

## Normal customer pause/resume verified — 9 December 2026

The user approved replacing Ruchita's fixed-day test membership with Sheetal's
existing two-month, 16-session plan because BR-10 does not permit fixed-day
pauses. Normal deployed staff cancellation/renewal actions created subscription
`5735c4d5-2c48-4328-adfd-8bbc765d4f99`, without payment. Normal deployed customer
`requestOwnPauseAction` paused it for one day. Its automatic `membershipPauses`
job `6bbae29e6b0eee443520d85d913d0e135b869076d48894af419e512036fec0e8`
reached Meta Accepted before the normal customer `requestOwnResumeAction` ran.
The automatic `membershipResumptions` job
`3783ffdcb7fda9993bb7898e702564ec506c48a3a743731d66a34eecddbb4d48`
also reached Accepted. Both dispatch actors are `system:whatsapp-automation`;
no manual worker or sender was invoked. The user confirmed receiving both
messages. Receipt confirmations are audited separately from provider callbacks,
which were not reported at the check.

The membership is active again with 16 available/zero reserved sessions and
effective expiry 9 February 2027. A same-day resume counts zero actual calendar
pause days and restores effective expiry to historical expiry. Pause/resume
changed neither credits nor ledger entry count; original historical expiry is
unchanged. The temporary session file was removed. Private evidence is under
ignored `.vercel/sheetal-pause-resume-*` and `.vercel/sheetal-pause-phase-result.json`.
The daily scheduler is unchanged and production Firebase was not touched.

## Normal staff renewal trigger received — 9 December 2026

The user explicitly approved closing Ruchita's current test membership before
renewal under BR-09. The normal deployed staff cancellation action closed only
that membership, recording its eight unused sessions as expired history. The
normal staff renewal action then created a new eight-session, 30-day membership
with eight available and zero reserved sessions, valid until 8 January 2027.
No payment or direct database renewal was performed.

Renewal operation/subscription `ed4e58a9-76d3-487a-97a6-230c2f1073f4` has a
committed operation receipt and its deterministic `membershipRenewals` job
`cfaae349ce5145ba3dd874850c4f5869598e095231e7f3e31ba106a8a885669f`
automatically reached Meta Accepted as `system:whatsapp-automation`. No manual
worker or sender was invoked. The user explicitly confirmed receiving the renewal
message, recorded separately from delivery callbacks, which were not reported
at the check.
The temporary local staff session file was removed. Private evidence is under
ignored `.vercel/sheetal-renewal-*`. Testing Firebase only; the normal daily
expiry scheduler remains unchanged.

## Automatic daily expiry scheduler verified — 9 December 2026

The user approved three isolated testing customers/memberships, using their
recipient number with permission scoped to these expiry messages. Their effective
expiry dates were 24 December (15 days), 16 December (7 days) and 10 December
(1 day), in Sheetal's timezone. The existing customer membership was unchanged.

Temporary schedule `0 7 * * *`, deployment
`dpl_CfLnpyXd3bd5cdBz8fkHj4od6hz8`, produced a genuine Vercel scheduled
invocation at 07:17:22 UTC (12:47:22 IST), completing at 07:17:30 UTC. Runtime
invocation `9ba20fb3-17c1-4623-bb9a-f8fb66add099` records
`trigger:vercel_cron`, HTTP 200, seven scanned, three queued, three processed,
zero failures and `complete:true`. Each deterministic 15/7/1-day job reached
Meta Accepted with `system:whatsapp-automation` as its actor. No manual worker
or sender was invoked. The user reported receiving the test batch; that statement
is audited separately from per-message delivery callbacks, which were not yet
reported at the check.

The normal daily `30 3 * * *` schedule is restored in deployment
`dpl_BhJi99jTiTAv76rSjDMyRsyFFf6h` (around 09:00 IST with Hobby's hourly
precision). All three fixture customers are deactivated, their test permissions
withdrawn and Auth access disabled to prevent future test traffic. Subscription
and ledger history is retained. The original membership still has eight available
and zero reserved sessions with its original validity. Private intent, job
results and sanitized runtime evidence are under ignored
`.vercel/sheetal-expiry-*`. No paid upgrade or production Firebase change.

## Actual customer cancellation trigger verified — 9 December 2026

At the user's request, the same booking from the successful confirmation test
was cancelled through deployed `prepareOperationAction`/`cancelBookingAction`
requests under the approved customer session. It was within the free-cancellation
window: Booking status is `cancelled-free`, the original reserved credit was
released, and the testing membership now has eight available sessions and zero
reserved. No payment or additional credit adjustment was made.

The source action automatically created and dispatched its deterministic
`customerCancellationConfirmations` job. Meta accepted it under
`system:whatsapp-automation`, and the user confirmed receiving the cancellation
WhatsApp. No manual sender or worker was invoked. Recipient confirmation is
audited separately from provider callbacks. The temporary session credential was
removed, and private evidence is under ignored
`.vercel/sheetal-cancellation-trigger-result.json`. This cancellation supersedes
the earlier confirmed-booking state described in the preceding test history.

## Actual booking trigger verified — 9 December 2026

The user approved an actual booking test using their existing customer account,
the studio's eight-session testing membership and their provided WhatsApp number.
An operator-audited test allocation was prepared without a payment. The approved
customer session saved v2 permission through the deployed Profile endpoint and
submitted normal `prepareOperationAction`/`createBookingAction` requests for the
9 December Reformer class at 18:00 Studio time.

The Booking became confirmed; available sessions changed from eight to seven
and one session is reserved. Its deterministic booking-confirmation job reached
Accepted with `system:whatsapp-automation` as the dispatch actor. No worker,
manual send API or direct provider-send call was invoked by this test. The user
explicitly confirmed receiving the new booking confirmation. That confirmation
is recorded separately from the provider delivery callback state. The booking
remains confirmed; no cleanup cancellation was requested or performed. Private
intent/session-setup/result artifacts are under ignored
`.vercel/sheetal-booking-trigger-*`; the temporary session credential file was
removed after the test. This verifies the deployed post-completion trigger,
not merely the separately sent connection test.

## Sheetal enabled and test received — 9 December 2026

The user explicitly authorized enabling Sheetal and sending one test to their
provided recipient. The master, all approved action confirmations and daily
expiry switches are On. Timed class reminders remain Off because no frequent
timer is deployed. Settings activation was revisioned and recorded in the
studio audit with the actual operator identity and user-instruction authority.

One durable `auto_temp`/`en` test was submitted and accepted by Meta; the user
confirmed receiving it in the requesting chat. No second send was attempted.
Recipient confirmation is separate from provider callback status, which was not
yet reported at the last check. No standing customer permission or Membership
was created from this one-time test. Automatic customer sends still require
the customer's recorded v2 permission. No such standing permissions were present
in the pre-send check. Source/audit evidence is under the Studio; private intent
and sanitized result artifacts are under ignored `.vercel/sheetal-whatsapp-test*`.
This supersedes the historical Off/no-live-send state below.

## Action messages and daily expiry deployed — 9 December 2026

The current [Sheetal testing app](https://studioflow-615s-qvo74zk5f-ruchitagodses-projects.vercel.app/studio/whatsapp/automations)
is Ready, deployment `dpl_6kgmz7YpwJa6HNvrNhEmDMsnurvq`, on testing Firebase
`bookingsystem-27cdc`. All 42 declared indexes are Ready. The eight approved
action-message groups and daily expiry worker are deployed. Source/runtime
validation includes lint, TypeScript/build and targeted UI, HTTP, dispatch,
renewal, accounting, closure and Firestore emulator tests.

The dedicated Hobby project `studioflow-sheetal-whatsapp-daily` is deployed to
[the daily scheduler](https://studioflow-sheetal-whatsapp-daily.vercel.app),
deployment `dpl_5syMPh9EwvP9ttpuQA3fmPgzoxar`. Vercel confirms its enabled cron
definition `/api/tick`, `30 3 * * *`. Its production secrets forward only to the
current protected testing expiry endpoint. A direct missing-secret request
returned 401; an authorized test call returned 200 with zero scanned/queued/
processed/failed and `complete:true` while Sheetal's switches are Off. Actual
first unattended cron execution is not yet observed; it is due at the next daily
slot, around 09:00 India time, with Hobby's per-hour scheduling precision.

No paid plan upgrade, main production-app promotion, Windows timer or Run now
button was introduced. All controls remain Off by default; customer permission
v2 and selected Owner switches must be enabled before customer sends. No live
WhatsApp message was sent. Meta callback registration and an opted-in recipient
round trip remain separate verification. This current deployment supersedes
the earlier testing URL and scheduler proposals below. Private release evidence
is under ignored `.vercel/whatsapp-*` and `.vercel/whatsapp-daily-*`.

## Testing deployment — 9 December 2026

The BR-22 delivery source is deployed to protected Vercel Preview:
[Sheetal WhatsApp testing](https://studioflow-615s-fl9qmvco2-ruchitagodses-projects.vercel.app/studio/whatsapp).
Deployment `dpl_94yXiSmPBjfyPAVV7obZm8EpCSHb` is Ready and uses testing Firebase
`bookingsystem-27cdc`. All 41 declared indexes are Ready, including the two
WhatsApp delivery indexes. Firebase/WhatsApp credentials were saved to Preview
only; production deployment and production Firebase were not changed. This
supersedes the earlier local-only deployment notes below.

Hosted verification passed: protected login loads, browser chunks use testing
Firebase, anonymous settings/contact requests are denied, a missing worker secret
returns 401, and the configured WhatsApp webhook challenge succeeds. An authorized
worker invocation returned 200 with zero processed and failed jobs. All Sheetal
switches remain Off; no live WhatsApp message was sent.

The user selected a daily Vercel expiry check, with event-driven action
confirmations and no Run now button. Hobby supports this daily cadence without
an upgrade. A dedicated scheduler under ignored
`.vercel/whatsapp-vercel-scheduler/` targets `/api/internal/whatsapp-expiry` using
server-held secrets; its deployment status is recorded below after verification.
It does not promote or change the existing production app. The previous minute
scheduler proposal and Windows task are superseded. See [Vercel cron limits](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing)
and [production cron behavior](https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs).

The Preview's protection-aware Meta callback URL is saved privately in
`.vercel/whatsapp-webhook-callback.txt`; it contains an automation bypass credential
and must not be published or committed. Its challenge is verified; this is not
evidence that the Meta app has been updated to use that URL. Verify provider
callback registration and an explicitly opted-in test recipient before a live
message round trip. Sanitized deployment evidence and private scheduler helpers
are under ignored `.vercel/whatsapp-*`.

The module is `/studio/whatsapp`, under Operations. Owner and Staff use the
studio's own WhatsApp number under BR-23, BR-18 and BR-20. Connection credentials
are operator-managed server configuration; there is no browser credential editor.

## Automation settings

### Action and daily expiry extension

Rule authority is BR-22; approval is in `DECISIONS.md`, 9 December 2026. Owner
controls now include all eight completed-action message groups and expiry
reminders. New controls are default-Off. The customer permission text is version
`studio-whatsapp-v2`; the narrower previous permission must be explicitly
renewed in Profile before any automated message is delivered by this version.

Trusted booking/reservation/lifecycle transactions stage event jobs alongside
their source state and existing operation receipts. No provider request occurs
inside those transactions. `dispatch.ts` uses Next.js `after` only after commit,
and processes bounded event batches. Waitlist promotion, studio closure processing
and fixed-generation acceleration also kick committed event work. Source replay
can accelerate pending work without repeating accepted or Unknown sends. If a
request dies before dispatch, its durable job remains for a daily recovery pass
only while its existing eligibility/expiry allows it; instant delivery is
best-effort, not an external delivery guarantee.

`whatsappAutomationJobs` now records `mode` (`event`, `daily`, `scheduled`).
Booking messages bind to their Booking operation; membership messages bind to
the committed owned Subscription receipt and current lifecycle state. Explicit
pause/resume confirmations include the effective validity saved by the operation.
Expiry work binds Subscription, current effective expiry instant and threshold.
Deploy the added mode/state/dueAtMs index before enabling event dispatch.

GET `/api/internal/whatsapp-expiry` uses the existing strong `CRON_SECRET`.
`expiry-worker.ts` pages fifty active customer Memberships at a time, checks
their current owned active Subscription pointers transactionally, and stages
eligible daily jobs. `settings/whatsappExpirySweep` checkpoints the Studio-local
day and last customer ID. Repeated/concurrent calls deduplicate through the job
identity. Paused Membership subscriptions are skipped; the sweep never changes
lifecycle, credit or ledger records. Time and scan budgets are bounded, with
incomplete work reported as HTTP 503/`complete:false`. This needs monitoring for
large studios; it is not a load guarantee. The endpoint also recovers event work,
and deliberately excludes scheduled class reminders.

The dedicated Vercel scheduler uses `30 3 * * *` (UTC), around 09:00 India time.
Hobby permits an execution within the scheduled hour, so this is not an exact
09:00 guarantee. Customer eligibility and threshold days always use Studio time.
The proxy holds only its invocation secret and the protected testing worker's
credentials; it receives no Firebase or WhatsApp access token. This daily timer
does not provide reliable four-hour class reminders. No paid upgrade or Run now
control is introduced. The source root also declares the daily path for a later
full production release; testing still uses a protected Preview plus dedicated
production scheduler project.

`/studio/whatsapp/automations`, linked from the inbox, implements the BR-22
control slice. Owner can change saved switches; Staff has read-only access.
The page explains BR-22 timing, customer permission and scheduler requirements.

The protected same-origin PATCH and uncached GET endpoint is
`/api/studio/whatsapp/automations`. Trusted services recheck current studio and
Membership authority transactionally. The tenant-owned document
`settings/whatsappAutomation` stores `enabled`, `bookingReminders`,
`waitlistConfirmations`, `classCancellationAlerts`, revision and update metadata.
Missing flags resolve through the shared `automation-settings` module.
`whatsappAutomationOperations/{requestId}` deduplicates changes together with
the settings and immutable audit event. Stale revisions require Refresh;
ambiguous saves also require Refresh before further edits. `enabledSince` records
each switch's latest activation for BR-22 stale-event suppression. Existing On
flags without activation metadata must be turned Off/On before new immediate
alerts can send. The three automation defaults remain Off.

## Automatic booking delivery

Rule authority is BR-22. Shared reservation creation and MOVE stage reminder
jobs, waitlist promotion stages its confirmation, and settled studio closure
stages cancellation alerts alongside the existing in-app/email notice. Their
tenant-owned outbox is `whatsappAutomationJobs/{deterministicHash}`. Provider
submission is never inside a booking/credit transaction.

Customers manage `whatsappContacts/{theirUid}` through Profile and the protected
same-origin `/api/customer/whatsapp` endpoint. `whatsappContactOperations` and
the audit trail preserve idempotent intent and permission evidence. Contacts
are not inferred from Firebase Auth, festival lists or Meta enquiries. Existing
inbound STOP handling writes phone suppression in `festivalRecipients`; booking
permission renewal is timestamped separately so festival suppression survives.

Deploy the `whatsappAutomationJobs` state/dueAtMs and `bookings`
status/slotStartsAt indexes before rollout. Invoke GET
`/api/internal/whatsapp-automations` every minute with the existing
`Authorization: Bearer <CRON_SECRET>` (at least 32 characters).
`vercel.json` includes the production cron; verify hosting supports it and a
300-second function. Local dev requires explicit invocation. The worker visits
only studios in trusted WhatsApp account configuration. Each pass handles at
most twenty due jobs per studio, within its deadline. A rolling fifty-booking
cursor sweep over the next 36 hours seeds eligible pre-rollout reminders;
`settings/whatsappReminderSweep` owns that checkpoint. There is no old immediate
event backfill. Production indexes, cron, deployment and recipient opt-in are
required independently of local source changes.

Claims last two minutes. An expired external-send claim becomes Unknown and is
never resent. Claim and pre-submission transactions independently recheck BR-22
eligibility. A tiny in-flight race with switch/permission changes cannot recall
a request already dispatching. Accepted sends appear in the existing shared
inbox and use signed `whatsappDelivery` callbacks for delivered/read evidence.
Skipped work is recorded with a reason in its outbox/audit. Provider error text
and credentials are never returned or copied into records. This slice has no
automatic resend or manual resend action for uncertain outcomes.

### Flat server account configuration

Alternatively to the account array, set `WHATSAPP_STUDIO_ID` to one trusted
Studio document ID and configure `WHATSAPP_PHONE_NUMBER_ID`,
`WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_APP_SECRET`,
`WHATSAPP_WEBHOOK_VERIFY_TOKEN`, `WHATSAPP_GRAPH_VERSION`,
`WHATSAPP_DISPLAY_NUMBER`, `WHATSAPP_AUTOMATION_TEMPLATE` and
`WHATSAPP_AUTOMATION_LANGUAGE`. The supplied template is `auto_temp`, with two
body parameters (customer name and event message). Its wrapper remains managed
in Meta; see [Meta template reference](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-hsm/).
Flat credentials without a Studio ID never become a global fallback. Duplicate
studio/phone mappings fail configuration validation. `WHATSAPP_OWNERSHIP_SECRET`
is not used by this integration; ownership comes from operator-owned mapping,
not a browser-supplied secret. Secrets must never use `NEXT_PUBLIC_` or enter git.

Sheetal's mapping and supplied credentials were saved only in ignored local
configuration. A read-only Meta lookup verified phone access on 9 December 2026;
its registered name is UJustBe. A direct read of the screenshot's template ID
verified `auto_temp`, language `en`, status APPROVED, category MARKETING and the
supplied two-parameter body. No live message was sent. Verify test-recipient delivery,
signed callbacks, STOP/renewal, switches, scheduler and two-studio isolation
before enabling customer traffic. All automated provider tests use mocks.

## Connection configuration

Add `WHATSAPP_STUDIO_ACCOUNTS` to `.env.local` and the deployment environment as
a JSON array. Use the real Studio document ID, not its name. Example with
placeholders only:

```json
[
  {
    "studioId": "STUDIO_DOCUMENT_ID",
    "phoneNumberId": "META_PHONE_NUMBER_ID",
    "displayNumber": "+91 YOUR_STUDIO_NUMBER",
    "accessToken": "META_ACCESS_TOKEN",
    "appSecret": "META_APP_SECRET",
    "verifyToken": "CHOOSE_A_RANDOM_SECRET_AT_LEAST_16_CHARACTERS",
    "graphVersion": "v23.0",
    "templates": [
      { "name": "YOUR_APPROVED_TEMPLATE", "language": "en", "parameters": 2 }
    ]
  }
]
```

Replace every placeholder. IDs must contain digits and template names must use
lowercase letters, digits or underscores. Set a Graph version supported by your
Meta app; v23.0 preserves the source project's setting rather than selecting a
new version automatically. No ExcelCars credentials or customer data are copied.
Each studio and Meta phone-number ID occurs exactly once. An empty array leaves
the module available in its connection-required state. Restart after env edits.

Register `https://YOUR_DOMAIN/api/webhooks/whatsapp` as the callback in the Meta
app, use the configured verify token, subscribe to messages, and connect the
intended WhatsApp Business Account. Each app signature is validated before
parsing; only its configured phone-number events enter the associated studio.
Accounts can share an app secret when using the same Meta app. Configure an
access token with messaging permission and access to that studio's number.
See [Meta's webhook verification guide](https://whatsapp.github.io/WhatsApp-Nodejs-SDK/api-reference/webhooks/start/).

## Storage and UI

All records live under `studios/{verifiedStudioId}`:

- `whatsappConversations/{hash(phoneNumberId:recipient)}`: summary, unread count,
  latest inbound timestamp and provider-derived anchor.
- `whatsappConversations/{conversationId}/messages/{messageId}`: incoming or
  outgoing text/template details and send status.
- `whatsappOperations/{requestId}`: durable intent fingerprint and actor.
- `whatsappDelivery/{hash(providerMessageId)}`: monotonic callback evidence,
  independent of the send finalization order.
- `auditEvents`: received and outgoing request/outcome audit, excluding content.

Browser Firestore remains denied. Trusted UI operations derive their studio
from the verified session. Webhooks have no user session and derive ownership
from operator configuration after signature verification and active-studio checks.
Summary/history pages load 50 records with cursors. Search and unread filtering
apply to loaded summaries; load more to search additional chats. Timestamps use
the studio timezone. Data loads on entry, Refresh and successful actions.
No timer polling or focus refresh is installed.

The manual inbox supports configured language and positional body text parameters only.
Approved template text remains managed in Meta; saved template name/parameters
are displayed without inventing its static text. Header/button/media template
components and media download/upload/preview are outside this inbox slice. The
separate Festival Creative module supports image-header templates under BR-25;
see `FESTIVALS.md`. Reusable
draft management from ExcelCars is not included in this first module.

## Send guarantees and verification

BR-23 defines the operator confirmation and manual sending scope. A tenant-wide
UUID is reserved with its message and audit before contacting Meta. Same-intent
retries return the recorded status. A crash, timeout, network error or ambiguous
provider result is not automatically resent. Processing/Unknown can require a
manual check in WhatsApp. Acceptance is distinct from Sent/Delivered/Read.
Callbacks can arrive before the send result is stored, and duplicate webhooks
do not increment unread counts. Delivered/Read evidence cannot regress.

Before release, use one test studio and Meta test recipients to check inbound
text, same-event replay, text replies, configured template parameters, delivery
callbacks, refresh, small screens, inactive studio/member denial and a second
studio's isolation. Automated tests mock Meta; they never send real messages.
Live delivery requires keys and a reachable deployment and remains unverified
until those are provided. No database migration or index deployment is needed
for these single-field, tenant-rooted queries.
