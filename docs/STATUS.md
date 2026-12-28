# Product status

## Live Owner master Off/On test passed — 9 December 2026

The normal deployed Studio Owner settings API turned Sheetal's master Off
(settings revision 2), retaining platform access and individual trigger switches.
Ruchita's normal pause/resume actions both completed, while both automatic
notifications were skipped with `switch_off` before provider submission.
The Owner restored the master On (revision 3). All preferences and platform
access are unchanged, and the skipped messages remain unsent.

Ruchita is active with 15 available/one reserved session. Effective validity,
credit ledger and her existing confirmed booking are unchanged. The temporary
session file was removed. No manual worker or sender was invoked; testing only.

## Live Super Admin automation Off/On test passed — 9 December 2026

The user requested revoking Sheetal's access and restoring it after verification.
The normal deployed Super Admin action set access Off (revision 2). The Owner
settings API returned `accessGranted:false` and `canEdit:false`; a real attempted
switch change returned 403. Saved master/trigger preferences remained unchanged.
Ruchita's normal customer pause and resume actions both completed, but their
automatic notification jobs became `skipped/platform_access_disabled`, with no
provider submission or outgoing conversation. No manual worker/sender was used.

The normal Super Admin action restored access On (revision 3); Owner editing is
enabled again. Both blocked jobs remain terminal and unsent. Ruchita is active
with 15 available/one reserved session; validity, credit ledger and the existing
promoted booking are unchanged. The temporary customer session was removed.

## Super Admin WhatsApp automation access implemented — 9 December 2026

The protected testing release now includes per-Studio Super Admin automation
access under BR-22. Grants are default-denied, versioned, idempotent and audited;
platform authority is rechecked transactionally. Owner switch edits require
access, Staff remain read-only, and worker claim/pre-submit plus daily sweeps
enforce the grant. Saved studio preferences are retained on revocation.

Sheetal's grant is On for testing with its existing switches preserved. Hosted
checks confirm the Super Admin switch, Owner editing, Staff denial of editing,
and rejection of forged platform fields. Other testing Studios have no grant.
The testing app is deployment `dpl_8CLcMUH2pfS9xBkC3V9hzk2ACggi`; see
`WHATSAPP.md` for the link and storage/evidence. Main production is unchanged.
All 33 affected unit/UI/route tests and 17 emulator tests pass, as do lint,
TypeScript and build. No test message was sent for this rollout.

## Actual waitlist promotion WhatsApp received — 9 December 2026

A separate one-seat Reformer test class was created through the deployed staff
action for 10 December at 15:00 IST. A temporary customer booked its seat through
the normal customer action. Ruchita then joined the full class's waitlist through
the normal deployed action, retaining 16 available/zero reserved sessions.
Normal cancellation of the temporary customer's booking automatically promoted
Ruchita, confirmed her booking and reserved one existing session. The automatic
waitlist WhatsApp reached Meta Accepted as `system:whatsapp-automation`, and the
user confirmed receiving it. No manual promotion, worker or sender was invoked.

The temporary customer is deactivated and its Auth access disabled; the temporary
session file was removed. Ruchita's promoted booking remains confirmed with
15 available/one reserved session. Recipient confirmation is audited separately
from provider callbacks. Testing Firebase only; existing class slots unchanged.

## Actual pause/resume WhatsApp triggers received — 9 December 2026

Ruchita's fixed-day plan was ineligible for pause under BR-10. The user approved
closing that test membership and renewing onto the existing two-month,
16-session plan. Normal deployed staff actions performed that change, without
payment. Normal deployed customer actions then paused it for one day and resumed
it only after the pause message reached Meta Accepted. Both deterministic
notifications automatically reached Accepted as `system:whatsapp-automation`,
and the user confirmed receiving both. No manual sender or worker was invoked.
Recipient confirmation is audited separately from provider callback evidence.

The membership is active with 16 available/zero reserved sessions, valid until
9 February 2027. The same-day resume used zero calendar pause days; original
validity, session balance and credit ledger are unchanged by pause/resume.
The temporary session file was removed. Testing Firebase only.

## Actual renewal WhatsApp trigger received — 9 December 2026

The user approved closing Ruchita's eight-session testing membership and renewing
the same eight-session, 30-day plan. Normal deployed staff cancellation and
renewal actions completed. The old membership is inactive with its credits
retained as expired ledger history; the new membership has eight available and
zero reserved sessions, valid until 8 January 2027. No payment was charged.
The renewal's deterministic WhatsApp job automatically reached Meta Accepted
under `system:whatsapp-automation`; no manual sender or worker was invoked.
The user confirmed receiving the renewal message; that confirmation is audited
separately from provider delivery callbacks. The temporary local staff session
file was removed.

## Automatic daily expiry WhatsApp test passed — 9 December 2026

The user approved three isolated testing memberships for Sheetal, expiring in
15, 7 and 1 day, and a temporary Vercel Hobby schedule today. The genuine
`vercel_cron` invocation ran at 12:47 IST: seven customers scanned, three jobs
queued, three processed, zero failures and a complete sweep. All three reminder
jobs reached Meta Accepted as `system:whatsapp-automation`. No manual worker or
sender was invoked. The user reported receipt of the test batch; individual
delivery callbacks remain separately tracked and were not reported at the check.

