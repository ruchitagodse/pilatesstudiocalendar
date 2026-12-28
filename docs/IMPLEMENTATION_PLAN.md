# Fixed Weekly Schedules — implementation plan

## Automated invitation emails — 4 December 2026

Additional invitation slice under BR-21; no deployment or production-data work.

- [x] Inspect existing invitation creation/reissue, acceptance and SMTP infrastructure.
  Reuse Nodemailer and the configured SMTP account; add no provider or service.
- [x] Add Customer, Staff and Trainer welcome variants, personalized Studio/name/
  role content, an **Accept Invitation** CTA, configured application link and
  persisted expiry in HTML and plain text. Combine assigned roles in one message.
- [x] Keep sending after successful creation/reissue; preserve receipt replay,
  token hashing, acceptance/authentication, Membership and commercial accounting.
- [x] Claim one send per token transactionally, recheck current Owner authority,
  audit unconfirmed configuration/provider failures, and prevent old attempts
  from overwriting replacement-token delivery state. Reuse explicit resend.
- [x] Add action, template, mocked SMTP and local-emulator integration tests for
  creation, success, rejection/timeout/configuration failures, replay, concurrent
  sending and resend/token rotation. Verification results: `INVITATION_EMAIL.md`.
- [x] Document SMTP/application configuration and remaining real-mail verification
  separately in `INVITATION_EMAIL.md`. No production credentials or sends required.

## Fixed module UI corrections — 2026-11-26

User requested completion of the ten reported usability issues. Audit §7r owns
changes, scoped verification and deployment evidence; no approved policy changed.

- [x] Dedicated customer Weekly navigation and full current/future day/time/Class/
  trainer overview; preference, availability and confirmed-Booking views separated.
- [x] Structured, selected-state weekly cards; fresh customer membership/revision
  loading with stale-response protection; initial customer preload; empty-state
  setup navigation and actionable field/date validation.
- [x] Studio-local effective-date guidance, clear schedule status and explicit
  pause/resume/cancel controls; responsive form labels, inputs and five-tab layout.
- [x] One combined emulator/DOM/action/render/regression run: **199 passed,
  0 failed, 0 skipped, 15 files**. Targeted lint, one standalone typecheck and one
  local Next build passed. No passing test suite was repeated.
