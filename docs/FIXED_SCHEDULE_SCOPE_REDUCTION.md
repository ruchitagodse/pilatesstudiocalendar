# Fixed Weekly Schedules — practical scope reduction

Review date: 2026-11-24. Source inspection and documentation only.

**Recommendation: deliver six integrated slices, using the existing application
and Firestore. The 18 findings are safety requirements and integration gaps, not
18 new services or infrastructure projects.** No external queue or new backend
platform is justified by the inspected code.

D-FWS-01–22 and the FWS rules remain authoritative and unchanged. R-01/R-02/R-03
remain locally completed; R-04–R-21 remain OPEN in the technical register. The
classifications below change delivery packaging, not completion status or policy.

## 1. Revised classification of the 18 pending items

ESSENTIAL means missing feature correctness. SIMPLIFIABLE also requires work,
but within an existing service or feature slice. ALREADY SUPPORTED identifies a
reusable mechanism, not completion of its future recurring integration.
PRODUCTION HARDENING may follow a disabled local prototype; its minimum safety
requirements cannot be deferred past live automatic booking.

Totals: **8 ESSENTIAL, 6 SIMPLIFIABLE, 1 ALREADY SUPPORTED foundation and
3 PRODUCTION HARDENING.** These counts describe packaging, not remaining effort.

### R-04 — Transactional authority: SIMPLIFIABLE

- **Missing/reuse:** `operation-receipts.ts:assertReceiptAccess` already rereads
  current Studio, actor membership and permitted roles inside receipt-backed
  transactions. `schedule.ts:readScheduleAuthority` adds current placement guards;
  `auth/server.ts:getCurrentPrincipal` resolves verified membership. The original
  audit's broad cached-authority description predates these R-02 protections.
- **Smallest safe change:** cover remaining non-receipt paths, target ownership
  and the expiry call before authorization in `entitlements.ts:pauseSubscription`.
  Add a narrow trusted worker guard that reads current customer/Studio eligibility
  from task-owner paths. Reuse existing guards; never fabricate a Principal or
  claim Firebase Auth and Firestore form one atomic transaction.
- **Infrastructure/dependencies:** existing server/Admin SDK only; R-02/03
  foundations. Required before exposing new staff/customer/system mutations.

### R-05 — Identities and state: ESSENTIAL

- **Missing/reuse:** no Series, fixed schedule or occurrence service was found.
  `validation.ts` requires UUID Slot IDs; ordinary Booking and attendance IDs have
  existing formats/limits. Keep those contracts.
- **Smallest safe change:** deterministic UUID-compatible dated Slot IDs and
  stable customer/Series/date occurrence IDs; one customer schedule with several
  weekly selections. Store generation, offer and fulfillment independently on the
  occurrence. Keep optional recurring metadata on ordinary Slots/Bookings and
  immutable suppression/history; no second Booking status machine.
- **Infrastructure/dependencies:** new Firestore records, not a new datastore;
  R-02/03, scoped authority R-04 and query design R-16.

### R-06 — Atomic lifecycle linkage: ESSENTIAL

- **Missing/reuse:** `bookings.ts`, `waitlist.ts`, `attendance.ts` and
  `entitlements.ts` now share `reservation-accounting.ts`, but do not link
  occurrences. Incidents and receipt replay already have their own correct paths.
- **Smallest safe change:** read occurrence/attribution before staging writes;
  atomically link fulfillment, close offers and persist suppression in the normal
  create/cancel/MOVE/promotion/settlement transaction. A manual original Booking
  can fulfill an unresolved occurrence. Do not introduce a create-then-link step
  or reject a legitimate flexible Booking because its occurrence is resolved.
- **Infrastructure/dependencies:** fields/transaction helpers only; R-04/05 and
  R-03. Implement alongside the relevant source writer, including later closure.

### R-07 — Automatic customer overlap: ESSENTIAL

- **Missing/reuse:** capacity and same-Slot duplication are checked; customer
  interval coordination is absent. Trainer `scheduleRevision` in `schedule.ts`
  demonstrates the existing read/write conflict pattern.
- **Smallest safe change:** use a revision on the existing customer membership
  document plus a transactional confirmed-Booking interval query. Placement and
  terminal writers participate; materialized changes coordinate affected customers.
  Only automatic fixed allocation rejects overlap. Permit adjacency and preserve
  manual/flexible and ordinary promotion eligibility.