The daily scheduler is restored to `30 3 * * *` (around 09:00 IST, subject to
Hobby's hourly precision). The three test customers are deactivated, their
scoped WhatsApp permissions withdrawn and Auth access disabled. The original
customer membership's validity and eight available/zero reserved credits remain
unchanged. Testing Firebase only; no upgrade or main production-app change.
See `WHATSAPP.md` for invocation and deployment evidence.

## Actual cancellation WhatsApp trigger received — 9 December 2026

The user requested cancellation of the same actual test booking. The normal
deployed customer cancellation action completed as `cancelled-free`, released
the reserved session and restored eight available/zero reserved sessions. Its
WhatsApp job automatically reached Meta Accepted, and the user confirmed receipt.
No manual dispatch or resend was used. Receipt confirmation is audited separately
from provider callbacks; temporary local session credentials were removed.
The test booking is now cancelled, superseding its earlier confirmed state.

## Actual booking WhatsApp trigger received — 9 December 2026

The user-approved testing customer booked the 18:00 Reformer class through the
deployed normal customer booking actions after saving v2 WhatsApp permission.
The Booking is confirmed, with seven available sessions and one reserved from
the approved eight-session test membership; no payment was charged. The source
transaction created its booking-confirmation job, and post-response dispatch
submitted it as `system:whatsapp-automation`. Meta accepted it and the user
confirmed receipt. No manual sender or worker invocation was used for this test.
Provider callback evidence remains separate from recipient confirmation.
See `WHATSAPP.md` and ignored test evidence for the full trace. The booking was
left confirmed; temporary local session credentials were removed.

## Sheetal WhatsApp enabled and test received — 9 December 2026

The user authorized enabling the master, approved action confirmations and daily
expiry reminders, and requested exactly one test to their supplied number.
These controls are now On; timed class reminders remain Off. The settings change
is revisioned and audited with the operator's actual identity. Meta accepted one
approved-template test, and the user explicitly confirmed receipt. Recipient
confirmation is recorded separately from provider callback evidence; no resend
or standing permission was inferred. Customer automation still needs v2 opt-in.
This supersedes earlier default-Off/no-live-message release observations.

## Daily WhatsApp release verified — 9 December 2026

The action/expiry release is Ready at the protected
[Sheetal testing app](https://studioflow-615s-qvo74zk5f-ruchitagodses-projects.vercel.app/studio/whatsapp/automations),
deployment `dpl_6kgmz7YpwJa6HNvrNhEmDMsnurvq`. All 42 testing indexes are Ready.
Vercel Hobby project `studioflow-sheetal-whatsapp-daily` has an enabled
`30 3 * * *` cron, deployment `dpl_5syMPh9EwvP9ttpuQA3fmPgzoxar`. Its authorized
endpoint test passed with 200/zero failures; missing-secret access returns 401.
The first unattended daily run has not yet occurred. No upgrade was made.

All eight action-message groups dispatch after successful source commits; expiry
reminders use the daily 15/7/1-day check under BR-22. Existing class reminders
still require a frequent scheduler. Local build/lint/type and affected service,
UI, HTTP, concurrency, pagination, renewal/accounting/closure emulator checks pass.
All switches remain Off and permission v2 is required. Main production is
unchanged; no live WhatsApp message was sent. See `WHATSAPP.md` for setup,
remaining callback/recipient verification and superseded release history.

## WhatsApp action confirmations and daily expiry — 9 December 2026

BR-22 now includes the approved eight action-message groups and daily expiry
reminders at 15/7/1 Studio-local days. Sources stage durable deterministic jobs;
post-response hooks attempt action sends after commit. The expiry worker pages
current customer Membership pointers and excludes paused/expired/unowned sources.
Settings add default-Off per-event controls. Expanded permission v2 requires
explicit customer confirmation. There is no Run now button or paid upgrade.

Local lint/TypeScript/build and targeted WhatsApp, accounting, studio closure and
renewal regressions pass. Testing release and the dedicated once-daily Vercel
scheduler are being verified; see `WHATSAPP.md` for final deployment evidence.

## Sheetal WhatsApp testing deployment — 9 December 2026

The approved delivery code and Preview-only server credentials are deployed to
`studioflow-615s` testing Preview, deployment `dpl_94yXiSmPBjfyPAVV7obZm8EpCSHb`.
All 41 testing Firebase indexes are Ready. Protected route/authentication,
testing browser configuration and WhatsApp callback challenge checks pass.
The authorized hosted worker returned 200 with zero processed/failed jobs.
Production is unchanged and Sheetal's switches remain Off. No live message was sent.

The user selected Vercel scheduling. A dedicated production scheduler proxy for
the protected testing worker is prepared and its mocked checks pass. The team
is still Hobby, so paid Pro/Enterprise approval is required for the minute timer;
the scheduler is not deployed or active. No plan/billing change was made.
Meta callback registration and a consented test-recipient round
trip remain unverified. See `WHATSAPP.md` for the testing link and private setup
artifacts. This supersedes the local-only release notes below.

## WhatsApp booking delivery — 9 December 2026

BR-22 automatic booking delivery is implemented locally: transactionally staged
jobs for booking/MOVE reminders, waitlist promotions and settled studio
cancellations; secret-authenticated scheduler, bounded upcoming-booking sweep,
current switch/permission/tenant/source checks, claims, Unknown recovery, inbox
history and existing delivery callback integration. Customer Profile now records
explicit WhatsApp permission and supports withdrawal/renewal after STOP.

All switches remain Off by default. Sheetal's credentials are in ignored local
server configuration; read-only Meta phone and approved-template lookups passed. No live messages or
production writes/deployments were performed. Index deployment, production env,
cron and a consented test-recipient round trip
remain release work. See `WHATSAPP.md` for setup and bounds.

Validation includes the production build, lint and TypeScript; provider/HTTP/UI
tests and isolated Firestore emulator coverage verify all three send types,
concurrent claims, switch changes before dispatch, no-permission/STOP rejection,
withdrawal/renewal, existing-booking discovery, deadlines and tenant isolation.
Affected reservation-accounting, closure and waitlist-recovery regressions pass.

## Commercial capacity migration tooling — 8 December 2026

The new emulator-only `scripts/reconcile-commercial-usage.mjs` CLI implements
start/resume/step/status/restart/cancel under BR-26. It requires an explicit local
demo project, studio, run, active platform operator, reason and writer-protocol
confirmation. Production application is hard-disabled before SDK initialization
and rechecked inside the engine. No production data was read or migrated, no real
commercial limits/headroom were assigned, and enforcement remains disabled.

Backfill advances a durable document-ID checkpoint in per-funding-group
transactions. Valid legacy roots adopt the existing live contribution protocol;
attribution, monthly deltas, checkpoint and audit commit together. Retries and
concurrent resumptions do not add another unit. Root financial ownership, MOVE
links, original attribution and marker consistency are checked; uncertain cases
retain review exceptions. Credit/Subscription balances, ledgers, Booking outcomes,
Slot capacity and Incidents are preserved.

All shared live booking and membership count writers now advance independent
transactional revisions in `usage/migrationGuard`. Complete role aggregates repair
membership snapshots and contribution markers. A versioned source-verification
pass precedes absolute month repairs; guard/counter reads fence concurrent live
changes and abandoned transaction attempts. Old pass evidence and exception/audit
history remain retained. Activity invalidates stale review readiness and restarts
verification, so a busy studio may need a quieter final verification interval.

Runs stop at `ready_for_review` or `needs_review`. Neither state publishes complete
coverage, approves migration, changes plan configuration or enables enforcement.
Cancellation preserves counters and metadata and leaves coverage pending. The
production/publication and enforcement release operations remain separate work
requiring explicit owner approval. This updates the earlier verification-only
entry's missing-tool status for local tooling only.

Final local demo-emulator regression: 878 tests passed across 98 files, with one
opt-in live-email file (3 tests) intentionally skipped. All 21 new migration tests
passed (3 CLI/safety tests and 18 integration tests). These cover checkpoint and
concurrent resume, accounting preservation, both live cancellation/MOVE orderings,
SDK callback retries, lost commit responses, membership aggregation beyond 200
records, tenant/authority scope, malformed evidence, marker/counter reconciliation,
stale review readiness, cancellation preservation and hard-disabled production apply.
Lint and production build/TypeScript passed. No real Firebase/SMTP work or deployment
was performed. Detailed commands, fields, writer prerequisites and limits are in
COMMERCIAL_CAPACITY_RELEASE_RUNBOOK.md.

## WhatsApp automation controls — 8 December 2026

The BR-22 settings slice is implemented locally at
`/studio/whatsapp/automations`, linked from the existing inbox. It includes the
master and three event controls, protected persistence, current authority
checks, revision conflicts, idempotent operations and transactional audit.
Event dispatch, timing, consent and live provider verification remain pending;
the UI makes that limitation explicit. See `WHATSAPP.md`.

Validation: lint, TypeScript, the production build and 34 targeted WhatsApp
service, HTTP and UI tests passed. Tests cover default-Off/effective enablement, current authority, tenant
scope, stale edits, retry deduplication, audit atomicity and save recovery.

## Commercial capacity Phase 6 verification — 8 December 2026

Local verification is complete; production migration and rollout remain pending.
Enforcement remains disabled. No real Firebase data, production limits or deployed
enforcement flags were read or changed by this Phase 6 verification.

The initial full isolated demo-emulator regression run passed 834/834 tests across
92 files, including three new rollout tests. Four new browser-harness guard tests
passed separately. After the mobile fix and fail-fast harness refinement, the
targeted commercial rerun passed 23/23 tests in six files. A separate subsequent
service-worker/PWA/harness regression run passed 12/12 tests in three files.
These are distinct runs, not additive unique-test totals or a claim that a full
regression was repeated after every final change. An intermediate focused run
hit SDK-startup timeouts in the harness guard tests; moving environment validation
ahead of SDK loading resolved those failures. Concurrent invitation-test typing
changes briefly failed a TypeScript check; subsequent production-build typing
passed after that independent work was corrected.

Authenticated production-build browser checks used real session-cookie validation
against local Auth/Firestore emulators, without production credentials. Owner
dashboard/detail, Staff card/link exclusion, Staff/Trainer/Customer/platform-only
detail denial, unauthenticated denial, 12-row Owner and 20-row platform history
continuation, exact threshold labels, configured contact and Super Admin template/
assignment previews were verified. Editing a preview reset its review checkbox;
no commercial form was submitted. All 35 documents in the browser fixture's
studio subtree retained the identical evidence hash; enforcement stayed false.

320px and 390px browser inspection found no horizontal overflow, with stacked
labelled meters, visible keyboard focus and touch-friendly contact/pagination
controls. The return link's small hit area was corrected to a minimum 44px with
visible focus. The rebuilt page loaded in native Chrome; a fresh automated DOM
measurement after that change was unavailable when the in-app browser connection
ended. Deployment-specific browser acceptance remains required.

Native Chrome also exposed an asynchronous public-asset service-worker cache
race. The worker now clones a response before returning it, retains the cache task
and tolerates a cache failure while preserving the online response. Regression
coverage verifies delayed cache opening and the existing private-page/API exclusion.
The worker's privacy boundary is unchanged. Browser cache refresh is a staging
acceptance item; the race fix is covered by the automated regression above.

Final lint, standalone TypeScript, production build (including TypeScript) and
tracked diff whitespace checks passed after the fixes. The temporary application,
fixture helper and owned emulators were shut down after evidence collection.

The repeatable emulator-only browser harness, writer inventory and remaining
approval/migration gates are in COMMERCIAL_CAPACITY_RELEASE_RUNBOOK.md. The
resumable migration apply/reconciliation service and audited enforcement rollback
operation do not yet exist. Keep migration status pending and enforcement disabled
until those operations are implemented, verified and explicitly approved.

## Automated invitation email refinement — 4 December 2026

BR-21 invitation emails now include separate Customer/Staff/Trainer welcome copy,
personalized content, the exact Accept Invitation CTA, stored expiry and a
configured application link. Existing SMTP infrastructure and explicit resend
are retained. Delivery claims are transactional per token; failures remain
unconfirmed and old attempts cannot overwrite a resend's status. Creation and
reissue still commit before sending. Acceptance/authentication, Membership roles
and commercial accounting remain unchanged. See `INVITATION_EMAIL.md` for
configuration and verification; no deployment or production-data work is included.

## Commercial capacity Phase 4 — 4 December 2026

Local Super Admin plan management and per-studio Plan & Usage pages now expose
the existing receipt-backed template/assignment services with explicit version
review, override previews and required reasons. Platform-authorized reads reuse
membership snapshots and preserve pending booking coverage, with bounded
chronological monthly history. Empty/error/loading states and responsive,
accessible controls are included. Enforcement remains disabled; platform
aggregates remain deferred; Owner surfaces are outside this Phase 4 change. See
COMMERCIAL_CAPACITY_PLAN.md.

Final Phase 4 local verification: all 831 tests in 91 files passed against the
isolated `demo-studioflow` Firestore emulator, including 26 new Phase 4 tests.
Lint and the production build (including TypeScript) passed. Both new protected
routes redirected unauthenticated production-server requests to login without
rendering private plan controls. Authenticated browser acceptance remains a
rollout check. No deployment, live-data mutation or enforcement enablement was
performed. Phase 4 is stopped for review.

## Commercial capacity Phase 5 — 4 December 2026

The Owner dashboard card and `/studio/usage` detail page are implemented locally
under BR-26 while Phase 4 proceeds independently. The view includes accessible
capacity indicators, recorded monthly history with twelve-row cursor pages,
the approved shared PROSPERA message and an optional server-configured contact.
Staff, Trainer, Customer and platform authority alone cannot read this Owner DTO.
Reads recheck current Membership/Studio authority and never mutate counters,
configuration, migration/enforcement state or audit history. Pending booking
coverage suppresses all partial monthly totals. No upgrade/payment flow is added.

The final isolated local demo-emulator run passed all 10 Phase 5 tests (5 UI/unit,
5 integration). Earlier membership and booking usage regression suites passed
all 31 tests. Initial history-query failures were fixed with an ascending bounded
key scan; a separate shared-port rerun was interrupted by emulator availability.
These failed attempts are not reported as passing full-suite runs.

Lint, TypeScript, production build and diff whitespace checks passed. The final
production build includes the Owner usage route and compatible history query.

Responsive component fixtures were inspected in the browser at 320px, 390px and
1024px: no horizontal overflow, stacked narrow-screen meters, three desktop
columns and a 44px contact target. Authenticated application browser smoke testing
and production rollout remain in Phase 6. Contact setup and implementation details
are in COMMERCIAL_CAPACITY_PLAN.md. No live Firebase data or enforcement changes
were performed.

## Commercial capacity Phase 3 — 4 December 2026

Monthly booking usage now participates in shared reservation creation, MOVE and
terminal settlement under BR-26. New booking paths (including promotion, fixed
allocation and alternatives) meter once; existing credit and attendance effects
remain separate. Historical coverage stays pending until reconciled, and ambiguous
attribution is reported without publishing estimates or blocking legacy settlement.
Enforcement remains disabled. See COMMERCIAL_CAPACITY_PLAN.md for schema, coverage
semantics and the later migration boundary. Usage dashboards remain later phases.

Verification: all 24 new Phase 3 tests passed (5 unit, 19 emulator integration).
The full regression run exercised 760 tests in 80 files: 759 passed and one
existing planned-alternative exclusion test hit a Firestore ABORTED transaction
lock timeout. Its entire alternative-booking suite then passed 32/32 in a fresh
isolated emulator with unchanged source/tests. The full run was not clean and
the isolated rerun is recorded separately. Lint, TypeScript, production build and
diff whitespace checks passed. No deployment, live Firebase data migration or
Phase 4 implementation was performed. Phase 3 is stopped for review.

## Commercial capacity Phase 2 — 4 December 2026

Local customer/trainer usage tracking now participates in invitation acceptance
and membership lifecycle/role transactions under BR-26. New studios seed exact
membership counters; existing studios initialize exact aggregate baselines on
their first membership mutation. Owner-only server reads provide current counts
without write side effects. Commercial enforcement remains disabled and global
pending booking migration is preserved. Booking metering, migration rollout and
usage dashboards remain later phases. See COMMERCIAL_CAPACITY_PLAN.md.

Verification passed: all 736 tests across 78 files in the local Firestore emulator
run, including 4 new membership-usage unit tests and 12 new integration tests.
Lint, TypeScript and the production build passed; the final build/lint also cover
the readable usage-verification error message. No deployment or live Firebase
data changes were performed. Phase 2 is stopped for product-owner review.

## Commercial capacity Phase 1 — 4 December 2026

Local infrastructure adds commercial template validation, explicit studio
snapshots/overrides, platform receipts/audit, optional provisioning selection and
read-only migration dry runs under BR-26/D-COM-01–04. Commercial numbers may remain
unset and onboarding remains available. Enforcement is disabled; live usage
counters, migration writes, dashboards and platform aggregates are not delivered
by this phase. See COMMERCIAL_CAPACITY_PLAN.md for the updated plan and schema.

Final frozen-source verification: `npm run lint` passed, TypeScript passed,
`npm run build` passed, and `npm run test:emulator` passed all 720 tests across
76 files (including 16 new commercial tests). Local demo-emulator fixtures only;
no live Firebase migration, deployment or authenticated browser acceptance was
performed. Phase 1 is stopped for product-owner review.

## Admin Weekly Preview deployed — 30 November 2026

The admin Weekly redesign is deployed to the protected
[studioflow-615s testing Preview](https://studioflow-615s-7e7djxugc-ruchitagodses-projects.vercel.app/studio/fixed-schedules).
Vercel reports deployment `dpl_HY6jeLYTRCcHy7b8hmbbx2aYdxMf` READY. Lint and
TypeScript passed again before deployment; the hosted production build passed.
The implementation's complete emulator validation remains 699 passing tests.

Post-deployment checks confirmed the login form and thirteen browser assets load,
the browser uses `bookingsystem-27cdc` rather than production Firebase, all sixteen
admin Weekly pages and customer Weekly deny requests without application access,
and both fixed worker routes reject unauthenticated requests with no-store.
Uploaded Weekly source hashes match the checked workspace. Existing Vercel sign-in
protection remains enabled and the production deployment is unchanged. The Preview
snapshot omits cron definitions as in previous testing deployments; repository
release cron configuration is preserved. No worker was invoked with its secret,
no SMTP message was sent, and no authenticated booking mutation was performed.
Live authenticated browser acceptance remains outstanding.

## Admin Weekly task pages — 27 November 2026

Weekly Setup remains under Schedule. `/studio/fixed-schedules` is now a summary
dashboard, with separate class lists/details/create/edit, customer-pattern
directory/assignment/detail/edit/requests/history, reservations/customer offers,
exception list/review and dated-session review routes. Legacy query links retain
their customer, session and pagination context through redirects. Shared studio
navigation consistently activates Schedule on these routes.

The UI reuses existing approval, request, schedule-state, materialization and
exception operations. Scheduling, generation, credit and booking policies and
Firestore structures are unchanged. New display reads enforce fresh Owner/Staff
authority in the verified tenant, use bounded pages and quota guards, resolve
date-effective pattern versions and omit worker lease data from client DTOs.
Schedule changes and rejection use native confirmation dialogs. Exception input
changes clear the previous impact preview. List filters/counts identify their
page scope; dashboard counts are independent aggregations. See UI.md and
FWS-01/02/10/11/13/19.

Validation: the full emulator-backed suite passed 699 tests across 73 files.
The normal suite passed 320 tests with 379 emulator-only tests skipped.
TypeScript, repository lint and the production build passed. New coverage checks
tenant separation, current role revocation, direct links, pagination, private
DTO boundaries, legacy redirects, approval payloads and guarded schedule actions.
Mock-data Chrome checks covered the desktop dashboard/directory, 390px and 320px
customer layouts, compact class form and exception list, including sticky and
bottom navigation. Browser automation then stopped because its tool could not
verify the current URL confidently. Remaining browser flows and live authenticated
Firebase UI verification were not completed; automated and emulator tests cover
the affected actions. No deployment or production data changes were made.

## Customer Weekly dashboard redesign — 27 November 2026

The customer Weekly route now separates Overview, Pattern, Requests and Manage
with sticky accessible tabs. Existing trusted request, withdrawal, schedule-state
and alternative-confirmation actions remain in use; scheduling policies and
Firestore structures are unchanged. The overview reads ordinary confirmed
Bookings separately from preferences. Schedule state changes use native modal
confirmation. See UI.md and FWS-01/10/11/17.

Validation: 39 weekly UI/action/route regression tests passed. The production
build, TypeScript and ESLint for changed files passed. Mock-data browser checks
covered 320px/390px mobile layouts, 1280px desktop layout, tab navigation and the
cancellation modal. Authenticated Firebase end-to-end verification was not run.
Follow-up validation is clean: repository-wide lint, TypeScript and production
build passed. The normal suite passed 306 tests, with 373 emulator-only tests
skipped; the complete local emulator run passed all 679 tests across 71 files.
The five lint errors and invitation-email quota-policy failure are fixed.
Invitation email transactions now use the centralized quota guard, WhatsApp
retry intents copy pending state before modification, and invitation state is
declared before its callbacks. The repository source-scan test has an explicit
20-second parsing budget. Waitlist recovery tests use a separate emulator-only
demo database so other suites' durable tasks cannot fill their bounded scan.

## Testing generation enabled for Sheetal - 27 November 2026

The user explicitly authorized enabling automatic generation for testing.
Only Sheetal (`studio_b2837e34-db44-43e1-a06a-76d5aaaee30b`) in testing Firebase
`bookingsystem-27cdc` was enabled. Trusted administrative activation atomically
set the gate, queued both fresh configuration sweeps and created audit event
`2b53b696-7636-41ce-83eb-5a29cea8b61e`. Vaha Fitness was not enabled.

The deployed testing Preview generation endpoint returned HTTP 200: both Series
processed without creating duplicate dated sessions; both customer patterns
processed successfully, creating two ordinary Bookings each for Sam and Ridhi
(four new Bookings total). Read-back confirmed all four occurrence fulfillment
links, eligible membership reservations, completed Studio sweeps and no worker
errors. Normal FWS/BR eligibility and accounting remain unchanged.

No deployment, production flag change, scheduled timer, recovery/email invocation
or provider send was performed. Preview approval mutations retain their existing
immediate dispatch; rolling periodic generation still needs a functioning timer.
Sanitized activation and worker/read-back evidence is stored in ignored
`.vercel/testing-generation-*.json` files.


## Fixed weekly mobile review Preview - 27 November 2026

The user authorized deployment of the staff workflow corrections to testing.
The [protected testing Preview](https://studioflow-615s-7zy6mp12j-ruchitagodses-projects.vercel.app)
is Ready: `dpl_FNo9CSCZRKSibyEhzB3k1dUL9SsT`, project `studioflow-615s`.
All six changed application files match the uploaded source snapshot.
Twenty HTTP response checks confirmed the login form, testing Firebase browser
configuration, unauthenticated workspace redirects and worker 401/no-store
responses. Vercel authentication protection remains active. Production is still
`dpl_4cPM4TPF5CXbWPTHtrG5JwXRiuMm`; no cron definitions were installed, generation
flags changed or emails sent. Mobile acceptance now awaits the user's review.
Sanitized evidence is under ignored `.vercel/mobile-preview-*-verification.json`.

## Fixed weekly staff workflow corrections - 27 November 2026

Local changes add themed Schedule shortcuts, separate Weekly classes, Customer
patterns, Reservations and Exceptions sections, responsive weekly-class cards,
and a searchable customer picker with immediately available names. Customer
list reads no longer resolve every membership; selected approval details remain
fresh and server-authorized. Independent setup reads run concurrently.
Reservation review uses the same form styling, supports paged customer choices,
and explicitly explains generation-off behavior under FWS-03/04. Approval and
booking semantics are unchanged.

Validation: 32 focused UI/action/route regressions (including a separate final
route check) and 20 isolated demo Firestore
emulator tests passed; the production build passed. Changed TypeScript files
pass ESLint. Full lint still
reports five pre-existing errors in team-manager, trainer-manager,
whatsapp-inbox and fixed-foundation tests. Browser visual acceptance remains
pending because the computer-use connection was unavailable. This is a local
change; deployment and testing generation settings were not modified.


## Fixed module UI corrections — 26 November 2026

The corrected [protected testing Preview](https://studioflow-615s-4mfrplpnr-ruchitagodses-projects.vercel.app)
is Ready: `dpl_9n67CnnvZndZDAZrKjzhRTjet4PZ`. Customers have a dedicated Weekly tab
and a full approved-pattern overview; Staff/customer choices, approval revision/
membership loading, field errors, effective dates, schedule controls and mobile
form hierarchy are corrected. Preferences are clearly distinguished from confirmed
Bookings. Audit §7r records the single **199/199 passing** selected regression run,
lint/typecheck/build and deployed protection/environment smoke evidence.

Production remains unchanged, automatic generation was not enabled, no timer or
hosting upgrade occurred, and no email was sent. Real-account/mobile visual
acceptance and the remaining production release gates are still pending.

## Fixed Weekly Schedules — protected testing Preview, 26 November 2026

The user authorized testing index creation, Preview secrets and deployment with
generation off and no hosting upgrade. The protected
[testing Preview](https://studioflow-615s-oaev0qyqs-ruchitagodses-projects.vercel.app)
is Ready: `dpl_G4evXJckbrbU7TfYT6rFYU18xyAw`, project `studioflow-615s`, Firebase
`bookingsystem-27cdc`. All **39 declared testing indexes are Ready**. Five worker/
SMTP variables are sensitive and Preview-only; existing shared Firebase records
were preserved and this deployment uses explicit testing overrides.

HTTP checks verified protection, testing browser configuration, unauthenticated
page redirects and worker 401/no-store responses. SMTP connection authentication
passed locally without sending mail. Production deployment remains
`dpl_4cPM4TPF5CXbWPTHtrG5JwXRiuMm`; no production settings/data/flags were changed.
Both testing Studios remain generation-off. Hobby hosting is unchanged and no
cron definitions were registered. Actual scheduled execution, authenticated mobile
acceptance, representative load, email delivery/failures and hosted rollback remain
pending; no application tests were repeated. Audit §7q owns exact evidence.

## Historical local Slice 6 — 26 November 2026

R-01/02/03 and Slices 1–5 are preserved. Slice 6 is now separately authorized for
local execution wiring, index declarations and readiness evidence. Current result
and exact verification commands are in audit §7o and `IMPLEMENTATION_PLAN.md`;
`FIXED_SCHEDULE_RELEASE_RUNBOOK.md` owns operational checks and rollback.
No Slice 6 deployment, cloud index mutation, provider send or production generation
enablement is performed. Historical development deployment details below are not
evidence that new handlers, indexes or timers are active.

## Development deployment — 4 November 2026

The current capacity corrections are deployed to Vercel **Preview**, project
`studioflow-615s`, at
[the development app](https://studioflow-615s-lby75url2-ruchitagodses-projects.vercel.app).
Deployment `dpl_AzK4uHXRSitJZaLbbSBBCzZGBd82` reached Ready. The testing Firebase
project is `bookingsystem-27cdc`; all 22 required composite indexes were deployed
there and verified Ready through the Firestore Admin API. No production
deployment, domain promotion, Git push or production Firebase mutation occurred.

The remote build passed. HTTP checks verified the login form, testing project ID
in the browser chunks, no production project ID in those chunks, and a streamed
access-denied redirect instead of queue data for an unauthenticated staff read.
The recovery endpoint rejected a missing secret with 401 and returned 200 with
the development secret: zero processed, failed or pending tasks. The prior
269-test emulator suite, lint and TypeScript validation remain the local baseline.
Authenticated browser workflows and realistic load tests are still pending.

Vercel Hobby rejected minute cron definitions even on the initial Preview
attempts. The successful deployment used an isolated source snapshot and a
Preview-only config omitting crons; the repository's release config is unchanged.
Vercel does not execute Preview cron jobs. Recovery was checked through an
authorized manual invocation; unattended development retries need a separately
configured scheduler. The development-only worker secret and deployment helpers
are stored under ignored `.vercel/`, never in source or this document.
Earlier sections below retain their local implementation and pre-deployment
validation history; their application/index deployment notes are superseded for
this development Preview only. Production release requirements remain open.

## Waitlist view completeness correction

The sixth capacity-review fix is implemented locally on 4 November 2026.
Staff queues now have 25-entry active pages instead of stopping at 100. Related
slot/member reads are deduplicated. Search and class filters explicitly apply
to the current page; Next page and First page retain access to later entries,
including sections emptied by class-start closure.

FIFO positions include the full active session queue, using predecessor counts
with document identity as the timestamp tie-breaker. Staff request one count
per session on a page; customers receive only their own status, numeric position
and existing booking link. Customers beyond 100 no longer see position zero.
These are dynamic views; refresh/navigation reflects intervening queue changes.
Aggregation index work still depends on queue size and requires staging measurement.

Tenant-bound cursors retain join time and entry identity. Removal and closure
preserve continuation; recreation with a new join time resets stale cursors.
Current actor/studio checks protect reads and removal. Started-class reads expire
only viewed entries with idempotent join-specific audit, including a customer's
entry beyond the worker's first batch. Promotion, credit and recovery rules are
unchanged under BR-12–14/17. No business-rule or approval-required decision changed.

Validation: lint, TypeScript and the production build passed. All 269 tests in
41 files passed against the isolated local Firestore emulator. Eight new
integration tests and three rendered UI tests cover 165 active entries,
timestamp ties, true later-page positions, removal/closure continuation,
recreated and foreign cursors, role revocation, tenant isolation, reasoned
removal, idempotent expiry audits and empty/paged navigation states.

The existing waitlist composite indexes support this slice; no new index or
backfill is needed. Application deployment, authenticated browser verification,
staging load tests and remaining history bounds remain pending. Earlier slices'
index/worker/scheduler rollout requirements still apply. No production data or
deployed configuration was changed.

## Trainer overlap validation correction

The fifth capacity-review fix is implemented locally on 4 November 2026.
Slot creation and edits query exact intersecting draft/published trainer
intervals instead of loading all trainer history. Creation requests at most one
match; edits request two to exclude their own slot without missing a conflict.
Strict interval bounds preserve adjacent sessions and catch long legacy slots
without assuming a maximum duration. End-first index ordering excludes ended
history; returned-document bounds do not establish constant index scanning or
production latency.

The same transaction validates current studio/actor/trainer access and increments
`scheduleRevision` on the target trainer's existing Membership. Concurrent
placements into an initially empty interval therefore serialize. Existing slot
audits, operation retry behavior, booked-slot restrictions and capacity-opening
waitlist recovery remain intact. No new scheduling policy or identity is added.
User-facing action errors explain overlap, validation and contention without
exposing database internals.

Regression coverage includes 600 historical slots plus 100 closed conflicts,
long cross-midnight intervals, adjacency, concurrent creation/edit/reassignment,
booked-slot guards, operation retries, current authority and tenant separation.
The local emulator runner limits test-file workers to two to avoid shared-emulator
startup contention; simultaneous SDK operations inside race tests remain concurrent.
This is regression testing, not a production load benchmark.
The adjacent-create regression also checks an idempotent request retry after the
local emulator's specific code-3 closed-transaction response under lock contention;
overlap/business rejections still fail that case. Production retry behavior is unchanged.

Validation: lint, TypeScript and the production build passed. All 258 tests in
39 files passed against the isolated local Firestore emulator, including twelve
new overlap integration tests and four scheduling action-feedback tests.

The new `slots` composite index on `trainerUid`/`status`/`endsAt`/`startsAt`
must be deployed and ready before application rollout. Every placement writer,
including older app versions, must adopt the revision protocol. No metadata
backfill is required. Production state and deployed indexes were not changed.
Authenticated browser checks and staging load tests remain pending, along with
remaining history view bounds and prior infrastructure rollout work. Waitlist
view bounds are covered by the later local correction above.

## Attendance roster completeness correction

The fourth capacity-review fix is implemented locally on 4 November 2026.
Attendance queries now filter eligible booking statuses in Firestore before
loading fifty-entry cursor pages. Cancelled/voided history no longer takes the
place of roster entries. Staff and trainer detail pages expose continuation;
the trainer Attendance list links into the same class roster for later pages.
Full-class totals remain independent of page size. Small classes derive totals
from their complete first page without extra aggregation queries. Page search,
status counts and alphabetical sorting are explicitly labelled when paged.

Actor/studio/assignment checks still precede roster reads. Foreign-class or
invalid cursors reset to the first page, and trainer contact-email fields are
omitted. Known access rejections retain the denied state; data-loading failures
use the existing retry boundary. Attendance consumption, correction authority,
immutable ledger and audit behavior remain under BR-07/17.

Validation: lint, TypeScript and the production build passed; all 242 tests in
37 files passed with the isolated local Firestore emulator. Coverage includes
an 85-entry roster following 250 irrelevant bookings, later-page marking and
reasoned correction, no duplicate credit movement, true class totals, cursor
scope, role revocation, tenant separation and rendered navigation/empty states.
A prior waitlist test now verifies eventual completion through the worker rather
than assuming its short immediate pass always finishes under emulator contention.

The existing `bookings` index on `slotId`/`status` supports the query; this slice
adds no new index definition. Application deployment and authenticated browser
smoke testing remain pending, alongside the previous slices' infrastructure
deployment checks. Trainer overlap validation is covered by the later correction
above; waitlist view bounds are covered by the later correction above. Staging
load tests remain open.

## Waitlist recovery correction

The third capacity-review fix is implemented locally on 4 November 2026.
Capacity-opening operations now persist a tenant-owned recovery task with their
source transaction. Post-commit promotion failure no longer changes a completed
cancellation/reschedule/slot edit into an error. A leased, versioned system
worker retries pending tasks; action retries reuse the task without repeating
credit movements. Immediate multi-booking subscription cancellation now reads
all contexts before writing. FIFO progression uses bounded candidate batches,
owned effective-expiry checks and join-specific historical identities.

Lint, TypeScript, the production build and all 232 tests in 35 files passed,
including fifteen new recovery/authority regressions. See `WAITLIST_RECOVERY.md`
for the task model, retry limits and release checks. The new collection-group
index, worker route, strong scheduler secret and minute cron must be deployed
together. No production state or hosting configuration was changed. Historical
events without tasks and authenticated production/browser verification remain
separate operational work. Trainer overlap validation is covered by the later
corrections above; remaining history bounds and staging load tests remain open.

## Trainer schedule capacity correction

The second capacity-review fix is implemented locally on 4 November 2026.
Trainer Home, Classes and Attendance now select the studio-local period and
allowed statuses in Firestore before limiting results. Each list has 25-slot
cursor pages; history is newest first, while day/week/upcoming pages preserve
ascending query order and timestamp ties. Home fetches its current/next
published session independently of the today page. Counts are labelled as
page counts when pagination is needed. Attendance skips redundant roster-count
aggregations and shows a warning when an individual roster cannot load.

Tests cover more than 100 historical/cancelled slots, 65 upcoming classes, a
58-class day, current-session selection outside the first page, history ties,
studio midnight, daylight saving, year boundaries, cursor scope, revoked access,
and tenant separation. The three added trainer/status/time indexes must be
deployed before rollout. Deployment and authenticated browser verification
remain pending. Trainer overlap validation is covered by the later correction above.
The roster-history bound and waitlist recovery are covered by the later local
corrections above.

Validation: lint, TypeScript and the production build passed. The complete
isolated Firestore emulator suite passed all 217 tests across 33 files,
including eleven new trainer capacity/calendar regressions. No production
records or deployed indexes were changed.

## Membership capacity correction

The first capacity-review fix is implemented locally on 4 November 2026.
Membership, credit and pause boards now page customers before resolving their
current subscription; renewals no longer crowd other customers out of a shared
50-record window. Customer names are resolved by tenant-owned reference rather
than a separate truncated selector. Membership history and selected ledgers use
independent cursor pages. Search has bounded sections and explicit continuation.
Tests include 200 customers, 62 subscriptions for one customer, historical
ledgers, timestamp ties, legacy pointers and tenant/customer scope. Default test
discovery excludes nested worktrees. The new `subscriptions` index on
`customerUid` and descending `startsAt` must be deployed before rollout.
Application/index deployment and authenticated browser smoke testing remain
pending. Trainer overlap validation and waitlist recovery are covered
by the later local corrections above.

Validation: lint and TypeScript checks passed, the production build passed,
and the complete isolated Firestore emulator suite passed all 206 tests across
31 files. This includes eight new capacity/input/ledger regressions; integration
fixtures use only the local `demo-studioflow` emulator.

## Festival Creative

BR-25 is approved and implemented locally at `/studio/festivals`. The module
includes named lists, validated Excel preview/import, recipient suppression,
creative uploads, campaign approval, send-now/test/scheduled queues, transactional
claims, recovery, cancellation, safe retry, provider evidence and CSV exports.
Live sending remains unverified. Configure Storage, image templates, cron secret,
worker schedule and Firestore index before live validation; see `FESTIVALS.md`.

## Meta enquiries

BR-24 capture code and `/studio/enquiries` list/detail are implemented and deployed
to studioflow-615s Preview with testing Firebase credentials. Callback verification
passed; the owner confirmed app-level leadgen subscription and shared the successful
Page subscription response. A real Meta test-lead-to-Enquiries round trip is still
unconfirmed. The owner is removing the test; the repeatable steps and exact
stopping point are saved in `META_LEADS_SETUP.md`. No cleanup was performed by the
assistant. Automatic WhatsApp and other sales automation remain unimplemented.

## Manual WhatsApp module

BR-23 is approved. `/studio/whatsapp` now provides a tenant-scoped Owner/Staff
inbox, manual replies/templates, signed inbound webhook and delivery tracking.
Per-studio server credentials remain unconfigured until test keys are supplied;
live Meta end-to-end verification remains outstanding. Setup and supported
template/media limitations are in `WHATSAPP.md`. Prior sprint descriptions below
retain their original notification scope; automatic event notifications remain
deferred under BR-22.

## Current state

The application foundation and Sprint 1 identity/provisioning UI are complete.
The root route is login-only and the protected customer, trainer, studio, and
platform workspaces are intentional entry shells; they do not expose later
product domains.

Product specification is frozen. The authoritative business rules, permissions,
flows, UI specification, and conceptual data model live in `docs/`. Sprints 1,
2, Team & Membership Provisioning, Sprint 3 Entitlement Foundation, Sprint 4
Customer Availability and Booking, Sprint 5 Customer Booking Management, Sprint
6 Trainer Roster and Attendance, Sprint 7 Owner Incident Policy, Sprint 8
Waitlist and Promotion, and Sprint 9 Incident-policy repair are complete.
Notification and payment slices have not started.

The final SSOT audit is complete and the pre-Sprint 1 decisions are frozen.
Later-slice decisions remain intentionally deferred in `DECISIONS.md`.

The tenant-entry model is decided: login is login-only; Super Admin provisions
studios independently; normal users have one verified studio Membership and are
routed to its appropriate workspace or receive access denied/account
configuration required. No studio selector exists in V1.

## Sprint 1 complete

- Firebase email/password login, password recovery, and HTTP-only server session
  cookies are implemented.
- `/entry` resolves verified Super Admin authority or one active studio
  Membership, then routes to `/super-admin`, `/studio`, `/trainer`, `/customer`,
  or the access-denied state.
- `/super-admin` supports trusted studio provisioning, required IANA timezone,
  initial owner create/assignment, and studio lifecycle status updates.
- Sprint 1 records are limited to platform admin authority, Studio, Membership
  index/member records, and platform audit events. Firestore browser access is
  deny-by-default; trusted Admin SDK operations enforce the boundary.
- Six focused unit tests cover Super Admin/role resolution, inactive and missing
  access, cross-studio membership confirmation, and provisioning validation. No
  later product domain—schedule, booking, credits, subscriptions, waitlists,
  attendance, penalties, notifications, or payments—has been implemented.

## Sprint 2 complete

- Approved Sprint 2 schedule rules are finalized: one-off slots only; a
  published slot has exactly one active same-studio trainer; same-trainer
  overlaps are rejected.
- Owner/staff users can create studio-scoped reusable classes and one-off slots
  through `/studio/schedule`. Trusted operations validate input, class/trainer
  ownership, capacity, studio-local time, DST gaps, and same-trainer overlap;
  schedule mutations append studio audit events.
- Browser Firestore access remains deny-by-default. No booking, credit,
  subscription, waitlist, attendance, penalty, notification, or payment records
  are introduced.

## Team & Membership Provisioning complete

- Owner-only `/studio/team` uses bounded tenant-scoped member and invitation
  queries, trusted invitation and membership actions, and persistent feedback.
- Owner invitation creation/reissue now attempts branded SMTP email under
  BR-21, with submission/unconfirmed feedback and a copy/share fallback. SMTP
  credentials are server-only. Deployment needs SMTP environment settings.
  No Firebase password-reset action is used for invitations.
- Pending invitations grant no access; acceptance validates the token, intended
  Firebase identity, seven-day expiry, one-active-studio rule, and active studio
  before activating member/index records. This slice does not touch bookings,
  subscriptions, or future trainer slots.

## Sprint 3 Entitlement Foundation complete

- Owner/Staff `/studio/entitlements` supports bounded Plan management, manual
  active-customer assignment, cancellation, reasoned adjustment, and bounded
  ledger viewing. Plans are fixed-credit with informational INR prices; a
  customer can have at most one active Subscription in the studio.
- Assignment snapshots Plan terms and atomically writes the fixed allocation,
  immutable ledger record, and audit events. Plan edits apply prospectively;
  retirement preserves historical records and blocks future assignment.
- Trusted expiry materializes an atomic expiry ledger event when an overdue
  Subscription is reached through a protected entitlement read or mutation.
  Customer `/customer/entitlements` shows their own active/inactive balance and
  bounded ledger history. Browser Firestore access remains deny-by-default.

## Pre-Sprint 4 regression repair complete

- `/trainer` now reads only `draft` and `published` Slots in the verified
  studio whose `trainerUid` equals the authenticated trainer's Firebase UID.
  It renders those assigned Slots directly; cancelled and completed Slots are
  excluded. Class retirement does not alter existing Slot visibility.
- Regression tests cover the assigned-trainer match and another trainer's
  exclusion. The trusted query is rooted at the verified studio, preserving
  tenant isolation.

## Sprint 4 Customer Availability and Booking complete

- Customer `/customer` shows a bounded studio-scoped list of published future
  Slots with studio-local date/time, class, trainer, capacity, booking status,
  and active-credit context. Slot detail supplies the explicit credit impact and
  a confirmation action; `/customer/bookings` separates upcoming results from a
  bounded history.
- The trusted booking transaction derives customer and studio from the verified
  server session, rechecks active customer Membership and Studio, enforces
  published/future/capacity/duplicate/active-Subscription/credit conditions,
  reserves one credit, increments confirmed capacity, and writes the Booking,
  immutable ledger reservation, and audit events atomically.
- Deterministic customer-slot Booking identity prevents duplicate bookings;
  stable operation IDs make retried requests idempotent. A reservation survives
  natural Subscription expiry without becoming usable again. Browser Firestore
  access remains deny-by-default.

## Sprint 5 Customer Booking Management complete

- Customer `/customer/bookings` provides guarded cancellation and rescheduling
  for eligible upcoming Bookings. The exact two-hour boundary is free, late
  pre-start cancellation consumes the existing reservation, and post-start
  customer cancellation is rejected.
- Trusted transactions update the Booking, slot capacity, existing Subscription
  reservation/balance, immutable ledger, and audit history together. A
  reschedule transfers the existing reservation atomically; an invalid or full
  target leaves the original Booking untouched.
- Sprint 5 creates no Incident record and implements no warning, fee, threshold,
  penalty, waitlist, attendance, notification, billing, or pause behavior.

## Sprint 6 — complete

- The existing Membership is the trainer identity; V1 trainer profile needs a
  display name only. The existing `trainerUid` assignment, one-active-trainer
  rule, overlap protection, and inactive-trainer constraints remain unchanged.
- BR-07 defines the attendance window from exact Slot start through 1 hour
  after scheduled end. Outcomes are limited to attended and no-show; both
  consume the existing reservation. Locked outcomes may be corrected only by
  Owner/Staff with a reason and audit history.
- Trainer `/trainer` provides the verified assigned schedule and roster entry.
  Trainer `/trainer/slots/[slotId]` and Owner/Staff
  `/studio/attendance/[slotId]` use trusted tenant-scoped reads; they expose
  only the roster data each role is authorized to see.
- Trusted attendance operations atomically validate the active studio/member,
  trainer scope or Owner/Staff authority, Slot window, eligible confirmed
  Booking, and existing reservation before recording attended/no-show,
  consuming that reservation once, updating confirmed capacity, and recording
  append-only ledger/audit history. Owner/Staff corrections require a reason
  and preserve the former outcome in audit history.
- Sprint 6 records factual attendance only. It creates no Incident records and
  implements no thresholds, warnings, fees, penalties, waivers, or policy
  evaluation. Customers may see only their own attended/no-show outcome in
  booking history.

## Sprint 7 — Owner Incident Policy — complete

- BR-08 now limits Incident sources to late cancellation and no-show, with one
  deterministic Incident per qualifying source. It defines `active`, `waived`,
  and `reversed` states; an Owner performs a separate factual reversal after a
  no-show-to-attended correction, while attended-to-no-show creates one Incident
  without a second credit movement.
- The active studio policy flags three active, non-waived, non-reversed
  Incidents in a rolling 30-day trusted-server-time window for Owner review.
  Current policy evaluates current state; historical records retain their policy
  snapshot.
- V1 has no automatic restriction, fee, payment, credit penalty, notification,
  customer Incident history, or change to existing Bookings. Owner controls
  policy, waiver, and factual reversal; Staff/Admin has read-only visibility.
- Trusted late-cancellation and no-show transactions now create one deterministic
  Incident record with policy snapshot and audit history, without another credit
  movement. Attendance correction may create the qualifying Incident; an Owner
  performs separate factual reversal under BR-08. Owner/Staff `/studio/incidents` is bounded and tenant-scoped;
  Owner policy/waiver/reversal/review actions are server-authoritative and Staff
  is read-only. Current review state is derived from the current policy and
  in-window active Incidents.

## Sprint 8 — Waitlist and Promotion — complete

- BR-12–14 are implemented through tenant-scoped server operations: customers can
  join/withdraw a bounded FIFO queue; staff/owners can remove an entry with a
  reason; automatic promotion makes one normal confirmed Booking and one existing
  credit reservation atomically. Promotion follows free/late cancellation,
  successful reschedule away from the original slot, and capacity increases.
  Ineligible entries are terminally recorded and skipped; active entries close
  idempotently at class start. Customer and studio waitlist surfaces are live.
  No offer, notification, manual promotion, or priority workflow was added.

## Next

Sprint 9 Incident-policy repair is complete. Sprint 10's manual lifecycle,
pause, month-based expiry, and cancellation implementation is complete in the
codebase and covered by the automated validation suite. A live Firebase
end-to-end operator/customer verification remains before this slice is marked
fully complete. Notifications, online billing, and other later-slice work remain
unimplemented.