- [x] New protected [UI Preview](https://studioflow-615s-4mfrplpnr-ruchitagodses-projects.vercel.app)
  `dpl_9n67CnnvZndZDAZrKjzhRTjet4PZ` reached Ready. Protection, testing Firebase,
  unauthenticated redirects and worker 401/no-store smoke checks passed; production
  pointer remains unchanged and no cron was registered.
- [ ] Authenticated real-account/mobile visual acceptance remains a release gate;
  DOM tests are not a physical-device screenshot check. Existing automatic-generation,
  provider delivery, load, hosted recovery and rollback gates remain unchanged.

No generation flag, financial lifecycle, Firestore rule/index, hosting plan or
production deployment was changed. Use the new Preview URL for the corrected UI;
the initial Preview below is retained as historical evidence.

## Initial protected testing Preview deployed — 2026-11-26

User explicitly authorized testing indexes, Preview secrets and protected Preview
deployment, with generation off and no hosting upgrade. Audit §7q owns evidence.

- [x] Testing indexes: **39/39 Ready**, 17 created additively, 22 preserved.
- [x] Five Preview-only sensitive settings: CRON_SECRET and SMTP_HOST/PORT/USER/
  PASSWORD. Shared production/Preview Firebase records were not edited; explicit
  testing Firebase overrides bind this deployment to `bookingsystem-27cdc`.
- [x] Protected [Preview](https://studioflow-615s-oaev0qyqs-ruchitagodses-projects.vercel.app)
  `dpl_G4evXJckbrbU7TfYT6rFYU18xyAw` is Ready. Isolated source snapshot omits cron
  registration; repository configuration remains unchanged. Hosting remains Hobby.
- [x] HTTP smoke: public access protected, testing Firebase in inspected browser
  chunks, production Firebase absent, unauthenticated pages redirect, both new
  worker routes reject missing credentials with 401/no-store. Production deployment
  unchanged; both testing Studios remain generation-off. No authenticated worker ran.
- [x] SMTP connection/authentication check passed locally; **no email sent**.
  No application code changed or passing test/lint/typecheck/local build repeated.
  Vercel's necessary deployment build succeeded. Snapshot runtime hashes match.
- [ ] Native 15-minute scheduling, hosted worker/recovery/rollback, Query Explain/
  representative load, authenticated mobile acceptance and actual email delivery/
  failure/alerts remain open. SMTP configuration/authentication is not inbox proof.
- [ ] Production activation remains unauthorized and off for this task; no production
  deployment, flag, data, index or shared-variable change was made.

Stop after Preview deployment and evidence. The next step is controlled authenticated
acceptance in testing; do not enable Studio generation or send customer emails as an
implicit consequence of deploying. No hosting upgrade or new scheduler was installed.

## Historical read-only deployment preflight — 2026-11-26

User requested the checklist before deployment. Audit §7p records live metadata
and testing-only checks; no deployment, remote mutation or provider send occurred.

- [x] Confirmed linked Vercel project `studioflow-615s`, testing Firebase
  `bookingsystem-27cdc`, separate local production target `studiocalendar-91fb0`.
  Testing service-account credentials successfully read index metadata and the
  bounded Studio flags inventory. Both testing Studios have generation off.
- [x] **R-16 testing index blocker resolved in §7q:** preflight found 22/39 Ready;
  the 17 absent declarations are now installed and all 39 are Ready. Query/load
  evidence remains separate.
- [ ] **R-15 blocker:** live team is Hobby; no registered cron definitions. Its
  native cron cadence cannot support the approved 15-minute worker. Resolve a
  supported hosting plan or explicitly approved scheduler before unattended use.
- [x] **R-15/17/19 Preview setup resolved in §7q:** preflight found missing worker/
  SMTP settings; five Preview-only sensitive keys and explicit testing deployment
  overrides are now configured. The old deployment helper was not reused unchanged.

Recommendation: resolve testing indexes and Preview secrets, then deploy an isolated
protected Preview using testing credentials and generation off. Manual worker checks
can validate handlers there, but cannot prove hosted 15-minute scheduling. Retain all
load, browser, provider, hosted recovery/rollback and explicit activation gates below.
No hosting purchase, scheduler substitution, production read or policy change is made.

## Slice 6 local implementation verified — 2026-11-26

Authorized by “start slice 6”. R-01/R-02/R-03, Slices 1–5 and D-FWS-01–22 are
preserved. Audit §7o owns exact changes/commands/evidence; the
[release runbook](FIXED_SCHEDULE_RELEASE_RUNBOOK.md) owns remaining environment
checks and the activation/rollback drill.

- [x] R-15 local trusted materialization/allocation and closure/notice dispatch;
  two authenticated handlers, 15-minute cron declarations, scoped post-commit
  acceleration and durable bounded configuration fanout. Existing embedded work,
  leases/checkpoints and shared ordinary Slot/Booking/accounting paths are reused.
- [x] R-16 local required index declarations and transaction-local revision-read
  optimization. Fourteen dates used one revision query page in the measured case.
- [x] R-13 local volume evidence: 128 reservations cancelled in **1,772 ms**,
  257 ledger rows including unchanged originals, 128 durable recovery tasks,
  replay without new effects. No larger cancellation rewrite or new booking cap.
- [x] R-19 single combined emulator/regression run: **498 passed, 0 failed,
  0 skipped, 43 canonical files**. No passing suite was repeated. Targeted lint,
  one required local build and one standalone typecheck passed, all exit 0.
- [x] R-21 local default-off/rollback/lease-recovery tests and read-only support
  inspector; R-20 approved-policy references/status alignment. No business change.
- [ ] R-15 release: authorized hosting target/plan, deployed handler credentials,
  durations, actual recurring ticks and hosted interruption/recovery evidence.
- [ ] R-16 release: deployed Ready indexes, Query Explain/billed reads and measured
  representative Studio/customer/history backlog/latency budgets.
- [ ] R-13 release: representative larger/long-MOVE/concurrent cancellation load;
  the tested local envelope does not prove unbounded transaction safety.
- [ ] R-19 release: authenticated mobile/browser acceptance and authorized real
  SMTP delivery/failure/uncertainty/Staff alert evidence.
- [ ] R-21 release: explicit target/activation approval and hosted rollback drill.

Local construction is verified; **production activation remains BLOCKED** by the
unchecked evidence gates. No deployment, cloud index/configuration/data mutation,
real provider send or production flag change occurred. Local cron/index declarations
are prospective only. Parent release findings are not marked fully resolved.
STOP after Slice 6; do not deploy or start unrelated R-items.

## Historical Slice 5 complete locally — 2026-11-26

Only Slice 5 is authorized. Audit §7n owns implementation boundaries and executed
evidence. Preserve R-01/R-02/R-03, Slices 1–4 and D-FWS-01–22.

- [x] Explicit Staff/Owner impact confirmation establishes a durable Slot barrier.
  Bounded leased transactions settle still-confirmed Bookings through R-03,
  preserving original funding, paused/expired treatment and earlier terminal history.
- [x] Restartable queue/occurrence reconciliation, count checks, source history,
  immutable cancellation audits and deterministic notification intents.
- [x] Explicit separate replacement creation/revision, current trainer/time/capacity
  validation and traceability. No silent materialized edit or customer movement.
- [x] Consolidated in-app/email notices, four-attempt maximum, increasing known-
  failure delays, pre-dispatch recovery, uncertain-send review, Staff alerts and
  current-scope customer/Staff UI. No external message during financial transactions.
- [x] One planned combined local run: **479/479 passed, 39 files, zero failed/
  skipped**. After the required replacement-exception source correction, only
  affected closure/setup/alternative suites were verified: **83/83 passed,
  3 files, zero failed/skipped**. Exact commands/report hashes: audit §7n.
- [x] Targeted lint and affected-source lint passed. Required local UI build ran
  once and passed; one standalone typecheck passed. No assertions/timeouts were
  weakened and unrelated passing suites were not repeated.
- [x] Slice 6 is separately authorized above; this earlier stop is historical.

Remaining release gates are actual host/worker/immediate invocation, query indexes
and measured budgets/load, authenticated staging/browser/provider evidence and safe
activation/rollback. No approved business decision was reopened. The larger R-13
immediate-subscription-cancellation rewrite remains deferred; it was not implemented.

## Historical completed Slice 4 — 2026-11-26

Only Slice 4 is authorized. Audit §7m records its implementation and actual
verification evidence. R-01/R-02/R-03, Slices 1–3 and D-FWS-01–22 are preserved.

- [x] Scoped, non-reserving paginated discovery: 14-day rolling horizon,
  same-day/same-Class different-time priority, authoritative effective-pattern
  exclusions and advisory date/Class/trainer/time/timezone/availability DTOs.
- [x] Explicit confirmation: issued v1 receipt with target/funding/consent/cycle
  binding, per-attempt strict deadline checks, ordinary reservation or validated
  existing-Booking adoption, exclusive attribution and atomic original-entry
  withdrawal only with customer consent. No new accounting implementation.
- [x] In-app customer offer/review/no-results/error/expired/fulfilled states;
  ordinary booking-management links and read-only Staff reservation visibility.
- [x] One combined local emulator/regression run: **435/435 passed, 35 files,
  0 failed, 0 skipped** (40 new cases, 395 selected regressions). No test rerun.
- [x] Targeted lint clean after one test-only const correction and final route
  refresh guard review. Local build passed after a sandbox `spawn EPERM` retry;
  standalone typecheck ran once and passed. Exact commands/report hash: audit §7m.
- [ ] Historical stop superseded only by the separately authorized Slice 5 above.

Release dependencies remain Slices 5–6: booked studio closure, mandatory notices,
remaining source-event coverage, unattended materialization/invocation, query/index/
budget and authenticated staging/activation evidence. Parent findings remain open
for those gates; approved business decisions are not reopened.

## Historical completed Slice 3 — 2026-11-25

Slice 3 implements automatic ordinary reservations using R-03 accounting, per-customer
ordered allocation and owner-embedded recovery work. Audit §7l owns source details,
executed evidence and limitations; the older finding descriptions are baseline
gaps, not claims that this newly implemented code is absent.

- [x] Source integration: atomic occurrence linkage/history, cancellation/skip/MOVE
  suppression and ordinary attendance/subscription-void hooks. Preserve original
  Booking provenance and funding during adoption; never reserve twice.
- [x] Allocation: approved date-effective subscription binding, 14-day window,
  inclusive 24-hour notice, earliest affordable ordering, overlap revision protocol,
  queue-first final transaction checks and immutable full-occurrence suppression.
- [x] Recovery: authenticated internal dispatch, current Firestore authority/gate,
  per-effect token/generation fencing, due pause/expiry reconciliation, atomic
  source wakeups, bounded Studio fan-out and 15-minute repair due times.
- [x] Verification: one combined emulator run **390/390 passed, 30 files**.
  After the final adoption-provenance source correction, only affected allocation/
  accounting files were rerun: **55/55 passed, 2 files**. Both runs had zero failed/
  skipped cases. Final typecheck passed. Exact commands, reason for correction,
  report hashes and limits are in audit §7l; no lint/build was run.
- [ ] Historical stop superseded only by the separately authorized Slice 4 above.

Release dependencies remain: alternatives/confirmation and consent (Slice 4),
booked closure/notices (Slice 5), actual invocation, remaining event coverage,
automatic materialization dispatch, indexes/budgets and activation proof (Slice 6).
Staff's existing explicit 28-day materialization remains the dated-Slot producer.
No claim of a functioning scheduled worker or production readiness is made.

## Historical completed Slice 2 — 2026-11-25

Weekly setup, effective-dated approval/rebind, customer request/pause/cancel,
explicit 28-day Staff materialization, exceptions and unbooked reviewed dated
changes are implemented. New authenticated panels reuse ordinary Slots/Bookings.
Automatic customer booking remains disabled; no occurrence generation.

- [x] Slice 2 source/UI: setup receipts/audits, shared placement, stored identity
  validation, DST review, immutable materialized dates and bounded impact checks.
- [x] Existing regression evidence: all 339 existing selected cases passed in
  the single combined run. Initial aggregate: 362 passed / 1 new query failure.
- [x] Final affected-file correction verification: **18/18 passed, 0 failed,
  0 skipped; 2 files; exit 0**. The rejected descending-key query and dated-editor
  client DTO were corrected. Typecheck, final build and targeted lint passed.
  The startup-only emulator cache failure and original 362/1 result are preserved
  in audit §7k, with exact commands and report hashes.
- [ ] Historical stop superseded only by the Slice 3 authorization above.

R-01–03 and Slice 1 remain preserved. Parent finding IDs stay OPEN for their
remaining integration and release gates. Audit §7k owns exact commands/results.



## Historical completed Slice 1 — 2026-11-25

The product owner approved the six-slice review and authorized Slice 1 only.
Audit §7j records its implementation: current transaction/ownership guards,
versioned IDs/state and query contracts, coordination seams and default-off gate.
**Slice 1 COMPLETE LOCALLY:** one combined emulator/regression run passed
**335/335 tests, 0 failed, 0 skipped; 26 files; exit 0**. Typecheck ran once and
passed. There were no test reruns, lint or build. Exact command/report/limits: §7j.

- [x] Slice 1 local verification: 18 new pure + 38 new emulator cases and
  279 relevant regressions passed in one run. R-01/R-02/R-03 preserved.
- [x] Slice 1 source contracts: narrow R-04 guards, R-05 identities/state,
  placement/attribution/closure guard seams, R-16 query shapes and R-21 default-off
  generation read guard. No production flag setter or generation handler.
- [x] Slice 6 is separately authorized; current evidence is tracked above.
  Before new callers, complete integration,
  Auth dispatch checks and each slice's evidence; parent R-04/05/16/21 stay OPEN.

No deployment or Firebase rules/index/configuration change. That historical
Slice 1 stop is superseded by the separately authorized Slices 2–3 above.

## Historical scope reduction review — 2026-11-24

See [practical scope reduction](FIXED_SCHEDULE_SCOPE_REDUCTION.md) for the
code-reviewed classification of R-04–R-21 and proposed six-slice delivery order.
It reuses current receipts, accounting and fenced recovery rather than adding
18 services. All 18 findings remain OPEN; classifications are not completion
evidence. Approved D-FWS-01–22 and the existing readiness/release gates are
unchanged. The review-only stop point is superseded solely by the Slice 1
authorization above; deployment and later slices remain unauthorized. Retain the
checklist below as the traceability register.

## Historical R-03 local closure — 2026-11-24

**R-03 RESOLVED LOCALLY for shared accounting extraction/current writers.**
Audit §7i records exact changed files, transaction/legacy contracts and the single
combined local-emulator run: **253 passed, 0 failed, 0 skipped; 19 files; exit 0**,
including 25 new accounting cases. `npm run typecheck` ran once and passed.
R-01/R-02 source/tests and all business decisions are preserved. R-04 is still
OPEN before new/unattended caller integration; no other R-item or deployment was
started. STOP after R-03; recurring generation remains disabled.

## Historical R-02 local closure — 2026-11-24

**R-02 RESOLVED LOCALLY.** Audit §7h records the closed-transaction recovery fix,
unchanged renewal/Slot-edit assertions and the single combined run: **232 passed,
0 failed, 0 skipped; 16 files; exit 0**. Typecheck ran once for the changed source
and passed. The previous 214/2 result remains historical, not erased.
R-01/A/B/C and all approved policies are preserved. No other R-item, rollout,
Firebase configuration/rules/index change or deployment was started. Local closure
does not imply recurring-feature or production readiness. STOP after R-02.

## R-02-B authorization update — 2026-11-23

The product owner approved all six technical recommendations: shared versioned
receipts, server-issued new IDs, per-operation canonical comparison, the explicit
legacy retry exception, safe secret/provider replay, and the bounded R-02-B scope.
The earlier §7c compatibility gate is superseded by this approval. The bounded B
implementation and executed local evidence are recorded in audit §7d.
Incomplete historical intent is now allowed to return a typed review-required
error without mutation. R-01/R-02-A remain mandatory regressions. No authorization
is granted for R-02-C/D, accounting/auth refactors, production migration or release.

Status: business policy APPROVED for D-FWS-01–22; technical readiness audit complete.
Product-owner approval: explicit instructions in this chat, 2026-11-23.
The approved Sprint 1 package is documentation only. The subsequent 2026-11-23
technical readiness audit adds `FIXED_SCHEDULE_TECHNICAL_READINESS_AUDIT.md` and
updates this technical checklist only. Do not begin implementation, create
collections/indexes, alter Firebase configuration or deploy under either task.
The readiness refresh after the separately authorized R-01 implementation records
that local fix as complete. It does not authorize R-02 or other code work.
The subsequent explicit R-02-A authorization permitted ONLY the collision slice
now recorded below. It does not authorize R-02-B/C/D, another barrier or deployment.
R-02-B later received explicit authorization for all six recommendations, including
the legacy retry exception. That authorization supersedes the historical stop gate;
audit §7d records the implementation. Earlier audit-only restrictions above describe
those historical tasks, not this separately authorized slice.

## Authority and sequencing

Read the approved decision register, FWS business rules and specification together.
Policy is settled; do not ask to approve already-selected behavior again. The
technical document model remains an engineering proposal until implemented and
verified. Existing baseline-document alignment is technical documentation work,
not an unresolved policy gate. This feature plan does not renumber the existing
application roadmap's completed sprints or claim new runtime work is complete.

Each future implementation slice includes accessible UI, trusted validation,
current tenant/role checks, audit/history and meaningful tests. A separate explicit
instruction is needed to start code work. Scheduler/provider/index deployment and
release need appropriate execution authorization and validation afterward.
Sprint 4/5 delivery is staged behind the feature flag; customer production
generation stays disabled until Sprint 6 verifies the complete pause, suppression,
closure and notification dependencies. Intermediate exit evidence is not release
approval.

## Feature Sprint 1 — Approved specification and consistency audit

Deliver these four approved documents. Record all D-FWS-01–22 selections, preserve
earlier alternative rules and remove old pending/recommendation alternatives.
Check rule/decision/acceptance references and distinguish all technical barriers
from approved business policies. No feature code, application test run, Firestore,
Firebase configuration, index or deployment changes in this sprint.
Exit: documentation review complete; implementation remains stopped until instructed.

## Feature Sprint 2 — Shared transactional foundation and source correctness

Dependency: implementation instruction, not another product-policy approval.

- Align baseline BR/permissions/flows/data-model/UI/roadmap references with the
  approved extension. Keep one accounting authority and compatible legacy records.
- Retain the completed renewal stale-snapshot/lifecycle-result fix (R-01/T-01)
  and its targeted regression evidence before generation relies on it; do not
  mistake local foundation completion for recurring or production readiness.
- Extract shared ordinary reservation/placement mechanics with distinct customer,
  staff, system and explicit-alternative authorization entry points. No fabricated
  Principal or relaxed public validation. Explicitly check subscription ownership.
- Establish independent generation eligibility, offer state and current/historical
  fulfillment. Define stable identities and immutable operation/target/consent
  receipts, ordinary reservation MOVE versus new reservation and reverse linkage.
- Implement shared customer/Slot, occurrence-choice and Booking-attribution guards,
  customer/trainer conflict protocols and closure source barrier contracts.
- Integrate manual original booking, original promotion and consent-bound withdrawal
  contracts before enabling alternative allocations. No create-then-link commits.
- Add per-Studio feature flag. Flexible eligibility/cutoffs/accounting stay unchanged;
  all mandatory old/new writers must adopt the needed conflict protocol.

Exit evidence: ownership/role/tenant rejection, final-seat/last-session/same-customer
races, renewal due-state behavior, same/different intent retries, unchanged flexible
cancel/rebook/reschedule, and legacy records without recurring metadata. No enabled
recurring customer workflow yet. Corresponds to specification T-01/02/03/07.

## Feature Sprint 3 — Series, dated Slots and actual recurring worker

Dependency: Sprint 2 transaction/identity foundation.

- Owner/Staff Weekly Series UI and effective-dated templates. Materialize Slots
  28 Studio-calendar days ahead with trainer conflict protection.
- Explicit materialized Slot change preview/workflow, separated from Series edit;
  preserve capacity, booked history and future effective dates. Booked replacement
  actions depend on Sprint 6 reconciliation and stay disabled until it exists.
- Explicit Staff holiday/trainer exceptions and review of ambiguous/nonexistent
  local times; inclusive dates, same-day sessions, no overnight recurrence.
- Typed durable recurring tasks, bounded due discovery, token/generation leases,
  per-effect fencing, checkpoints/backoff and operator failure visibility.
- Implement the 15-minute sweep and durable immediate relevant-change processing;
  verify an actually executing scheduler rather than a cron declaration.
- Design measured bounded queries/indexes with the owning code slice; no blanket
  unbounded scanning or premature schema rollout. Deploy later only as authorized.

Exit evidence: Slot/date identities, 28-day exclusive endpoint, overlap and
exception races, no template propagation to materialized Slots, recovery after
interruption, timezone boundary tests, and scheduler capability. T-04/05 apply.
Generation remains disabled where scheduler or writer protocol is unverified.

## Feature Sprint 4 — Approved preferences and complete alternatives flow

Dependency: Sprints 2/3, including shared source guards and worker capability.

- One multi-line schedule/customer, Owner/Staff approval and preview with truthful
  no-guarantee/partial-result language. Routine feedback is in-app.
- Generate normal reservations 14 days ahead; earliest affordable order; allow
  exactly 24 hours unattended notice; recheck effective subscription eligibility.
- Existing waitlist recovery first on non-full Slots before new automatic fixed
  allocation. Full original becomes an offer and never automatic original retry.
- Deliver the approved customer alternative flow in this slice, not as a later
  optional feature: ranking, all session details, no holds, explicit confirmation,
  planned-occurrence exclusions before materialization, and ordinary Booking/link.
- Original manual Booking and normal promotion can fulfill unresolved occurrence
  and close an open offer; no new financial movement or provenance rewrite.
- Optional unchecked consented original-entry withdrawal is atomic with alternative
  resolution. Promotion/alternative races preserve the valid winner. Retaining
  the queue is an explicit unchanged entry, with consequences explained.
- Apply offer deadline min(fullAt+24 hours, originalStart) at trusted transactional
  acceptance; no exact physical-commit claim. Relevant-only invalidation, no
  refresh extension and exclusive fulfillment survive all retries.
- Staff board and customer view separate generation, offers and confirmed Booking
  history; no second capacity/accounting list. Persistent no-results is in-app only.

Exit evidence: AC-01–06/11–13/15/17–19/21–36 and the associated source protocols.
Cover contention, budget ordering, unmaterialized Friday exclusion, alternative
choice/adoption/manual/promotion races and the normal waitlist start cutoff.
No guarantee or priority introduced and no ordinary flexible flow regresses.

## Feature Sprint 5 — Customer controls and full subscription integration

Dependency: Sprint 4 plus source accounting/suppression foundation from Sprint 2.

- Own request/change UI, Owner/Staff review, future effective dates and old pattern
  continuation while pending. Materialized Bookings do not silently move.
- Independent own fixed pause/cancel/resume; existing Bookings remain normally
  manageable. Keep subscription pause/allowance/effective expiry independent.
- Permanent original suppression for cancellation/skip/reschedule-away. Preserve
  current target/history/reservation lineage; explicit flexible rebooking remains.
- Due expiry/pause reconciliation without page visits; preserve post-expiry valid
  Bookings. New subscription rebinding needs Owner/Staff approval; no transfer.
- Immediate tasks and periodic repair cover balance/resume/rebind changes without
  unbooking confirmed sessions or creating retrospective/too-near reservations.

Exit evidence: AC-07–12/16/18–22/29/31/35–37, stale approval/pause/renewal races,
source transaction atomicity and accessible mobile feedback. Suppression protects
linked flexible/promoted/alternative Bookings as well as generated ones.

## Feature Sprint 6 — Booked closure, notifications and controlled release

Dependency: earlier accounting/source/worker slices. Business policy is already
approved; the remaining work is engineering and verification.

- Owner/Staff cancellation with explicit impact assessment and booking/promotion
  barrier. Recoverably reconcile affected confirmed Bookings exactly once, with
  no customer penalties, correct count/ledger/fulfillment history and queue closure.
- Restore only to the original valid subscription, retaining paused balance as
  unavailable until resume. After expiry preserve expiry treatment and no automatic
  compensation. Do not reverse earlier terminal history through normal closure.
- Complete explicit materialized booked-change/cancellation/replacement actions
  with capacity protection, no silent movement and immutable audit history.
- Booked studio cancellation requires durable customer email AND in-app intent.
  Initial email plus at most three failed-email retries with increasing delays;
  Staff failure visibility/alerts. Provider uncertainty is explicit. Never reverse
  cancellation or repeat accounting to retry a message.
- Configure/verify exact delay values, monitoring and provider reconciliation as
  technical settings. No new SLA, outbound routine notifications or inbox guarantee.
- Verify indexes, query/read/write budgets, realistic contention, scheduling lag,
  durable task recovery, tenant isolation and authenticated customer/staff flows.
- Pilot per Studio behind feature flag with accounting/capacity reconciliation.
  Release/deployment is a separate authorized action, not this documentation task.

Exit evidence: all AC-01–40, particularly recoverable closure/expiry/pause restoration,
concurrent source winners, no false no-show/Incident, email attempt cap/backoff/
alerts, cancellation durability after mail failure, and flexible regression.

## Technical barriers and release checklist

Audit source: [Fixed Schedule technical readiness audit](FIXED_SCHEDULE_TECHNICAL_READINESS_AUDIT.md),
2026-11-23. Its R-01–21 records exact files/functions, verified current behavior,
missing capability/defect, invariant risk, smallest safe change and required tests.
The specification's T-01–08 remain stable engineering gates, NOT unresolved
business decisions. R-01 is complete in local source/tests from the separately
authorized implementation. R-02 and R-03 are also resolved locally (§7h/7i);
18 items remain open (8 BLOCKER, 8 HIGH, 2 MEDIUM). Historical severities are retained. Documenting a barrier does
not resolve it. No application tests were executed in the documentation-only audit
refresh; prior R-01 evidence is in audit §7. The later authorized R-02-A task DID
execute focused/regression/typecheck verification, separately recorded in §7b.

Foundation — Sprint 2:

- [x] **R-01 BLOCKER / T-01 — RESOLVED locally:** lifecycle helper returns explicit
  resulting status; renewal no longer uses a stale snapshot, and pause-end change
  does not authorize duplicate renewal. Prior source-only emulator run: 96 tests
  across 10 files passed (16 new R-01 cases), no skips; typecheck passed. Not rerun
  in this audit, not deployed, no recurring functionality implied. See audit §7.
- [x] **R-02 BLOCKER / T-02/03 — RESOLVED locally:** operation/legacy/receipt
  binding, financial retry/recovery and final concurrency gates verified. Final
  combined run 232 passed/0 failed/0 skipped; typecheck passed. Audit §7h owns exact
  commands, report/hash, original unchanged assertions and limits. Not deployment.
- [x] **R-02-A — RESOLVED locally:** existing subscription reservation key is read
  inside `createBooking` before writes; typed conflict plus create-only ledger
  prevents cross-Slot overwrite. IDs/history/original retry remain compatible;
  no global/cross-subscription intent registry. Focused run: 9 passed/0 failed/0
  skipped (8 emulator, 1 mocked action); existing regressions: 96 passed/0 failed/
  0 skipped including 16 R-01 tests; typecheck exit 0. Exact files/commands/limits
  are in audit §7b. No rules/index/config/deployment changes.
- [x] **R-02-B — implemented locally:** shared version-1 server-issued intent
  receipts, per-kind canonical comparisons, trusted source/funding/cycle context,
  atomic receipt/effect commit, committed-result replay and fail-closed historical
  compatibility. All six technical recommendations are approved. See audit §7d
  for exact schema, operation inventory, paths, test commands/results and limits.
  Preserve R-01/A; no parent closure, recurring generation or production migration.
- [x] **R-02-C — implemented locally:** post-transaction replay hooks,
  attempt-local cancellation follow-up, effect-transaction waitlist ownership/lease
  fencing and safe worker settlement, plus messaging ownership checks. Receipt v1
  states/IDs/accounting are unchanged. Executed evidence and limits: audit §7e.
  Final parent local closure is §7h; future R-14 recurring workers remain excluded.
- [x] **R-02-D review and local closure accepted:** §7f review found legacy/evidence
  gaps; §7g and §7h record their authorized fixes and final passing verification.
  Current implemented-writer R-02 scope is resolved locally, not released.
- [x] **D-01 / legacy cancellation validation:** the source fix and its new valid/
  invalid historical-proof cases passed in the approved combined run. Audit §7g.
- [x] **D-02 / added conflict/legacy coverage:** all 47 new cases passed, including
  registry/family mapping and approved review-only fallbacks. This scoped pass does
  did not alone resolve concurrency; the final recovery and passing run are §7h.
- [x] **D-03 / current evidence captured:** durable JSON, exit 1 and actual
  214/2/0 counts recorded in audit §7g. Historical output loss is not retroactively
  repaired and no passing aggregate is claimed.
- [x] **R-02 verification gate:** bounded fresh SDK transaction recovery for the
  exact closed-transaction RPC error; both unchanged renewal/Slot-edit suites pass.
  Added 12 classifier/bound tests and 4 real-emulator retry safety cases. §7h.
- [ ] **R-04 HIGH / T-02/08:** current transactional actor/tenant/customer authority,
  before target mutations; distinct trusted worker context. Preserve invitation
  and platform authority. Can be developed alongside R-02; R-01 is complete.
  Slice 1 adds current non-receipt/ownership guards and a persisted-owner worker
  authority contract; dispatch/Auth and future-caller integration remain open (§7j).
  Slice 3 adds allocation dispatch/account preflight and per-effect persisted
  authority/gate checks (§7l); cross-service/release evidence remains open.
- [x] **R-03 historical BLOCKER / T-02:** shared ownership/accounting primitives
  implemented and verified locally (audit §7i: 253/0/0; typecheck exit 0). NEW,
  read-only adoption validation, MOVE and terminal resolution are separate.
  R-01/02 contracts retained; R-04 is still a required new-caller/release gate.
- [ ] **R-05 BLOCKER / T-03/05/07:** deterministic UUID-compatible dated Slot IDs,
  stable occurrences, three independent axes, three distinct guards and legacy
  ID/length compatibility. Define field/query contracts before source integration.
  Slice 1 identity/state/UUID codecs are implemented; actual records, source
  integration and full compatibility evidence remain open (§7j).
- [ ] **R-06 BLOCKER / T-02/03:** atomic create/manual/promotion/cancel/reschedule/
  subscription-void/attendance linkage and permanent suppression after R-02/03/05.
  Slice 3 implements these ordinary accounting/source hooks locally (§7l);
  Slice 4 adds alternative acceptance/source attribution (§7m); booked closure
  is now integrated in Slice 5 (§7n), with release evidence still open.
- [ ] **R-07 BLOCKER / T-02/03/05:** customer placement conflict protocol adopted by
  every affected writer after R-03/05/06; only automatic fixed eligibility rejects
  customer overlaps, adjacency remains allowed.
  Slice 3 adopts the member revision in accounting/placement and tests automatic
  overlap, adjacency and flexible races (§7l); booked dated changes/release remain.

Placement and worker — Sprint 3, then allocation — Sprint 4:

- [ ] **R-08 HIGH / T-03/04:** Series/exception placement, DST gap/fold review and
  explicit dated-change workflow after foundational guards. Booked replacement
  stays disabled until R-12; no template propagation to materialized Slots.
- [ ] **R-14 BLOCKER / T-03/04:** durable typed tasks, effect-transaction lease/
  generation fencing, checkpoints, source-atomic immediate work and bounded repair;
  depends on receipts/source guards. Settlement-only fencing is insufficient.
  Slice 3 adds allocation claim/effect/settlement fencing, source-atomic wakes and
  bounded Studio fan-out (§7l); remaining handlers/event coverage/invocation stay open.
- [ ] **R-15 BLOCKER / T-04/08:** verify actual 15-minute/immediate execution target
  and missed-tick recovery with R-14. Scheduler feasibility can be investigated
  earlier. Repository minute cron declarations and Preview do not prove execution.
- [ ] **R-10 BLOCKER / T-02–04:** queue-first final-boundary coordination, original
  promotion fulfillment and atomic consent/cycle withdrawal after R-02–06/14.
  Queue/recovery recheck and ordinary original promotion linkage are local Slice 3
  progress (§7l). Slice 4 adds atomic consent/cycle withdrawal, retained-entry
  promotion and original/alternative winner checks (§7m); release gates remain.
- [ ] **R-11 HIGH / T-02/03/05:** complete alternative discovery/acceptance after
  R-02–06/10 and query design: planned-occurrence exclusion, immutable deadline,
  relevant-only invalidation, exclusive adoption and explicit customer confirmation.
  Slice 4 implements the scoped service, customer review/consent UI and read-only
  Staff visibility, with one 435-case combined local pass (§7m). Production index/
  budget and authenticated staging/browser acceptance remain release gates.
- [ ] **R-09 BLOCKER / T-01–05:** ordered bounded allocation after R-01–08/10/14
  and query readiness; 14-day reservations, >=24-hour automatic boundary, owned
  approved binding, no negative balance or confirmed Booking displacement.
  Deliver the alternatives flow together, not as optional follow-up.
  Slices 3–4 implement allocation and explicit alternatives locally (§7l/7m).
  Release still requires Slices 5–6; no approved workflow is treated as optional.

Controls, closure and delivery — Sprints 5/6:

- [ ] **R-13 HIGH / T-01–05:** bound immediate subscription cancellation and
  source lifecycle integration with explicit no-new-work barrier; prove large
  histories, original funding and recovery after R-01–06/14. Foundation contracts
  precede rollout even when later reconciliation UI is unfinished.
- [ ] **R-12 BLOCKER / T-02–04/06:** booked Studio closure after accounting/source,
  bounded cancellation and worker contracts; current-state original restoration,
  no penalties, queue closure and exactly-once recoverable reservation resolution.
  Persist notification intent contract before enabling closure; deliver with R-17.
  Slice 5 implements barrier/effect fencing, original reservation settlement,
  bounded queue/occurrence reconciliation and explicit replacement review (§7n).
- [ ] **R-17 HIGH / T-06/08:** cancellation email plus in-app durable intent,
  initial + at most three failed-email retries, increasing delays, honest uncertain
  delivery and Staff failure alerts after closure/worker/query contracts. No email
  failure reverses finances; no exactly-once SMTP/inbox guarantee.
  Slice 5 implements both intents, four-attempt delivery, uncertainty recovery/
  evidence review and Staff/customer views (§7n). Real host/provider/activation
  and query-budget evidence remain Slice 6 release gates.

Cross-cutting — delivered with each owning slice; complete before release:

- [ ] **R-16 HIGH / T-05/08:** bounded query matrix/index design with
  R-05/07/08/11/14/17; read/write budgets, cursor completeness, contention and
  separately authorized staging index readiness. Do not reuse truncated UI lists
  as exhaustive generation/alternative discovery or deploy indexes in this audit.
  Slice 1 defines initial scoped query descriptors/budgets; indexes, scanners
  and measured/staging completeness remain open (§7j).
- [ ] **R-18 MEDIUM / T-07/08:** accessible own/staff workflows and truthful read
  models with each service slice; existing Booking rosters remain authoritative.
- [ ] **R-19 HIGH / T-08:** per-finding regressions and AC-01–40 evidence matrix;
  explicitly report skipped versus executed emulator tests, auth/UI evidence and
  flexible behavior compatibility. Exclude generated `.vercel` test copies and
  isolate shared task scans; prior duplicate-suite failures are retained in the
  audit. Prior R-01 passes do not prove the remaining recurring capabilities.
- [ ] **R-20 MEDIUM / T-07:** canonical baseline reference alignment and legacy
  compatibility; settled policies are not reopened. Preserve historical status.
- [ ] **R-21 HIGH / T-04/08:** trusted per-Studio enablement flag, backlog/failure
  visibility, bounded reconciliation and rollback proof; complete service/worker/
  notification/regression evidence before enabling any production generation.

Prioritized dependency graph: R-01 + R-02-A/B/C/D (locally complete) →
R-03 shared accounting extraction (locally complete) + R-04 authority (OPEN) →
R-05/06/07 contracts →
R-08 placement + R-10/11 alternatives + R-14/15 worker → R-09 allocation/controls →
R-12/13 closure + R-17 delivery → complete R-16/18/19/20/21 release evidence.
This is a compact integration/release ordering summary. R-03 was explicitly
authorized ahead of R-04 using existing guarded entry points. R-04 must still
supply the authority contract before new/unattended callers are exposed. Query
design/UI/tests accompany each slice; closure/delivery and allocation can be
developed separately behind the disabled flag. The audit §5
graph gives the individual dependency branches. No branch may bypass final gates.

No policy reapproval is needed for D-FWS-01–22. A technical discovery that would
require NEW business behavior must be reported, not silently treated as an approved
exception. Do not invent an approval for broader integrations or compensation.

## Post-R-02-B technical handoff (no new implementation authorization)

  Slice 1 provides a default-off transactional generation read gate; no public
  setter, new generation caller, operational tooling or rollback proof (§7j).
- [x] Shared version-1 Studio/platform receipt schema and fresh server issuance.
- [x] Explicit per-kind canonical request comparison and trusted funding/source/
  pause/waitlist/predecessor context; receipt/effects commit atomically.
- [x] Committed result replay, typed conflicts and approved evidence-only legacy
  adoption/review exception; no historical ledger replacement or migration.
- [x] Existing client callers obtain issued IDs; failed requests retain their IDs.
  Invitation replay exposes no secret or repeat email; messaging replay never
  automatically sends again. Provider delivery itself is not an exactly-once claim.
- [x] R-01 projected expiry/renewal eligibility and R-02-A create-only reservation
  guards retained. Exact test evidence/limitations are in audit §7d.
- [x] **R-02-C (separately authorized):** targeted receipt retry/recovery and
  existing worker effect fencing are implemented; audit §7e owns evidence/limits.
  No shared accounting extraction or business-decision change occurred.
- [x] **R-02-D review (separately authorized):** performed; closure deferred.
  Audit §7h accepts the final local closure; release conditions remain separate.
  Retention/rollout/read-budget release conditions are separated from source gaps.
- [x] R-03 extraction is implemented and verified locally; the single combined
  253-case run and typecheck evidence are recorded in audit §7i. R-02 contracts are preserved. R-04 authority work
  remains OPEN before new/unattended caller integration. Recurring placement,
  allocation, workers, alternatives and production release remain gated by the
  other open checklist items; the extraction does not enable them.

Verification summary: see audit §7d for the 141-case relevant regression run,
final 48-case predecessor-binding follow-up and final typecheck, including prior
failed attempts. Both passing selections had 0 failures/0 skips; final typecheck
exited 0. Counts are separate runs with overlapping tests, not additive coverage. No final full-suite pass, browser verification, lint/build,
provider send, deployed index/rules readiness or production rollout is claimed.
The existing invitation-email quota-wrapper static failure is documented and
was left untouched; it is not silently treated as a passing check.

## R-02-C evidence and next step

Audit §7e owns the targeted lifecycle audit, exact files/commands and evidence.
Focused checks: 49 passed/0 failed/0 skipped; final typecheck exit 0. The regression
console was lost in a tool reset: cache records 11 selected files without failure,
one schedule failure; only that failed suite was investigated and passed all 12
cases in isolation. No original aggregate case/skip/exit count or cause is claimed.
No passing suite was repeated after the incremental testing rules. No full suite,
lint/build or deployment check was run. This evidence limit is explicit, not a
claim of parent closure. No additional business approvals are needed for C.

The subsequent R-02-D instruction authorized the closure review only; it is now
performed in audit §7f. Preserve A/B/C source and passing evidence. The separately authorized follow-up in audit §7g adds that R-02 validation fix and
missing tests. The later explicit run approval produced the historical §7g failures. A subsequent
R-02-only investigation fixed their closed-transaction recovery gap; §7h records
the final 232-case pass and accepts local closure. No other R-item was started.
All unrelated checklist/release gates remain open; new work needs its own instruction.

## Rollback and stop point

Disable NEW generation with the feature flag; preserve committed Bookings, ledgers,
occurrences, offers and recoverable closure/delivery work. Normal Booking management
continues. Do not reintroduce old writers that bypass mandatory guards while work
is enabled. Keep operational failures visible rather than erasing their history.

The documentation-only readiness audit changed no code/data/infrastructure. The
subsequent authorized R-02-A source/test changes and actual verification are in
audit §7b. No production data, rules, configuration, index, deployment or recurring
generation changes occurred. The separately authorized R-02-B implementation is
recorded in audit §7d; the §7c stop gate is historical. R-02-C is separately
authorized and recorded in §7e. The separately authorized D review is recorded in
§7f; subsequent legacy/recovery fixes and final local closure are recorded in
§7g/7h. R-03 extraction is separately recorded in §7i; the approved six-slice
plan authorized completed Slice 1 (§7j) and the separately authorized Slice 2
setup work (§7k) beyond that historical stop point.
Slices 3–6 are separately authorized and recorded in audit §7l/7m/7n/7o.
STOP after local Slice 6 evidence; do not deploy or enable production generation.
No approved business policy changed. Staff and gated background materialization
share the same dated-placement primitive; release remains separately gated.