- **Infrastructure/dependencies:** no separate lock collection or distributed
  lock service; R-05/06 and bounded query coverage R-16. Prove empty-range races.

### R-08 — Series, exceptions and dated edits: SIMPLIFIABLE

- **Missing/reuse:** `schedule.ts` already checks Class/trainer eligibility,
  conflicts and capacity; `schedule-time.ts` converts studio-local times and
  rejects gaps, but does not detect ambiguous offsets.
- **Smallest safe change:** a weekly weekday/time template and a 28-calendar-day
  loop through shared transaction-level Slot placement. Add explicit exception
  records and gap/fold Staff-review outcomes. A separate, explicit dated-change
  action previews impact and records effective dates/audit; booked replacements
  use R-12. Template edits never patch materialized Slots silently.
- **Infrastructure/dependencies:** Firestore plus existing server runtime; no
  general recurrence language, calendar provider or scheduling engine. R-04/05;
  booked changes require R-06/07/12/17, not the initial template loop.

### R-09 — Ordered automatic allocation: ESSENTIAL

- **Missing/reuse:** no recurring candidate processor exists. Reuse subscription
  lifecycle/accounting from `entitlements.ts` and `reservation-accounting.ts`.
- **Smallest safe change:** one fenced allocation stream per customer, sorted by
  start/Series/occurrence, inside 14 studio-calendar days. Each effect transaction
  rechecks eligibility, explicit subscription binding, schedule state, exceptions,
  overlap, queue and capacity. Apply `>=24h` only to automatic reservations.
  Keep unresolved affordable work discoverable; persist relevant-change work and
  sweep due lifecycle transitions without waiting for a customer page visit.
- **Infrastructure/dependencies:** owner-document job state and Firestore
  transactions; R-04–08/10 and R-14/16. Never call the public customer API with a
  synthetic user or automatically switch funding on renewal.

### R-10 — Waitlist precedence and consent: ESSENTIAL

- **Missing/reuse:** FIFO promotion, recovery leases and queue-cycle identities
  already work in `waitlist.ts`/`waitlist-recovery.ts`. The best-effort recovery
  nudge is not proof the queue is drained.
- **Smallest safe change:** run existing recovery first; at automatic allocation
  recheck relevant queue/recovery state transactionally and defer if unresolved.
  Coordinate queue changes through the Slot/recovery state as needed. Link an
  original promotion atomically; alternative confirmation withdraws only the
  explicitly consented entry/cycle in the same acceptance transaction. A retained
  entry may later promote independently without replacing occurrence fulfillment.
- **Infrastructure/dependencies:** existing waitlist/task documents; no second
  queue. R-05/06/09 and R-11 for acceptance, reusing R-14's fenced worker pattern.

### R-11 — Alternatives: SIMPLIFIABLE

- **Missing/reuse:** `bookings.ts:getCustomerSchedule` is a 60-row UI view, not a
  complete alternative search. Normal reservation/adoption mechanics are reusable.
- **Smallest safe change:** embed the offer on its occurrence; query paginated
  eligible Slots over the approved horizon. Rank same day/same Class first, then
  other suitable sessions. Exclude other planned selections before materialization.
  One explicit confirmation transaction checks trusted expiry, relevant dependencies,
  consent/cycle and exclusive fulfillment, then reserves or adopts a valid existing
  Booking. No preview holds, automatic choice, original retry or waitlist join.
- **Infrastructure/dependencies:** no recommendation engine or separate offer
  service/collection; R-04–06/10/16. Preserve the immutable approved offer deadline
  and relevant-only invalidation, including pause/cancel closure.

### R-12 — Booked studio cancellation: ESSENTIAL

- **Missing/reuse:** `schedule.ts:cancelSlot` still rejects any Booking history.
  Shared settlement and existing recovery patterns can be reused; ordinary
  customer cancellation cannot supply penalty-free studio closure.
- **Smallest safe change:** a Slot closure barrier plus bounded, restartable
  per-Booking resolution through the original subscription. Block competing
  placement/settlement, close waitlists, preserve terminal history, atomically
  record occurrence changes and notification intent. Paused balances stay
  unavailable; expired funding retains expiry treatment without compensation.
- **Infrastructure/dependencies:** closure progress on the Slot and existing
  Booking/ledger/audit records; R-03–07/10, R-14/17. Do not require the general
  immediate-subscription cancellation rewrite R-13 just to build Slot closure.

### R-13 — Large immediate subscription cancellation: PRODUCTION HARDENING

- **Missing/reuse:** `entitlements.ts:cancelSubscription` already validates and
  settles future reservations atomically using R-03, but still reads/writes the
  entire future set. Fixed allocation does not need another cancellation engine.
- **Smallest safe change:** first measure its transaction budget with realistic
  flexible history. If unsafe, reuse R-12's barrier/per-reservation recovery
  pattern, preserving existing immediate-cancellation semantics. The 14-day fixed
  horizon does not bound flexible bookings; do not invent a customer booking cap.
- **Infrastructure/dependencies:** existing Firestore only; reuse R-06/12/14.
  Prototype can proceed; production requires budget evidence and a safe recovery
  path wherever supported booking volume would exceed a transaction.

### R-14 — Lease/effect fencing: ALREADY SUPPORTED (foundation)

- **Supported:** after R-02-C, `readWaitlistRecoveryLease` checks trusted path,
  token, generation and expiry in the promotion effect transaction. `runClaim`
  passes the lease; `settle` refuses obsolete ownership. The audit explicitly
  labels its earlier missing-promotion-fence description historical.
- **Remaining/smallest change:** reuse this pattern for Series/customer/closure/
  delivery owner records, with source-transaction dirty generations, checkpoints,
  backoff and effect fencing. Recurring ordering and wiring are still missing;
  R-02 evidence does not prove these future handlers safe.
- **Infrastructure/dependencies:** no new queue product or standalone worker
  framework. Integrate under R-08/09/12/17 after R-04/05; R-14 remains OPEN until
  those integrations have evidence.

### R-15 — Unattended execution: PRODUCTION HARDENING (deployment gate)

- **Missing/reuse:** secret-authenticated internal Node routes and bounded workers
  exist. `vercel.json` only declares minute festival/waitlist cron routes, not a
  recurring worker. `STATUS.md` records historical Preview/manual invocation
  limits; current hosting/scheduler capability was not verified here.
- **Smallest safe change:** one bounded recurring orchestrator with the approved
  15-minute sweep and durable relevant-change processing; reuse the route/secret
  pattern. Test handlers by explicit local invocation while generation is disabled.
  Verify a supported time trigger and immediate-work execution before live use.
- **Infrastructure/dependencies:** a working unattended trigger is genuinely
  necessary. Prefer the existing host if supported; a different scheduler is only
  justified if that target cannot meet approved behavior. No external queue is
  implied. R-14 and owning handlers; preserve existing waitlist cadence.

### R-16 — Queries and indexes: SIMPLIFIABLE

- **Missing/reuse:** `firebase/reads.ts`, `pagination.ts`, quota guards and existing
  Slot/Booking indexes are reusable. New recurring queries still need design.
- **Smallest safe change:** document predicates, order/cursors and budgets only
  for each slice's due owners, date windows, overlap, offers and reconciliation.
  Add only proven required indexes during separately authorized implementation.
  Never treat a UI page limit or emulator success as complete discovery/index proof.
- **Infrastructure/dependencies:** existing Firestore indexes, no search service
  or analytics store. Pair with R-05/07–12/14/17; deeper tuning can follow initial
  implementation, but query completeness and deployed index readiness cannot.

### R-17 — In-app notices and cancellation email: ESSENTIAL

- **Missing/reuse:** `invitation-email.ts` has Nodemailer transport/security
  patterns, not cancellation notifications/retries. `studio-activity.ts` audit
  labels are not durable customer notifications.
- **Smallest safe change:** one studio-scoped notification/outbox record per
  deduplicated event/recipient, carrying in-app state and optional cancellation
  email delivery state. Source cancellation writes intent atomically; send after
  commit, initial attempt plus at most three increasingly delayed failed retries.
  Surface failure/uncertainty and a Staff alert without reversing cancellation.
- **Infrastructure/dependencies:** existing SMTP transport; no messaging broker,
  push/WhatsApp or new provider by default. R-04/06/12/14/16; runtime SMTP readiness
  remains unverified. Routine outcomes stay in-app; no-results sends no outbound alert.

### R-18 — Staff/customer UI: SIMPLIFIABLE

- **Missing/reuse:** existing studio Schedule/Customers pages, customer booking
  components and normal Attendance rosters supply the shell and actual Bookings.
- **Smallest safe change:** a Staff weekly-selection/approval/rebind form, a
  customer fixed-schedule panel with change/pause/cancel controls, an alternatives
  list/confirmation with unchecked withdrawal consent, and visible exceptions/
  closure failures. Reuse ordinary upcoming Bookings; no second roster/calendar.
- **Infrastructure/dependencies:** existing authenticated routes/actions, no
  separate portal. Ship each screen with its R-08/09/11/12/17 service, not as a
  final independent UI project. Preserve mobile/accessibility/error states.

### R-19 — Correctness evidence: ESSENTIAL

- **Missing/reuse:** existing Vitest/emulator fixtures and R-01/R-02/R-03
  regressions are the base. Audit §7i records the earlier 253-pass run; no tests
  were run for this review and it proves no future recurring behavior.
- **Smallest safe change:** extend owning suites for identity, tenant/role,
  allocation, alternative/manual/promotion races, suppression, lifecycle and
  closure recovery. Run one planned combined focused/regression set per change,
  with explicit emulator/skip counts and `.vercel/**` exclusion; no new test platform.
- **Infrastructure/dependencies:** local Firestore emulator initially; relevant
  authenticated staging, index, scheduler and email evidence before release.
  Cross-cutting across slices; not a separate feature to finish after coding.

### R-20 — Documentation alignment: SIMPLIFIABLE

- **Missing/reuse:** the four approved Fixed Schedule documents already resolve
  policy. Baseline documentation retains historical one-off/closure restrictions.
- **Smallest safe change:** update only affected BR cross-references, entity/flow
  descriptions and status as each implemented slice lands. Preserve history and
  optional legacy metadata; no new rulebook or fresh decision round.
- **Infrastructure/dependencies:** none; accompany owning slices and align before
  rollout. This review does not edit the approved decisions/rules/specification.

### R-21 — Enablement and operations: PRODUCTION HARDENING

- **Missing/reuse:** audits, task errors and worker counters exist; trusted fixed
  enablement, recurring reconciliation and rollback evidence do not.
- **Smallest safe change:** add a default-off per-Studio generation gate from the
  first runnable slice. Before production add bounded Staff visibility for overdue
  work, failed email and financial/link mismatches, plus a tested stop-generation
  procedure that preserves Bookings and closure/delivery recovery. No speculative
  auto-repair, standalone observability platform or new admin console is required.
- **Infrastructure/dependencies:** Firestore flags/audits and existing Staff UI;
  R-12/14/15/17/19. Expanded dashboards can wait; the basic gate, error visibility
  and safe recovery cannot wait until after activation.

## 2. Reuse and the smallest data/worker design

Reuse existing Slots, Bookings, Subscriptions/ledgers, waitlists, attendance,
Incidents, receipts, audit events, trusted routes and SMTP. Extend transaction
primitives rather than duplicating their financial logic or calling public actions
with fabricated authority. Preserve normal two-hour cancellation, no-show and
flexible eligibility; fixed pause/cancel preserves already-confirmed Bookings.

Recommended logical records (technical proposal, not created schema):

- `slotSeries`, `fixedSchedules/{customerUid}` and `fixedOccurrences`: the genuinely
  new weekly template, approved preference and per-date outcome. Embed offers on
  occurrences and allocation/materialization lease/progress on their owners.
- Store approved effective revisions and customer change requests as scoped child
  records/history where needed; no separate top-level workflow engine or unbounded
  arrays. Explicit exceptions need bounded scoped records, not a holiday service.
- Store closure progress on the existing Slot. Use one notification/outbox family
  for in-app records and cancellation email attempts; no duplicate delivery queue.
- Add optional occurrence attribution to Bookings and a placement revision to the
  existing customer member. Keep customer/Slot uniqueness, occurrence choice and
  exclusive Booking attribution as distinct transactional checks, without demanding
  a new collection for each. Keep receipt/ledger ID formats and legacy proof rules.

One bounded internal orchestrator can dispatch materialization, per-customer
allocation, closure recovery and notification delivery. Each handler keeps its own
typed owner/progress and checks its lease in every effect transaction. Queries
discover due owner records; Firestore provides durable work state. Preserve the
existing waitlist worker. No generic queue framework, microservices, second wallet,
permanent-seat counter, new attendance system or generalized recurrence engine.

## 3. Minimum implementation sequence

1. **Contracts and guards:** narrow R-04, R-05 identities/state and query shapes;
   shared placement/attribution/closure guard contracts; default-off R-21 flag.
   Retain R-01–03. Start R-19 regressions with each change.
2. **Weekly setup and dated Slots:** Staff approval/effective revisions, explicit
   renewal binding, customer requests and independent fixed pause/cancel controls;
   R-08's 28-day materialization, exceptions, time review and unbooked dated-edit
   workflow. Build the corresponding R-18 panels. Booked-edit reconciliation waits
   for slice 5; do not enable generation for customers yet.
3. **Automatic ordinary Bookings:** integrate R-06/07/09/10 using R-14's existing
   worker pattern. Add durable relevant-change processing and due lifecycle work;
   verify the 14-day horizon, earliest-affordable order and exact 24-hour boundary.
4. **Customer-confirmed alternatives:** R-11 plus consent, manual-original and
   promotion interactions under R-06/10; R-18 confirmation/status views. Keep
   permanent full suppression, approved deadline and planned-occurrence exclusion.
5. **Studio closure and notices:** R-12/17, complete booked dated-change workflow
   from R-08/D-FWS-22, and Staff recovery/failure visibility. Reuse settlement;
   preserve paused/expired/original funding and email retry limits.
6. **Activation evidence:** R-15 actual trigger/immediate execution, R-16 required
   indexes/budgets, R-13 cancellation-volume evidence, R-19 regression/staging and
   R-21 enablement/rollback proof. Align R-20 references incrementally. No live
   automatic booking until all approved workflows and essential safeguards work.

These are implementation slices, not six additional projects. Services, minimal
screens and tests travel together. No slice is authorized for implementation by
this review.

## 4. Production essentials and safe deferrals

Before live use: current authorization/ownership; atomic receipt/accounting and
occurrence linkage; shared customer overlap and queue checks; deterministic IDs;
lease fencing and durable retry/checkpoints; approved horizons/lifecycle/offer
rules; recoverable closure and required notices; functioning unattended trigger;
complete queries/required indexes; default-off activation, failure visibility and
safe rollback. All remain mandatory regardless of classification.

Defer separate infrastructure, generic recurrence/task engines and broad dashboards
indefinitely unless measurements justify them. Detailed performance tuning and
large-volume cancellation refactoring can follow the disabled prototype, subject
to R-13/16 production evidence. Full operator analytics and automated speculative
data repair are not MVP requirements. Do not defer consent, exceptions, approved
booked changes, notifications, pause/rebind correctness, authorization or accounting
because their UI/implementation can be small.

## 5. Revised dependency graph

```mermaid
flowchart TD
  A[Existing R-01/02/03 foundation] --> B[1. Guards, identity and coordination contracts]
  B --> C[2. Weekly setup and dated Slots]
  C --> D[3. Atomic allocation and waitlist integration]
  D --> E[4. Alternatives and confirmation]
  B --> F[5. Closure, booked changes and notices]
  D --> F
  E --> G[6. Production execution and activation evidence]
  F --> G
  Q[Scoped queries, UI, tests and docs with each slice] -.-> C
  Q -.-> D
  Q -.-> E
  Q -.-> F
```

The graph is delivery order, not the old cyclic requirement that every lifecycle
service be finished before any weekly template can be built. Define shared guard
contracts early; implement each writer before enabling generation. R-13 is not a
prerequisite for building R-12's bounded closure. R-14 reuses existing fencing;
R-15 deployment proof follows executable handlers. These are technical sequencing
recommendations and do not change approved policies or close finding IDs.

## 6. Genuine blockers and review limits

For safe feature construction, the missing core is trusted new-caller authority,
recurring identity/state, atomic linkage/coordination, bounded materialization and
ordered allocation, alternatives, booked closure and customer/Staff controls.
These can use the current backend and Firestore. A reliable time trigger and SMTP
runtime readiness are additional activation dependencies, not reasons to build a
new scheduling platform.

Verified here: the named source functions, routes, validation, Firestore rule/index
declarations, existing tests and four approved documents; R-02/R-03 have reduced
the older audit's foundation gaps. Assumed future approach: owner-embedded work,
consolidated notification records and the six-slice packaging above; exact queries
and budgets must be validated during their implementation. Not verified: current
hosting plan, live indexes/data, active cron/credentials, provider delivery or new
recurring behavior. No tests, typecheck, lint or build were executed for this
documentation-only review. No code/tests, Firebase configuration/rules/indexes,
deployment or production data changed. Stop for product-owner review.
