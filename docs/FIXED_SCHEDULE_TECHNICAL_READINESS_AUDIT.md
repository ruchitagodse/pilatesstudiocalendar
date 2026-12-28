# Fixed Weekly Schedules — technical readiness audit

Current authorization/status: Slice 6 local execution wiring and readiness evidence,
2026-11-26, are recorded in §7o. Earlier implementation stop statements below are
historical. R-01/02/03 and Slices 1–5 are preserved; D-FWS-01–22 remain approved.
No deployment, cloud index mutation, provider send or production activation occurs.
Subsequent read-only deployment checklist evidence and concrete setup blockers are
recorded in §7p; no deployment authorization was exercised during that preflight.
Subsequent testing-index/Preview-secret/protected-deployment authorization and
actual execution are recorded in §7q; production generation is not enabled.
Subsequent fixed-module UI corrections and protected Preview update are recorded
in §7r. Production readiness/activation gates remain separate.

R-02-B authorization addendum, 2026-11-23: the product owner has now explicitly
approved all six recommendations from the approval discussion, including the
prospective receipt schema/server issuance and the legacy retry exception. The
previous Phase A stop gate is historical and superseded. R-02-B implementation
and its local verification are recorded in §7d; §7c remains historical.
All D-FWS-01–22 remain unchanged. That B authorization excluded C/D and release;
C was separately authorized (§7e). The later D closure review is documented in
§7f; it does not authorize remediation, another R-item or release.

Audit date: 2026-11-23; refreshed after R-01, with separately authorized R-02-A
implementation evidence added below.
Repository: `C:\Ruchita\booking`.
Scope: repository inspection and documentation only. No application tests, lint,
typecheck, build, emulator, live database, provider, hosting or deployment checks
were executed DURING THIS AUDIT REFRESH. Prior R-01 execution evidence is recorded
separately below. No application, rules, indexes, configuration or data was changed
by this audit; the earlier authorized R-01 code/test change is preserved.
The later R-02-A implementation DID change its explicitly listed source/tests and
run local verification; §7b separates that work from the documentation-only audit.

## 1. Readiness verdict and evidence boundaries

**NOT READY to enable recurring generation.** The ordinary Booking/accounting
foundation is reusable, but recurring entities, source-transaction integration,
durable processing and operational delivery are incomplete. Source defects below
must be addressed before this foundation is extended. This is an engineering
readiness verdict, not a request to reconsider any business policy.
The register retains 21 stable finding IDs. R-01, R-02 and R-03 are RESOLVED
LOCALLY (historical severity BLOCKER); 18 remain OPEN: 8 BLOCKER, 8 HIGH and
2 MEDIUM. R-03 extraction/current-writer evidence is in §7i; R-04 and all
future recurring-caller integration/release gates remain OPEN.
R-02's A/B/C, D review, legacy follow-up and final closed-transaction recovery
are evidenced in §7b–7h. The accepted local closure and 232-case current run are
in §7h; older declined/failed runs and lost-console limits remain historical.
This does not establish deployment or recurring feature readiness.

All D-FWS-01–22 remain approved. The four approved Fixed Schedule documents govern
the feature; shared baseline rules continue to govern ordinary Bookings. This
audit cites FWS rules rather than selecting another policy. T-01–08 in the approved
specification remain stable; R-01–21 below expand those technical gates.

Evidence labels:

- **Verified source fact:** directly inspected repository implementation or test
  definition. This does not prove a test passes or a deployment has that code.
- **Inferred risk:** a scenario derived from those source facts; not a reproduced
  incident, measured exploit or confirmed production corruption.
- **Recommendation:** proposed smallest engineering change, not implemented here.
- **Unverified environment:** deployed scheduler, indexes, credentials, IAM,
  provider behavior, existing data quality and runtime limits were not inspected.
- **Prior execution evidence:** tests actually executed in the preceding R-01
  implementation task in this chat, distinguished from tests run now (none).
  Current source and test definitions were inspected again; prior results are not
  a fresh suite run, a production check or proof that all readiness gaps are closed.

Severity meanings: **BLOCKER** must be resolved before the dependent recurring
capability can be enabled; **HIGH** threatens correctness/security or required
operation and is a release gate; **MEDIUM** needs bounded integration/operational
work before release; **LOW** is noncritical follow-up. There are no LOW findings
in this scoped prerequisite register. Missing features are identified separately
from existing source defects; a blocker is not automatically a present-day bug.

## 2. Inspection map and reusable foundation

The repository contains Next.js Server Actions and Admin SDK transactions, not
an implemented Cloud Functions booking backend. `package.json` declares Next
16.3.6, Node 22.x and Vitest. Existing interactive components use React local
state and explicit route refresh/invalidation. Relevant inspected boundaries:

- Booking: `lib/bookings.ts` (`createBooking`, `cancelCustomerBooking`,
  `rescheduleCustomerBooking`, `getCustomerSchedule`, `getCustomerSlot`,
  `getCustomerBookingsPage`), `lib/booking-logic.ts`, `app/customer/actions.ts`.
- Subscription/accounting: `lib/entitlements.ts`, `lib/entitlement-logic.ts`,
  `lib/subscription-lifecycle-logic.ts`, `lib/customer-membership.ts`,
  `lib/studio-memberships.ts`, studio entitlement/customer subscription actions.
- Placement/calendar: `lib/schedule.ts`, `schedule-time.ts`, `schedule-window.ts`,
  `trainer-schedule*.ts`, `customer-calendar.ts`, studio/customer schedule pages.
- Attendance/Incidents: `lib/attendance.ts`, `attendance-logic.ts`, `incidents.ts`,
  `incident-logic.ts`, `app/attendance-actions.ts`, studio Incident actions.
- Queue/recovery: `lib/waitlist.ts`, `waitlist-logic.ts`, `waitlist-queue.ts`,
  `waitlist-recovery.ts`, `waitlist-recovery-tasks.ts`, studio/customer waitlist
  actions and `/api/internal/waitlist-recovery`.
- Authority/data: `lib/auth/server.ts`, `access.ts`, `validation.ts`, `team.ts`,
  `team-logic.ts`, `provisioning.ts`, `lib/firebase/{admin,reads,quota,pagination}.ts`,
  `firestore.rules`, `firestore.indexes.json`, `firebase.json`.
- Delivery: `lib/invitation-email.ts`, invitation template, festival worker/service,
  WhatsApp boundaries, both existing internal worker routes, `vercel.json`.
- Evidence/docs: approved Fixed Schedule package; PRODUCT, BUSINESS_RULES,
  ROLES_PERMISSIONS, FLOWS, UI, DATA_MODEL, ARCHITECTURE, ROADMAP, DECISIONS,
  STATUS, WAITLIST_RECOVERY, INVITATION_EMAIL, production/read-budget reviews;
  `package.json`, `vitest.config.ts` and relevant `tests/` definitions.

Refresh method: inventoried current source/configuration/tests and compared content
fingerprints against the pre-R-01 implementation baseline retained in this session.
The only differences in inventoried application/service/test/script/root source
were `lib/entitlements.ts` and the added `tests/subscription-renewal.emulator.test.ts`.
Reinspected the renewal changes, financial intent/cancellation paths, authority,
placement/validation boundaries, queue/lease protocol, cron/config/index declarations,
notification transport, test configuration and approved decision/rule references.
Previously inspected unchanged source remains evidence for the retained findings;
this is not a claim to have exercised every route or queried a deployed database.

Verified reusable invariants:

1. `createBooking` reads Slot, customer context, duplicate query and subscription
   in one transaction; writes Booking, Slot confirmed count, available/reserved
   balance, reservation ledger and audits together. Concurrent contenders share
   Slot/subscription reads and writes. This supports final-seat/last-session safety;
   it is not proof of every new recurring race.
2. Creation eligibility is checked at reservation time, not against session date
   versus subscription expiry. Confirmed reservations survive ordinary expiry.
3. Customer free cancellation resolves one reservation; late cancellation consumes
   it and creates the deterministic Incident. `rescheduleCustomerBooking` moves
   the existing reservation reference to a new Booking without a second debit.
4. `markAttendance` consumes the reserved unit, not a second available unit.
   Corrections and Incident reversals have their existing distinct authority.
5. Waitlist promotion atomically creates an ordinary Booking/reservation. Its
   entry/cycle-derived operation identity preserves prior-cycle history.
6. `createSlot`/`updateSlot` coordinate trainer placements through a transactional
   `members/{trainerUid}.scheduleRevision` write, including empty overlap queries.
7. Seat-opening operations persist waitlist tasks in their source transaction;
   post-commit recovery failure does not undo the customer action.
8. Browser Firestore is deny-all. Session resolution independently verifies the
   membership index against the tenant membership. Admin SDK operations bypass
   those browser rules and must supply their own current authority checks.

## 3. Technical barrier register

### R-01 — Due lifecycle and renewal use inconsistent state — BLOCKER

Status: **RESOLVED — local implementation and prior executed regression evidence.**
Severity above is historical and excluded from the open BLOCKER count. No fix is
made or reauthorized in this documentation task.

- **Affected:** `lib/entitlements.ts` `SubscriptionLifecycleResult` (:30),
  `expireSubscriptionInTransaction` (:32), `expireSubscriptionIfDue` (:54),
  `readCustomerSubscription`, `provisionSubscription` and assignment/renewal callers;
  `tests/subscription-renewal.emulator.test.ts`. Read consumers include
  `lib/studio-memberships.ts` and the existing customer subscription view.
- **Current, verified:** the private helper returns typed `{status, changed}`.
  Provisioning uses resulting `lifecycle.status`, not the original snapshot. The
  public due helper returns the successful transaction attempt's `changed` boolean,
  preserving read-side refresh on pause end as well as expiry. Existing tenant/
  customer query scope and deterministic new-subscription operation ID remain.
- **Gap/risk:** original defect was reproduced before the fix with
  `ACTIVE_SUBSCRIPTION_EXISTS` despite due expiry, rolling back the entire renewal.
  That path is now corrected. Still-valid active, paused and pause-ended records
  remain ineligible. No remaining R-01 source defect was identified in this refresh.
  Worker-triggered due reconciliation remains future R-09/14 work, not an excuse
  to mark recurring readiness complete.
- **Smallest change:** already applied in the preceding authorized task: return
  explicit lifecycle state and use it for renewal eligibility. The transaction's
  reads precede writes; staged expiry, new allocation and membership pointer commit
  together. No booking/attendance expiry rule, ledger semantics, subscription
  transfer, recurring binding or flexible booking policy changed.
- **Required evidence:** retained in §7: original red test; 16 new passing emulator
  cases covering due expiry/pause end, rejection, replay, concurrent renewal/expiry,
  isolation, rollback, pause/resume, cancellation and original-funded attendance;
  96 passing tests across 10 source suites and successful typecheck. No tests were
  rerun here. A combined booking-versus-renewal interleaving remains useful shared
  writer regression work under R-03/19; ordinary booking accounting regressions
  passed, but no claim is made that the exact combined interleaving was executed.
- **Dependencies/policy:** completed local foundation prerequisite; T-01,
  FWS-05/06/18. Not a pending implementation task or proof of production rollout.

### R-02 — Operation identity does not bind full financial intent — BLOCKER

Status: **RESOLVED LOCALLY — R-02 source/closure gates passed (§7h).**
Receipt intent binding, approved legacy compatibility, effect/retry protection and
the final two concurrency regressions are verified in the 232-case combined run.
R-01/A/B/C are preserved. This is local closure for current implemented writers,
not production rollout or an authorization to introduce recurring operations.
The source/gap narrative below is the original audit baseline; later §7b–7h
supersede it for implemented protections and actual execution evidence.

- **Affected:** `lib/booking-logic.ts:41` `bookingDocumentId`/`bookingPaths`;
  `lib/bookings.ts:220` `createBooking`, `:326` `cancelCustomerBooking`, `:372`
  `rescheduleCustomerBooking`; `lib/entitlements.ts` provisioning/adjustment retries.
- **Current, verified:** Booking ID includes Slot/customer/operation; creation
  ledger ID remains `reservation-{operationId}` within the subscription for
  compatibility. R-02-A now reads that ledger key before writes, throws typed
  `ReservationOperationConflictError` for an occupied key on a new Booking path,
  and writes the reservation using transaction `create`. Original-Booking retries
  still return before this guard. Cancellation still looks up
  `cancellation-{operationId}` and can return idempotently without validating its
  Booking reference. Reschedule replay returns the prior destination without
  comparing the requested target. Provision/adjustment retries similarly do not
  consistently validate every original request field.
- **Gap/risk:** BEFORE R-02-A, reusing a UUID for two different Slots on one
  subscription could debit twice and overwrite reservation history. The new guard
  addresses that ledger-key collision; §7b records an actual failing-before test
  and passing sequential/concurrent verification. Still unresolved: different Booking
  cancellations sharing a UUID can return a misleading success. A recurring ID
  containing revision/subscription/run would create analogous duplicate effects.
  Those remaining paths are source-inferred, not reproduced production damage.
  Binding an operation across different subscriptions is not provided by this
  subscription-scoped collision guard and remains broader intent work.
- **Smallest change:** R-02-A uses an atomic existing-key check/create precondition
  without new IDs, collections or migrations. Full intent work remains a proposed
  immutable transactionally read operation receipt scoped to
  tenant/actor/action and bound to complete intent (source, target, customer,
  subscription and consent/cycle where applicable). Replay only the same intent;
  reject mismatches. Create ledger effects with collision protection. Preserve
  legacy references and reschedule MOVE semantics; do not rewrite old entries.
- **Required evidence:** same operation/different Slot, cancellation Booking,
  reschedule target, adjustment amount and renewal customer tests; concurrent
  same-intent replay; replay after cancel/attendance returns history without
  resurrection. Assert ledger reference identity, amounts, count and balances.
  Creation collision/ordinary retries and two-request races are now evidenced in
  §7b; cancellation/reschedule/renewal/adjustment intent-conflict coverage is NOT
  claimed complete. Passing ordinary regressions does not resolve those gaps.
- **Dependencies/policy:** before shared kernel and any automatic writer; T-02/03,
  FWS-15/18. A malicious/reused intent is not legitimate flexible behavior.

### R-03 — Shared reservation kernel and ownership validation — BLOCKER

Status: **RESOLVED LOCALLY for the shared accounting extraction/current writers.**
R-04 remains an independent authority/release gate; no new worker, staff or
alternative authorization entry point is introduced by this extraction.

- **Affected:** `lib/reservation-accounting.ts`: `prepareNewReservation`,
  `readHeldReservation`, `stageReservationMove`, `stageReservationResolution`;
  `lib/bookings.ts`: create/cancel/reschedule; `lib/waitlist.ts`:
  `promoteOneWaitlistEntry`; `lib/attendance.ts`: `markAttendance`;
  `lib/entitlements.ts`: immediate `cancelSubscription`.
- **Original verified gap:** creation/promotion duplicated financial writes;
  creation could follow a wrong-owner subscription pointer. Terminal operations
  checked reservation existence/action without proving original ownership/lineage.
- **Implemented boundary:** transaction primitives share creation and financial
  settlement, retaining existing caller authority, receipts, policy calculations,
  audit/incident writes and worker lease checks. Reads precede all staged writes.
  NEW reserves one session; MOVE retains original funding without a new debit;
  adoption is read-only validation; terminal resolution releases/expires/consumes
  the held reservation. Immediate cancellation projects several releases, then
  expires the final balance in its existing atomic transaction.
- **Ownership/lineage:** exact Studio document paths, subscription customer,
  Booking/subscription/reservation identities, reservation action/amount and root
  reference; reciprocal MOVE links and operation IDs; original Slot when stored;
  one live confirmed leaf per reservation; nonnegative integral counters.
  Missing historical redundant Slot/customer/Studio fields are derived from the
  scoped subscription and root Booking, not accepted as proof on their own.
  Missing root/action/amount or contradictory evidence fails `BOOKING_INVALID`
  without financial writes. Historical records are not rewritten.
- **Preserved:** persisted IDs/ledger shapes, R-02 create-only reservations,
  issued/committed receipt replay, original subscription funding after renewal,
  existing flexible eligibility/cutoffs and attendance-time expiry policy.
- **Verification/evidence:** §7i records the authorized combined run and its
  limits. New emulator cases exercise owner/path corruption, MOVE history,
  expiry/renewal, pause, adoption, multi-release cancellation and manual/promotion
  final-seat/last-session races. Fixed/alternative callers do not exist yet;
  their integration/race proof remains required under R-06/07/08/10/19.
- **Dependencies/policy:** R-01/02 contracts preserved; R-04 remains mandatory
  before exposing unattended/new authority callers. This explicitly authorized
  extraction uses existing entry points ahead of that later integration gate;
  it does not claim R-04 completed. T-02, FWS-01/05/15/18 unchanged.

### R-04 — Current transactional authority is not uniform — HIGH

Status: **OPEN — partial local implementation.** Slice 3 adds secret-authenticated allocation dispatch, account preflight and per-effect current member/tenant/gate checks (§7l). Cross-service Auth revocation timing and release/new-caller coverage remain gates.

- **Affected:** `lib/auth/server.ts` `getCurrentPrincipal`/`requireWorkspace`;
  `lib/schedule.ts` `assertScheduleAuthority`, `readScheduleAuthority`,
  `createClass`/`updateClass`/`cancelSlot`; `lib/entitlements.ts`
  `requireEntitlementAuthority`, provisioning/cancel/pause/resume/adjust;
  `lib/team.ts` membership changes; `firestore.rules`.
- **Current, verified:** actions resolve a trusted Principal at request time.
  Slot creation/update reread actor and Studio inside the transaction; some class,
  cancellation and entitlement operations rely on the earlier Principal role
  instead of rereading the actor's current membership. `pauseSubscription` invokes
  lifecycle expiry in a separate transaction before checking target ownership.
- **Gap/risk:** role revocation after session resolution need not conflict with
  these mutations. Unattended processing cannot inherit a request's cached
  Principal. Browser deny-all rules cannot fix an Admin SDK authorization omission.
  Preauthorization lifecycle work can mutate a target before own-access validation.
- **Smallest change:** shared current Studio/actor/customer read guards inside
  source transactions; verify authority before target-related mutations. Trusted
  worker context derives tenant/type/owner from validated task path, never supplied
  browser IDs or a fabricated Principal. Retain Owner-only invitations and the
  distinct platform authority. Do not invent a new identity provider.
- **Required evidence:** role/Studio/customer revocation racing writes; cross-tenant
  and foreign-customer references; multi-role and platform-only rejection; no
  unauthorized side effects; missing/weak worker secret rejection; authorized
  task-path scope independent of forged payload IDs. Auth-account-disabled checks
  versus Firestore membership checks need an explicit technical verification
  contract; they are not one atomic cross-service transaction.
- **Dependencies/policy:** foundation/release gate; T-02/03/08, FWS-02/15.

### R-05 — Recurring identities, state and legacy ID compatibility absent — BLOCKER

Status: **OPEN — partial local implementation.** Slices 1–5 implement identities, occurrence axes, source/alternative attribution and closure/replacement/notice traceability (§7j–7n). Staging compatibility and activation evidence remain open.

- **Affected:** `lib/validation.ts` `bookingSlotIdSchema`, request/reschedule/
  waitlist/attendance schemas; `lib/booking-logic.ts` IDs; `lib/schedule.ts`
  operation-derived Slot IDs; existing Booking view types; `firestore.indexes.json`.
  No Weekly Series/fixed schedule/occurrence implementation was found in `lib/`
  or `app/` searches.
- **Current, verified:** public Slot IDs must be UUIDs. Booking IDs concatenate
  Slot/customer/operation; attendance Booking ID max is 200 characters and Incident
  IDs have separate limits. Existing optional recurrence metadata/guards do not
  exist. Existing one-off records must continue to work.
- **Gap/risk:** a naive `series-date` or hash Slot ID fails ordinary detail,
  booking, waitlist and attendance validation. Concatenated worker IDs can exceed
  downstream limits. One occurrence enum cannot safely encode stopped generation,
  expired offer and still-confirmed fulfillment simultaneously.
- **Smallest change:** choose a versioned, unambiguous deterministic tuple codec:
  Slot = tenant/Series/local date; occurrence = tenant/customer/Series/local date,
  independent of subscription/revision/run. Prefer deterministic UUID-compatible
  Slot identity to avoid broadening every public schema. Validate length end to
  end; preserve existing IDs. Add independent generation, offer and fulfillment
  axes and bounded immutable history, with explicit terminal/tombstone handling.
  Exact field/collection choices remain engineering design, not database changes.
- **Required evidence:** revision/renewal/retry identity stability; delimiter and
  length boundaries, long UIDs and promoted IDs; legacy metadata absent; dated
  cancelled Slot never recreated; state combinations and reverse attribution.
- **Dependencies/policy:** before materialization/source linking; T-03/05/07,
  FWS-08/14/15/18. Three distinct guards: customer/Slot, occurrence choice,
  Booking attribution; one guard cannot replace all three.

### R-06 — All source lifecycle writers need atomic occurrence integration — BLOCKER

Status: **OPEN — partial local implementation.** Slices 3–5 integrate ordinary, alternative and penalty-free studio cancellation through shared accounting/source transactions (§7l–7n). Release volume and staging evidence remain open.

- **Affected:** `lib/bookings.ts` create/cancel/reschedule; `lib/waitlist.ts`
  promotion; `lib/entitlements.ts` immediate cancellation; `lib/attendance.ts`
  mark/correct; `lib/incidents.ts` source/correction helpers; future closure.
- **Current, verified:** these writers know ordinary Booking/ledger state, not
  occurrence reverse linkage, permanent suppression or alternative fulfillment.
  Reschedule creates a target sharing the original reservation; it does not append
  a new reservation entry. Attendance/Incident have their own terminal history.
- **Gap/risk:** create-then-link can leave an orphan Booking after a crash; a
  customer cancel can be followed by automatic rebooking; reschedule can strand
  fulfillment on the old Booking; adoption/promotion races can fulfill twice.
- **Smallest change:** integrate trusted linkage/guards in SAME source transaction,
  including linked flexible/promoted Bookings. Read before staging writes; do not
  call a helper that reads after Incident/ledger writes have begun. Suppression is
  permanent while current target/history is separately maintained. Manual original
  booking/promotion can fulfill unresolved work without rewriting provenance.
- **Required evidence:** crash points at every write boundary; simultaneous manual
  original/alternative/promotion; cancel/skip/reschedule and retry; multi-hop target
  closure; historical replay after terminal states; source failure creates no
  suppression. Incident count and consumed balance remain exactly once.
- **Dependencies/policy:** R-02/03/05; T-02/03, FWS-08/09/14/18/20.

### R-07 — Automatic customer overlap needs a shared conflict protocol — BLOCKER

Status: **OPEN — partial local implementation.** Shared member revision and automatic-only overlap checks are preserved. Slice 5 creates separate reviewed replacements without moving confirmed customers (§7n); actual query/load evidence remains open.

- **Affected:** `lib/bookings.ts` creation/reschedule, `lib/waitlist.ts` promotion,
  `lib/attendance.ts` terminal transitions, `lib/entitlements.ts` booking voids;
  trainer protocol in `lib/schedule.ts:63`/`:98`/`:135` is a reusable precedent.
- **Current, verified:** ordinary Booking creation checks same-Slot duplication,
  not customer overlap. The trainer revision protocol applies to Slot placement,
  not customer reservations. No shared customer placement revision exists.
- **Gap/risk:** two automatic reservations on different Slots can both pass an
  outside-transaction empty overlap preview. A manual reschedule to an earlier
  start or a materialized Slot edit can race the same range. Capacity safety alone
  does not prevent customer overlaps.
- **Smallest change:** bounded transactional interval lookup plus a shared
  per-customer conflict document/revision touched by ALL placement-changing
  writers. Only automatic fixed reservations reject customer overlap; ordinary
  flexible and normal promotion retain eligibility. Use strict interval overlap,
  permitting adjacency. Customer partitioning and query coverage must be proved.
- **Required evidence:** empty-range races, two automatic overlapping Slots,
  automatic versus manual/reschedule/promotion, long intervals and adjacency.
  If manual wins first automatic rejects; later manual may overlap as approved.
  Re-run trainer overlap/tenant tests after placement helper extraction.
- **Dependencies/policy:** R-03/05/06; T-02/03/05, FWS-12/15.

### R-08 — Series placement, calendar exceptions and dated-change workflow — HIGH

Status: **OPEN — partial local implementation.** Slice 2 supplies weekly setup/materialization/exceptions and unbooked dated edits; Slice 5 adds reviewed booked cancellation/replacement and exception-aware lineage (§7k/7n). Unattended invocation and release evidence remain open.

- **Affected:** `lib/schedule.ts` `createSlot`, `updateSlot`, `cancelSlot`,
  `slotInstants`, `trainerOverlapQuery`; `lib/schedule-time.ts:2`
  `studioLocalInstant`; `subscription-lifecycle-logic.ts` calendar helpers;
  studio schedule actions/`ScheduleManager`.
- **Current, verified:** one-off placement checks future time/trainer conflicts;
  update protects capacity and booked experience. Local conversion rejects a
  nonexistent time by round trip but does not enumerate/reject multiple possible
  offsets for an ambiguous time. No Series, explicit holiday/absence record or
  effective-dated materialized-change workflow exists. Festival campaign data is
  unrelated to operational holidays and cannot be treated as a scheduling exception.
- **Gap/risk:** repeated materialization can duplicate Slots, silently propagate
  edits, choose an arbitrary DST offset or book across an exception race.
- **Smallest change:** bounded Series-to-Slot placement using ordinary trainer
  protocol, deterministic identities and exception dependency reads; separate
  template revision from explicitly confirmed dated changes. Add ambiguity
  classification and Staff-review state; do not change historical instants. Booked
  changes depend on closure/replacement reconciliation, never a snapshot patch.
- **Required evidence:** 28-calendar-day boundary, inclusive dates, local weekday,
  month/year/DST gap and fold, invalid date, no overnight, no silent propagation,
  exception/placement/booking races, capacity reduction and trainer conflict,
  terminal identity replay. Existing `tests/schedule.test.ts` gap case is not a
  fold test; use `schedule-overlap.emulator.test.ts` as placement regression base.
- **Dependencies/policy:** R-04/05/07/12; T-03/04, FWS-01/03/11/13/19.

### R-09 — Bounded recurring eligibility and earliest-affordable allocation — BLOCKER

Status: **OPEN — partial local implementation.** Slice 3 implements fenced ordered allocation, approved funding, horizon/notice, owned due lifecycle reconciliation and retryable eligibility outcomes (§7l). Execution/index/budget release gates remain open.

- **Affected:** future recurring service; `lib/entitlements.ts` lifecycle,
  balance and rebind sources; `lib/bookings.ts` ordinary eligibility;
  `lib/subscription-lifecycle-logic.ts`; existing recovery task infrastructure.
- **Current, verified:** no recurring candidate enumeration, one-per-customer
  approved enrollment, effective revisions, explicit renewal rebind, or customer
  task ordering exists. Ordinary booking only requires future start, not 24 hours.
- **Gap/risk:** parallel per-line workers can spend scarce balance on Friday
  before Tuesday, follow the newest subscription automatically, miss due lifecycle
  transitions, or apply the unattended cutoff to manual/promotion incorrectly.
- **Smallest change:** one bounded, fenced allocation stream per customer with
  stable start/Series/occurrence ordering and explicit approved binding. Recheck
  current eligibility, fixed state, exception, capacity and `>=24 elapsed hours`
  on each financial transaction attempt within the 14-calendar-day window. New
  writes cannot depend on cached read models. Record business outcomes, advance
  checkpoints without hiding unresolved work, and enqueue balance/resume/rebind
  work durably plus periodic repair. No confirmed booking displacement.
- **Required evidence:** exactly 24h versus just below; expiry at reservation-time
  boundary and post-expiry session preservation; one remaining session across two
  lines; pause/rebind races; overlap/full/missing outcomes; missed ticks and partial
  recovery; unchanged manual/alternative/promotion cutoffs.
- **Dependencies/policy:** R-01–08/10/14/16; T-01–05, FWS-03–11/15.

### R-10 — Queue-first coordination and consent/promotion races — BLOCKER

Status: **OPEN — partial local implementation.** Slice 4 adds explicit cycle-bound withdrawal in the alternative transaction, original-winner checks and retained-entry promotion coverage (§7m), preserving Slice 3 queue-first allocation. Release evidence remains open.

- **Affected:** `lib/waitlist.ts:18`/`:19` join/withdraw, `:66` promotion,
  `:126` bounded promotion wrapper; `lib/waitlist-recovery.ts:42` `runClaim`,
  `:60` `tryRecoverWaitlistSlot`; `waitlist-recovery-tasks.ts` enqueue.
- **Current, verified:** promotion reads FIFO queue batches of 10 and creates one
  ordinary Booking transactionally. Entry ID is reused across explicitly joined
  cycles, with `operationId`/creation timestamp identifying the promotion cycle.
  Best-effort recovery returns no completion proof to a new allocator. The bounded
  wrapper can reach its budget without communicating a complete drained queue.
  Full/empty/nonpublished results are not recurring occurrence outcomes.
- **Gap/risk:** simply calling recovery then allocating can jump a remaining
  eligible queue after failure/budget exhaustion. Separate withdrawal and target
  booking can cancel an entry without obtaining the alternative or race promotion.
- **Smallest change:** explicit transactional queue/recovery coordination before
  automatic allocation; verify queue state at the final allocation boundary, not
  only earlier in a worker pass. Shared occurrence guard in manual original and
  promotion; atomic consent-bound withdrawal and target fulfillment. Full original
  result persists permanent automatic suppression plus separate offer state.
  Do not add a queue gate to existing flexible booking or auto-enroll anyone.
- **Required evidence:** long ineligible queues, queue changes between drain and
  allocation, recovery failure/exhaustion, original promotion winning first,
  alternative winning with/without consent, withdrawn/rejoined cycle, existing
  original Booking despite full count. A retained-entry later promotion is an
  independent Booking and never overwrites accepted alternative fulfillment.
- **Dependencies/policy:** R-02–06/14; T-02–04, FWS-04/08/14/17/20.

### R-11 — Alternative discovery and trusted acceptance are new capabilities — HIGH

Status: **OPEN — partial local implementation.** Slice 4 implements paginated non-reserving discovery, planned exclusions, strict deadline/receipt acceptance and exclusive existing-Booking adoption (§7m). Local evidence and production query/index/browser acceptance gates are distinguished there.

- **Affected:** `lib/bookings.ts:129` `getCustomerSchedule`, `:153`
  `getCustomerSlot`, creation kernel; `app/customer/actions.ts`; future offer
  service/UI; `lib/validation.ts` and approved schedule dependency representation.
- **Current, verified:** schedule discovery fetches only the first 60 future Slots;
  booked/waitlisted markers use separate 50-row limits. No offer deadline,
  consent-bound acceptance, relevant configuration fingerprint or exclusive
  attribution exists. Those UI limits are not a complete alternative search.
- **Gap/risk:** naive reuse reports no alternatives despite later suitable Slots,
  offers another planned occurrence before materialization, holds balance at
  preview, or lets stale/different-target clicks book twice. A local check cannot
  prove exact physical commit-time expiry.
- **Smallest change:** bounded paginated 14-day discovery and approved two-tier
  ranking, excluding other planned occurrences from the effective pattern, not
  just materialized documents. Listing has no reservation effect. Explicit final
  acceptance transaction rechecks all guards, eligibility, relevant dependencies
  and trusted time `< min(fullAt+24h, originalStart)` each attempt. Store immutable
  deadline/receipt and commit audit time. Existing unassigned target adoption has
  zero financial effect; no fallback selection, hold or automatic queue enrollment.
- **Required evidence:** more than 60 Slots; unavailable versus lookup-error;
  planned Friday exclusion without document; final-seat race; two targets/one
  occurrence and two occurrences/one Booking; acceptance equality/expiry during
  retry; unrelated revision preserves offer, relevant change closes it; refresh
  cannot extend deadline; manual original closes it atomically.
- **Dependencies/policy:** R-02–06/10/16; T-02/03/05, FWS-14/17/20.

### R-12 — Booked studio closure requires recoverable source barriers — BLOCKER

Status: **OPEN — partial local implementation.** Slice 5 implements leased barrier-first original-funding settlement, queue/occurrence reconciliation, replacement review and atomic notice intent (§7n). Local verification is separate from activation/index/load/provider gates.

- **Affected:** `lib/schedule.ts:143` `cancelSlot` (rejects ANY Booking history),
  `updateSlot`; booking creation/cancel/reschedule; waitlist promotion and closure;
  `lib/attendance.ts` `assertAttendanceSlot`, mark/correct; subscription cancellation
  and future materialized changes; `lib/booking-logic.ts` cancellation calculations.
- **Current, verified:** cancellation rejects even terminal Booking history. With
  no history it sets cancelled but does not reconcile existing waitlists. Normal
  customer cancellation is cutoff/penalty-based; it does not implement Studio
  closure restoration or a closure-in-progress guard. Attendance checks published/
  completed, so a new internal closure marker must also be respected explicitly.
- **Gap/risk:** bulk calling customer cancellation produces late penalties and
  Incidents; setting Slot status alone strands reserved balance; create/promote/
  reschedule/attendance can race partial closure. A stale restoration decision can
  return expired sessions or credit a renewed subscription.
- **Smallest change:** authorized idempotent closure source transaction blocks ALL
  new placement/promotion and competing normal mutation, persists bounded work.
  Per-reservation transactions resolve original funding once, update count,
  Booking/occurrence/audit and notification intent together. Fresh effective expiry
  and status govern release: paused restore remains unusable, expired retains
  expiry treatment. Close queue without promotion; preserve prior terminal history.
- **Required evidence:** crashes after barrier/every reservation; cancellation/
  attendance/renewal/expiry/subscription-cancel races; no penalties/Incidents;
  original valid/paused/expired/inactive funding; negative-count and duplicate
  release prevention; queue closure beyond one batch; materialized replacement
  fails without silently moving existing Bookings. Email failure cannot roll back.
- **Dependencies/policy:** R-01–06/10/13/14/17; T-02–04/06, FWS-13/18/19.

### R-13 — Existing immediate subscription cancellation is unbounded — HIGH

Status: **OPEN.**

- **Affected:** `lib/entitlements.ts:145` `cancelSubscription`, lifecycle expiry,
  pause/resume, adjustment; `lib/bookings.ts` cancellation; future closure service.
- **Current, verified:** immediate cancellation reads EVERY future confirmed Booking
  and its Slot/reservation then writes all releases, voids, ledger/audits, tasks
  and final expiry in one transaction. It has no pagination/budget. Ordinary free
  cancellation derives release versus expiry from effective end time; Studio
  closure additionally requires current lifecycle/status handling. Due processing
  can occur from read paths. No fixed-schedule suppression/rebind events exist.
- **Gap/risk:** the 14-day recurring horizon does not bound flexible Booking volume;
  a customer with many future reservations can exhaust transaction size/time/read
  budgets and fail the whole cancellation. Cloning that loop for whole-Slot/Series
  closure amplifies the problem. Restoring expired/inactive balance is unsafe.
- **Smallest change:** measure write/read budget and define a bounded recoverable
  cancellation protocol where needed, with an immediate trusted no-new-reservation
  barrier. Reuse per-reservation resolution and source linkage. Preserve BR-09
  immediate cancellation semantics and original ledger ownership; explicitly
  distinguish ordinary expiry, pause and immediate cancellation. Do not silently
  leave a subscription bookable during staged work.
- **Required evidence:** large synthetic Booking sets beyond a single safe budget;
  interruption/retry; shared Slot contention; pause restores no spendable balance;
  expiry/renewal during reconciliation; previous subscription never credits current
  one; adjustment/resume triggers durable reconsideration without original-full retry.
- **Dependencies/policy:** R-01–06/14; T-01–04/05, FWS-05–07/09/13/18.

### R-14 — Lease settlement protection is not effect-transaction fencing — BLOCKER

Status: **OPEN — partial local implementation.** Allocation, closure and delivery now have owner/token/generation/effect fences and recovery paths (§7l/7n). External SMTP uncertainty is explicitly surfaced; actual host execution and release coverage remain open.

- **Affected:** `lib/waitlist-recovery.ts:12` `claim`, `:28` `settle`, `:42`
  `runClaim`, `:70` `processWaitlistRecovery`; `lib/waitlist-recovery-tasks.ts`;
  `lib/waitlist.ts:66` promotion; festival `claimTarget`/`finish` as another pattern.
- **Current, verified:** waitlist tasks have generation/token and a two-minute
  lease. `settle` rejects an obsolete owner, but `runClaim` passes only tenant,
  Slot and actor into promotion, not lease/generation. An obsolete claimant can
  still attempt another promotion before its final settlement is rejected.
  Existing Slot/subscription checks protect ordinary capacity; this is not evidence
  that current promotion overbooks. Tasks are bounded to 20 discoveries, 25 steps,
  45-second worker budget; immediate recovery has a short best-effort pass.
- **Gap/risk:** copying this as a recurring worker lets stale claims spend a
  customer's last session out of approved candidate order. A post-commit fire-and-
  forget enqueue can be lost, and an advanced cursor can hide unresolved work.
- **Smallest change:** distinct typed tasks for materialization/allocation/closure/
  delivery; validate owner token/generation inside EACH effect transaction along
  with state/eligibility. Durable immediate tasks are written with relevant source
  changes, periodic repair covers interruption, checkpoints preserve deferred work.
  Use bounded work/backoff and transaction-safe errors; no network inside callbacks.
- **Required evidence:** suspend old claimant, supersede/expire its lease, then
  resume and verify zero obsolete effects; two workers; source commits then process
  dies; quota failure, backlog and starvation; retry cannot reallocate terminal
  occurrences. Existing recovery tests cover settlement protection, not all these
  new effect-fencing/candidate-order guarantees.
- **Dependencies/policy:** R-02–06; T-03/04, FWS-07/15.

### R-15 — No verified unattended recurring scheduler — BLOCKER

Status: **OPEN.**

- **Affected:** `vercel.json`; `/api/internal/waitlist-recovery/route.ts` GET
  (`runtime=nodejs`, `maxDuration=60`), `/api/internal/festivals/route.ts` GET;
  worker implementations; `docs/STATUS.md:21`, `docs/WAITLIST_RECOVERY.md` rollout.
- **Current, verified:** repository cron declarations target the two existing
  workers EVERY MINUTE. Neither is recurring allocation. Both authenticate a
  sufficiently long CRON_SECRET. STATUS records a Preview deployment without
  executing cron and a historical Hobby rejection of minute schedules. The audit
  has not checked the current hosting plan, active schedules or secrets.
- **Gap/risk:** route/config presence is mistaken for a functioning 15-minute
  service; catch-up misses the 24-hour boundary; existing queue recovery never runs.
  A serverless post-response promise is not durable immediate processing.
- **Smallest change:** select a supported scheduler/worker execution target and
  explicitly wire the approved 15-minute sweep plus durable relevant-event tasks.
  Keep existing worker responsibilities separate; do not alter minute queue cadence
  by assumption. Validate authentication, duration, pagination, lease recovery,
  network access and invocation budget on the selected environment.
- **Required evidence:** staging invocation logs across multiple scheduled ticks,
  actual task progress, invalid secret rejection, missed-tick recovery, backlog
  latency measurements, cross-tenant fairness and alerting. No provider capability,
  cron deployment, secret availability or SLA is asserted by this audit.
- **Dependencies/policy:** operational work can be planned alongside foundation;
  R-14 before end-to-end proof; T-04/08, FWS-03/15.

### R-16 — Query/index design and budgets do not yet cover recurrence — HIGH

Status: **OPEN — partial local implementation.** Slice 3 implements bounded allocation/offer/queue/overlap/discovery queries locally (§7l). No indexes or configuration changed; staging indexes, production query coverage and measured budgets remain open.

- **Affected:** `firestore.indexes.json`, `lib/firebase/{reads,quota,pagination}.ts`,
  `lib/bookings.ts` schedule/duplicate queries; `app/studio/schedule/page.tsx`;
  future occurrence/task/exception/offer queries; `scripts/audit-firestore-reads.mjs`.
- **Current, verified:** 22 composite indexes are declared, including existing Slot,
  subscription, Booking, waitlist, collection-group waitlistRecovery state/dueAt
  and festivalRuns queries. No recurring entities' indexes are declared. Duplicate
  Booking queries in mutation paths retrieve all same-customer/Slot history.
  Studio schedule pages Slots at 40 but reads complete active Class/trainer lists.
  Quota guard is process-local failure backoff, not a durable worker retry service.
- **Gap/risk:** new queries fail or scan too much; a 60-row UI window is reused as
  generation completeness; unbounded history and per-candidate ownership lookups
  amplify contention/cost. Emulator success alone is not index-readiness evidence.
- **Smallest change:** query matrix for each bounded traversal and guard: due work,
  customer ordering, Series materialization, intervals/exceptions, open offers,
  closure pages and notification attempts. Document owner/scopes, cursor/tie-breaker,
  predicates, budgets and required indexes with the future code slice. Separate
  singleton duplicate guards from unbounded historical explanation queries.
  No index creation/change is performed in this audit.
- **Required evidence:** representative read/write counts, long-history fixtures,
  equal timestamps/cursors, query completion with paging and deferred work;
  separately authorized staging index readiness/query explain or measured query
  evidence, quota/outage recovery and contention tests. Do not claim indexes are
  absent from or ready in the deployed database based on repository declarations.
- **Dependencies/policy:** design alongside R-05/07/08/11/14/17; T-05/08, FWS-15.

### R-17 — Required notification outbox and cancellation email retries absent — HIGH

Status: **OPEN — partial local implementation.** Slice 5 implements consolidated in-app/email intent, capped retries, dispatch recovery, uncertain-result review and Staff failure visibility (§7n). SMTP runtime/host/index/staging evidence remains open; no inbox guarantee.

- **Affected:** `lib/invitation-email.ts` `emailTeamInvitation`/`invitationOrigin`,
  invitation template, `lib/festivals/worker.ts` send/claim/finish,
  `lib/studio-activity.ts` activity display, customer/studio views and future closure.
- **Current, verified:** invitation SMTP uses Nodemailer after invitation commit,
  records attempting/submitted/unconfirmed, returns false without configuration,
  and has NO automatic retry. Festival delivery is WhatsApp campaign-specific;
  its retry/unknown semantics are not the approved cancellation-email protocol.
  Activity history and transient success messages are not a customer notification
  outbox. No recurring/cancellation notification service or Staff failure board found.
- **Gap/risk:** closure succeeds without required email/in-app intent, retries
  repeat finances, parallel sends exceed budget, or SMTP timeout is reported as
  proven inbox delivery. Sender credentials/authentication in historical docs do
  not prove current environment readiness or an actual delivered cancellation.
- **Smallest change:** durable per-outcome/recipient/channel intent created with
  source cancellation, bounded send-attempt records/lease, initial plus at most
  THREE failed-email retries with increasing configured delays. Reuse transport/
  safe templating patterns, not invitation token logic or festival audience data.
  In-app routine outcomes, Staff failure visibility/alerts and honest uncertain
  provider state. Keep delivery outside financial transactions; never auto-compensate.
- **Required evidence:** source-commit crash, duplicate event/worker, exact attempt
  cap/backoff, failed/unknown sends, missing configuration, template escaping,
  tenant/customer recipient isolation, Staff alert and receipt status. Controlled
  staging send only when authorized; SMTP acceptance does not prove inbox arrival.
- **Dependencies/policy:** R-04/05/12/14/16; T-06/08, FWS-16/17.

### R-18 — Customer/staff read models and operational UI absent — MEDIUM

Status: **OPEN — partial local implementation.** Slices 2–5 supply setup, alternative confirmation, reviewed closure/replacement, customer notices and Staff recovery/failure views (§7k–7n). Authenticated browser/staging acceptance remains open.

- **Affected:** `app/customer/page.tsx`, `bookings/page.tsx`, `slots/[slotId]/page.tsx`,
  `app/components/customer-schedule.tsx` `CustomerSchedule`, `booking-confirmation.tsx`
  `BookingConfirmation`, `booking-management-actions.tsx` `BookingManagementActions`,
  customer subscription actions; studio Schedule/Customers/Subscriptions/Waitlist/
  Attendance pages, `schedule-manager.tsx` `ScheduleManager`, `studio-activity.ts`.
- **Current, verified:** screens show ordinary dated availability, confirmation,
  Bookings, subscription controls and one-off management. No preference approval,
  effective revisions/rebind, three-axis occurrence status, alternative consent,
  Staff exception/change impact or cancellation-email failure workflow exists.
- **Gap/risk:** customers mistake preferences for guaranteed seats or assume pause
  cancels Bookings; missing consent is hidden; staff cannot see partial failure.
  A second roster/count would diverge from the ordinary Booking source.
- **Smallest change:** add narrowly scoped read models/actions/components beside
  flexible flow, using ordinary Booking lists and conditional source links. Show
  advisory availability, pending/partial/unfulfilled states, timezone, explicit
  confirmation and unchecked withdrawal consent. Own controls and Staff approvals
  follow existing verified role routes; invitations remain Owner-only.
- **Required evidence:** authenticated mobile/keyboard/error/loading/empty states,
  failed-versus-no-results distinction, stale confirmation response, pause/expiry/
  rebind/closure status, trainer ordinary roster and exact single counts. Extend
  existing UI tests but also exercise real session/action boundaries in staging.
- **Dependencies/policy:** ship with owning service slices, before release;
  T-07/08, FWS-02/08/10/11/14/16/17/19/20.

### R-19 — Tests provide a foundation, not recurring readiness evidence — HIGH

Status: **OPEN.**

- **Affected:** `tests/booking.test.ts`, `entitlements.test.ts`,
  `subscription-lifecycle.test.ts`, `firestore-emulator.test.ts`,
  `booking-membership-regressions.emulator.test.ts`, `schedule-overlap.emulator.test.ts`,
  `waitlist-recovery.emulator.test.ts`, `attendance-roster.emulator.test.ts`,
  `waitlist-views.emulator.test.ts`, auth/access/validation and UI tests;
  `vitest.config.ts`, `package.json`, `tests/firestore-policy.test.ts`.
- **Current, verified:** pure logic, route mocks, UI/static checks and actual Admin
  SDK emulator tests exist. Integration suites skip unless the emulator host is
  localhost; fixtures use `demo-studioflow`. Some final-seat tests are pure
  calculation tests, while `firestore-emulator.test.ts` also has a real simultaneous
  SDK final-seat test. Source policy rejects global polling/browser listeners and
  unguarded SDK reads/transactions. No Fixed Schedule test implementation found.
- **Gap/risk:** a normal `npm test` run can skip integration yet appear green;
  Admin SDK tests do not prove client rules. Historical STATUS pass counts do not
  establish the present checkout or future recurring implementation. Emulator
  tests alone do not prove deployed indexes, scheduler or provider behavior.
  In the preceding R-01 run, substring file filters also discovered generated
  `.vercel/dev-source/tests` copies. Duplicate recovery suites raced the same
  collection-group task queue, yielding seven failures across source/generated
  suites. The clean run explicitly excluded `.vercel/**` and passed all 96 tests.
  `vitest.config.ts` currently excludes `.worktrees/**`, not that generated copy.
- **Smallest change:** each finding's regression tests plus a traceable AC-01–40
  evidence matrix; explicit integration executed/skipped counts, process exit,
  project/host isolation and preserved flexible baselines. Add end-to-end service
  fault injection and real authenticated UI checks; client-deny test only if
  tooling supports actual client rules, not an Admin assertion.
  Use source-only discovery and isolate shared task scans in future test runs;
  explicitly exclude generated deployment copies. A permanent runner exclusion
  or isolation change is future R-19 work, not part of this documentation refresh.
- **Required evidence:** future recorded unit/emulator runs and targeted concurrent
  interleavings, long-history/read budgets, malicious intent/tenant tests and staging
  operational evidence. This audit ran NONE of the application suites; §7 retains
  actual prior R-01 results without claiming all tests or recurrence are proven.
  Existing
  fixtures that fabricate a staff Principal without an actor membership must be
  corrected when transactional actor checks are added, not used to weaken checks.
- **Dependencies/policy:** evidence required for every slice; T-08 and all FWS rules.

### R-20 — Canonical documentation and compatibility alignment — MEDIUM

Status: **OPEN.**

- **Affected:** `docs/BUSINESS_RULES.md` BR-01/22, `ARCHITECTURE.md` intended shape,
  `DATA_MODEL.md`, `FLOWS.md`, `UI.md`, `ROLES_PERMISSIONS.md`, `ROADMAP.md`,
  `DECISIONS.md`, `STATUS.md`; approved four-document package.
- **Current, verified:** baseline still includes historical one-off-only scope,
  booked cancellation approval-required text and intended Cloud Functions shape.
  Approved extension already expressly supersedes those scope/policy restrictions;
  actual services are Server Actions/Admin SDK. Not all conceptual entity and
  operational UI references describe the forthcoming feature.
- **Gap/risk:** implementers follow obsolete restrictions or build a second backend;
  legacy records are silently assumed to have new fields; history/status claims
  become mistaken for verified current deployment.
- **Smallest change:** future implementation task aligns references to approved
  FWS IDs while preserving historical evidence/date and legacy optionality. Keep
  one rule authority per scope; do not reopen settled D-FWS decisions or change
  all public flexible eligibility to accommodate internal IDs.
- **Required evidence:** documentation cross-reference review and compatibility
  fixtures with absent recurring metadata and historical subscription/Booking
  records. Only the requested plan checklist is aligned in this audit; baseline
  documents and approved decision/rule/specification files remain unchanged.
- **Dependencies/policy:** before service rollout; T-07, FWS-01/15/18.

### R-21 — Operational flag, reconciliation and rollback are not implemented — HIGH

Status: **OPEN — partial local implementation.** Slice 3 rechecks the default-off Studio gate in every allocation transaction (§7l). No setter, production activation, route, scheduler or rollback evidence is supplied.

- **Affected:** `lib/provisioning.ts` lifecycle, `lib/team.ts` membership changes,
  existing worker routes, recurring/closure/delivery services not yet created,
  `lib/firebase/quota.ts`, studio operational views, deployment configuration.
- **Current, verified:** no per-Studio recurring enablement gate or recurring
  accounting reconciliation tool was found. Existing worker response counters,
  audit events and task errors are useful but do not expose recurring backlog,
  financial mismatch or notification exhaustion. Current source tree has many
  pre-existing modified/untracked files; git cleanliness is not a release baseline.
- **Gap/risk:** partial sprint exposure generates unexpected reservations before
  pause/closure/notifications work; rollback removes mandatory writer guards or
  abandons confirmed Bookings and reconciliation. Membership lifecycle changes
  have no durable recurring event integration yet.
- **Smallest change:** explicit trusted per-Studio NEW-generation flag checked in
  effect transactions, durable relevant-change intents, bounded operator reports
  for overdue work/counter/ledger/link mismatches. Stage features disabled until
  Sprint 6 evidence is complete. Rollback stops new generation, preserves ordinary
  Booking management and already-committed closure/delivery recovery; never roll
  back to writers bypassing guards. Define controlled code/release manifest later.
- **Required evidence:** flag/pause/deactivation races, stalled task alerts, bounded
  reconciliation detecting seeded mismatches without automatic speculative repairs,
  pilot rollback with valid Bookings, queued closure/delivery surviving disabled
  generation, and verified source/version/config manifest. No pilot enabled here.
- **Dependencies/policy:** foundations plus R-12/14/15/17/19; T-04/08, FWS-02/15/18.

## 4. Cross-writer transaction dependency checklist

These are required protocol integrations, not new eligibility policies:

- New manual/fixed/promotion/alternative reservation: shared capacity/balance,
  ownership, operation receipt and duplicate guard; relevant occurrence choice and
  attribution; customer placement revision. Automatic path alone adds fixed
  eligibility, queue-first proof, overlap, horizon and unattended notice checks.
- Existing Booking adoption: occurrence/attribution guards and receipt only for
  linkage; retain actual provenance/funding; no second capacity or ledger effect.
- Reschedule: source/target Slot, original reservation and placement guards,
  occurrence target/history and permanent source suppression atomically. No NEW
  reservation charge. Source/target closure barriers must both participate.
- Cancellation/attendance/subscription void/Studio closure: one reservation
  resolution and count/balance/Booking/audit change, correct linked occurrence
  state, closure protocol and recovery intent. Normal Incident rules stay distinct.
- Slot placement/change/exception: trainer revision and relevant operational
  configuration dependency; materialized changes are explicit. A whole-schedule
  revision alone must not expire an unrelated offer.
- Worker effects: source protocols plus current lease/generation/flag/eligibility
  checked inside every effect transaction. Retrying settlement is insufficient.
- Delivery: committed notification intent and bounded attempt lease, no financial
  writes or network calls from financial transaction callbacks.

All new transaction helpers must collect reads before staging writes, including
reads nested in existing Incident helpers. Contention on Slot/subscription/customer
guards is a correctness tradeoff to measure, not a reason to bypass the protocol.

## 5. Prioritized implementation dependency graph

Labels identify audit findings; arrows mean the target needs the source's contract
and evidence. UI/tests accompany each service slice; the final gate is not permission
to postpone them. Scheduler feasibility and query design can be investigated early
without enabling generation.

```mermaid
flowchart TD
  A[Completed: R-01 lifecycle and renewal]
  B[Completed locally: R-02-A/B/C/D and final recovery]
  B2[R-03 R-04 shared accounting and current authority]
  C[R-05 R-06 R-07 identities, source linkage and conflict guards]
  D[R-08 Series, exceptions and dated placement]
  E[R-10 R-11 queue coordination and explicit alternatives]
  F[R-14 R-15 fenced workers and verified scheduler]
  G[R-09 ordered bounded fixed allocation and subscription controls]
  H[R-12 R-13 recoverable financial cancellation and changes]
  I[R-17 notification outbox, retries and Staff alerts]
  J[R-16 queries and index readiness]
  K[R-18 R-19 R-20 R-21 UI, regression, alignment and release gates]
  A --> B
  B --> B2
  B2 --> C
  C --> D
  C --> E
  C --> F
  C --> J
  D --> G
  E --> G
  F --> G
  J --> G
  C --> H
  F --> H
  H --> I
  F --> I
  J --> I
  G --> K
  H --> K
  I --> K
  K --> L[Separately authorized pilot and release]
```

Suggested delivery order preserves the approved implementation plan: Sprint 2
foundation (R-01 and R-02-A completed; remaining B2/C and alignment pending; R-02 closed locally); Sprint 3 placement/
worker (D/F with query design); Sprint 4 complete allocation plus alternatives (E/G); Sprint 5 own
controls/subscription integration; Sprint 6 booked closure/delivery and release
proof (H/I/K). Closure barrier contracts and permanent source suppression belong
in the foundation even when their later UI is unfinished. All customer production
generation remains disabled until the complete release gate. R-16 query design,
R-18 UI and R-19 tests are cross-cutting, not deferred cleanup.

R-01/02 are complete locally. The separately authorized R-03 extraction (§7i)
uses existing guarded entry points and preserves their transactions. R-04 remains
a mandatory authority contract before NEW unattended/alternative/staff callers
are exposed; it is not completed by the extraction. The grouped graph describes
that integration/release dependency, not a requirement to reimplement authority
as part of R-03.

## 6. R-02 sequence — locally complete; final evidence in §7h

R-02-A collision protection is complete locally (§7b). Its smallest safe solution
uses the EXISTING subscription ledger key; no generalized receipt schema was needed
for this slice. The earlier receipt proposal remains technical design for full
intent validation, not a requirement to introduce a broader schema prematurely.

- **R-02-B, implemented locally (§7d):** full operation-intent validation across applicable action types
  and fields: creation, cancellation, reschedule, provisioning/renewal and adjustment.
  Receipt replay versus conflict, original funding/cross-subscription binding and
  the approved evidence-only legacy exception are implemented; verification and
  exact limits are recorded in §7d.
- **R-02-C (implemented locally, §7e):** broader conflicting-intent/concurrency hardening beyond the two
  createBooking race scenarios tested in R-02-A. Specify and test the affected
  source writers; ordinary regression passes are not evidence of every interleaving.
- **R-02-D (review and local closure complete, §7f–7h):** parent R-02 closure/evidence review after applicable B/C work,
  including operation/target consistency and no history resurrection. No completion
  claim for future alternative consent/occurrence behavior before its owning slice.

R-03 accounting extraction, R-04 authorization changes, recurring identities,
allocation and infrastructure remain separate. Business decisions remain approved;
The subsequent six-recommendation approval superseded the legacy/schema gate
(§7c); B implementation and compatibility behavior are now recorded in §7d.
R-02-C is implemented locally (§7e); the later legacy/recovery fixes and final
passing combined run close the local R-02 gates (§7h). No D-FWS policy reopened.

## 7. Prior executed R-01 evidence — not rerun during this audit

The following commands/results were observed in the preceding authorized R-01
implementation task in this same session. Fixtures used localhost Firestore and
the demo project; production data was not involved. The prior emulator was stopped.

```powershell
firebase emulators:start --only firestore --project demo-studioflow
$env:FIRESTORE_EMULATOR_HOST='127.0.0.1:8088'
npm test -- tests/subscription-renewal.emulator.test.ts -t 'renews a due-active subscription without an intervening lifecycle read'
```

Before fix: exit 1, one expected failure `ACTIVE_SUBSCRIPTION_EXISTS`, 15 cases
filtered out by the explicit test-name selector. This reproduced the source defect.

```powershell
npm test -- --exclude '.vercel/**' tests/subscription-renewal.emulator.test.ts tests/entitlements.test.ts tests/subscription-lifecycle.test.ts tests/booking.test.ts tests/firestore-emulator.test.ts tests/booking-membership-regressions.emulator.test.ts tests/waitlist-recovery.emulator.test.ts tests/attendance.test.ts tests/attendance-roster.emulator.test.ts tests/incidents.test.ts
npm run typecheck
```

After fix: source-only run exit 0, 96 tests/10 files passed, none skipped; includes
all 16 new R-01 cases. Typecheck exit 0. The initial broader command without the
`.vercel/**` exclusion ran 176 cases across 19 files and reported 7 failures/169
passes because generated suites were also discovered; it is not represented as
passing. No test-runner configuration was changed. Initial sandbox startup failures
did not execute tests; the recorded red/green runs used authorized local tooling.

This is local R-01/regression evidence only. It does not establish coverage of
R-02 races, actual index readiness, client rules, scheduler execution, email
delivery, production behavior or a complete recurring implementation.

## 7b. R-02-A implementation and executed verification — 2026-11-23

Status: **RESOLVED LOCALLY, limited reservation-ledger collision slice.** Parent
R-02 remains OPEN. No production execution, schema migration or historical repair.

Trace and root cause:

- `app/components/booking-confirmation.tsx` `BookingConfirmation` generates one
  `crypto.randomUUID()` per mounted confirmation. `app/customer/actions.ts`
  `createBookingAction` obtains the customer Principal and calls `createBooking`.
- `lib/validation.ts` validates public booking operation/Slot UUIDs.
  `lib/booking-logic.ts` `bookingDocumentId` includes Slot/customer/operation, while
  `lib/bookings.ts` `createBooking` uses subscription ledger ID
  `reservation-{operationId}`. Different Slots therefore had different Booking IDs
  but the SAME funding ledger document. The old `set` overwrote it and debited again.
- Other reservation writer: `lib/waitlist.ts` `promoteOneWaitlistEntry` constructs
  an internal `waitlist-promotion-{entry}-{cycle}` ID and already uses `tx.create`.
  It does not call public `createBooking` and is not a UUID operation. Rescheduling
  moves the original reservation reference, not a new reservation. These paths
  remain unchanged; no common operation-format assumption or shared-kernel refactor.

Exact intentionally changed files:

1. `lib/bookings.ts`: `createBooking` transaction reads the existing reservation
   key at :268 before ANY source writes; an occupied key throws a typed conflict.
   Reservation write at :295 uses `transaction.create`, not `set`.
2. `lib/booking-logic.ts`: exported `ReservationOperationConflictError` (:27),
   with literal code/message `RESERVATION_OPERATION_CONFLICT` and explicit name.
3. `app/customer/actions.ts`: maps that error to understandable customer feedback
   without reporting a successful Booking or changing eligibility.
4. `tests/reservation-collision.emulator.test.ts`: eight actual emulator cases.
5. `tests/booking-actions.test.ts`: one mocked action/error-feedback test.
6. This technical audit: trace, limited status, compatibility and actual evidence.
7. `docs/IMPLEMENTATION_PLAN.md`: R-02-A checked; R-02/B/C/D remain open.

Atomicity/compatibility:

The existing Booking retry branch runs first and remains unchanged, including
terminal historical replay. A new Booking path then validates ordinary eligibility,
reads its subscription-scoped reservation key and rejects ANY occupied key rather
than adopting/reinterpreting orphan or incomplete history. Only after that read
does it stage count, balance, Booking, create-only ledger and audit writes in the
same transaction. Two competing missing-key reads conflict/retry; the losing tested
cross-Slot request sees the committed key and throws the typed error. No partial
debit, target Booking, count or success-audit mutation commits on rejection.

Booking IDs, ledger IDs/fields, UUID validators, amounts, reservation ownership and
existing references are unchanged. No new collection/index is required. Existing
historical records are neither rewritten nor automatically repaired. The namespace
remains Studio/subscription-scoped; this is NOT a global operation UUID registry or
cross-subscription intent check. Independent Studios can use the same UUID. Broader
intent validation is R-02-B. Already-corrupt history requires separate authorized
investigation; R-02-A does not reconstruct it.

Commands/results, all executed in this R-02-A task:

```powershell
firebase emulators:start --only firestore --project demo-studioflow
$env:FIRESTORE_EMULATOR_HOST='127.0.0.1:8088'
npm test -- --exclude '.vercel/**' tests/reservation-collision.emulator.test.ts -t 'rejects cross-Slot reuse'
```

Before fix: exit 1, **1 failed, 0 passed, 7 skipped** by the test-name filter.
Actual localhost emulator: the second cross-Slot operation unexpectedly succeeded.

```powershell
npm test -- --exclude '.vercel/**' tests/reservation-collision.emulator.test.ts tests/booking-actions.test.ts
```

After fix, focused run: exit 0, **9 passed, 0 failed, 0 skipped**, two files.
Eight cases use the localhost demo emulator: normal success/original retry,
sequential cross-Slot rejection with complete before/after state comparison,
two simultaneous cross-Slot contenders, two identical contenders, two legacy/orphan
ledger cases, replay after cancellation, and independent-Studio namespaces. The
one action feedback case is mocked and does NOT exercise Firestore, even though
the emulator environment variable is set. Concurrency claims are limited to those
two-request createBooking scenarios; no universal cross-writer guarantee is claimed.

```powershell
npm test -- --exclude '.vercel/**' tests/subscription-renewal.emulator.test.ts tests/entitlements.test.ts tests/subscription-lifecycle.test.ts tests/booking.test.ts tests/firestore-emulator.test.ts tests/booking-membership-regressions.emulator.test.ts tests/waitlist-recovery.emulator.test.ts tests/attendance.test.ts tests/attendance-roster.emulator.test.ts tests/incidents.test.ts
```

Existing regressions: exit 0, **96 passed, 0 failed, 0 skipped**, ten canonical
files. Actual emulator suites: renewal 16, firestore flows 7, booking/membership 8,
waitlist recovery 12, attendance roster 7 (50 integration cases). Pure suites:
entitlements 4, subscription lifecycle 5, booking 20, attendance 10, Incidents 7
(46 cases). No generated `.vercel` copies were used. R-01 source was not changed
and all 16 R-01 tests passed again in this run.

```powershell
npm run typecheck
```

Typecheck: exit 0; static check, no test cases/emulator access. Lint/build were NOT
executed. Local test tooling updates generated emulator logs/TypeScript cache;
these are not application/configuration edits. Emulator is stopped after verification.
No Firestore rules/indexes/Firebase configuration/deployment settings changed; no
production data, migrations or recurring generation were used or enabled.

## 7c. Historical R-02-B Phase A — stop gate superseded by six approvals

Date: 2026-11-23. Application/source inspection only. No application code, tests,
rules, indexes, configuration, production data or deployment changed in this task.
R-01 and R-02-A remain intact. Earlier §7/7b test results are prior evidence,
not executions performed for R-02-B.

### Why implementation stopped

The user's R-02-B §5 explicitly instructs: “If safe validation requires a migration
or a broader schema change, stop and report the exact blocker rather than
introducing an unsafe fallback.” The following source findings trigger that gate.
This is not an automatic approval rejection or an inferred skill requirement.

**B-LEGACY — original intent is not always recoverable from existing records.**

- `lib/schedule.ts:updateSlot` (:110) writes `auditEvents/{operationId}` with
  action/actor/target/result/time, but not the requested date/start/end/trainer/
  capacity/status. Subsequent permitted updates replace those fields on the Slot.
  Current Slot values cannot prove a previous update's intended values. Comparing
  only target ID accepts conflicting payloads; comparing current values can reject
  a legitimate original retry after a later edit.
- `lib/entitlements.ts:createPlan` (:90)/`updatePlan` (:101) preserve no immutable
  complete creation request: creation audit has no term snapshot; updates audit
  only status before/after. Original price/allocation/duration can be lost after
  edits. `createClass`/`updateClass` have analogous duration/description gaps.
- `pauseSubscription` (:182) replaces pauseOperationId on the next pause. Historical
  pausePeriods contain dates/days/actor, not the operation UUID; random pause audits
  do not correlate that UUID. `resumeSubscription` (:191) keeps only the latest
  resumeOperationId. Not every older request binding can be reconstructed.
- `lib/team.ts:createTeamInvitation` (:28) stores the token HASH rather than the
  returned secret and currently rejects an existing ID. `reissueTeamInvitation`
  (:186) rotates the token even on repeated request IDs. A universal same-intent
  successful replay cannot recover the original secret from that hash. Silently
  rotating it again or returning an invented result would change the actual flow.

These are source-defined incomplete-history scenarios, not a claim about every
deployed record; no live inventory was read. Populating an old intent from CURRENT
mutable state or the new retry request does not recover the original request.
Accepting missing facts as a match violates the task; rejecting all such historical
retries would violate its compatibility requirement. Neither fallback is chosen.

**B-BINDING — no shared immutable binding spans the relevant operation paths.**

The same public UUID is embedded in different Booking IDs, per-subscription ledger
IDs, subscription/Plan/Class IDs and unrelated audit ID prefixes. There is no
common trusted record binding it to original type/customer/subscription across
those writers. Target-only checks and R-02-A's ledger guard cannot detect reuse
after renewal or across customers/operation types. A prospective complete solution
needs a shared binding/receipt contract and legacy handling. Existing festival/
WhatsApp operation stores are subsystem-specific; silently repurposing them as a
financial registry would be a broader schema/architecture change.

### Phase A operation inventory

Each entry records source/format, persistence, ledger namespace, logical intent,
retry/conflict gap and production callers. Common context for tenant operations is
the VERIFIED Studio plus actor/type, derived server-side; caller-provided IDs never
establish tenant authority. Public UUIDs are Zod-validated and normally generated
by `crypto.randomUUID()` in the corresponding UI. Direct canonical test callers
were inspected too. Proposed intent fields below are not newly persisted fields.

1. **Booking create — `lib/bookings.ts:createBooking` (:220).** UUID from
   BookingConfirmation → `app/customer/actions.ts:createBookingAction`.
   Persistence: Booking `{slot}_{customer}_{op}` and owning subscription ledger
   `reservation-{op}`. Intent: customer, ORIGINAL subscription, Slot, create type,
   resulting Booking. Existing original-Booking retries return history; R-02-A
   reads occupied ledger keys and uses create-only effects. Other-subscription/
   customer/type reuse is not bound. Complete Booking+reservation history often
   supports validation; missing ownership/source fields cannot prove a match.

2. **Booking cancel — `lib/bookings.ts:cancelCustomerBooking` (:326).** UUID from
   BookingManagementActions → `cancelBookingAction`. Persistence: Booking's
   cancellationOperationId and original subscription ledger `cancellation-{op}`;
   random source audits. Intent: customer, source Booking/Slot/subscription/
   reservation, cancellation type. Computed kind/outcome belongs to the FIRST
   result, not a new classification on retry. Current ID/status retry and ledger
   existence can return without comparing the requested Booking reference/Slot.

3. **Reschedule — `rescheduleCustomerBooking` (:372).** Separate UUID from
   BookingManagementActions → `rescheduleBookingAction`. Source stores reschedule
   operation and target Booking ID; target stores source Booking and operation.
   Ledger: MOVE of the original reservation, no second debit. Intent: source
   Booking/Slot, destination Slot/Booking, customer/original funding. Current replay
   returns a previous destination without comparing requested destination; another
   source can use the same UUID. Historical linkage must be validated, not inferred
   from names/times or current available balance.

4. **Assignment/renewal — `lib/entitlements.ts:provisionSubscription` (:116),
   `assignSubscription`/`renewSubscription` (:142/:143).** EntitlementManager UUID
   → studio assignment/renewal actions. Subscription ID = UUID; ledger
   `allocation-{op}` within that subscription. Intent: assignment versus renewal,
   customer, Plan ID, new subscription, actor and original assigned terms. Document
   existence currently returns without comparing customer/Plan/kind. Historical
   terms are snapshotted; kind is in a random audit, not a shared receipt. Live
   Plan edits must not invalidate a legitimate original retry. R-01 is preserved.

5. **Subscription cancellation — `cancelSubscription` (:145).** EntitlementManager
   UUID → `cancelSubscriptionAction`; immediate/end-of-term IDs and reasons stored
   on subscription. Immediate ledger fanout: `release-cancellation-{op}-{booking}`
   plus `expiry-cancellation-{op}`. Intent: subscription/customer, mode, normalized
   reason and source event; affected Bookings/results are first-execution facts.
   Current replay does not fully compare mode/reason or other subscription reuse.
   Multiple release children legitimately share one parent UUID; do not reject
   that fanout as multiple logical operations or recompute it as a new request.

6. **Pause/resume — `pauseSubscription`/`resumeSubscription` (:182/:191).** UUIDs
   from own subscription controls or staff EntitlementManager → customer own
   pause/resume actions or staff pause action. Latest operation IDs, lifecycle
   fields, unkeyed pausePeriods and random audits persist; NO credit ledger.
   Intent: subscription/customer, pause versus resume, requested days or specific
   pause cycle being resumed. Status/ID fast paths lack full intent; older IDs can
   be overwritten (B-LEGACY). No pause allowance/expiry behavior may change.

7. **Session adjustment — `adjustCredits` (:200).** EntitlementManager UUID →
   `adjustCreditsAction`. Ledger `adjustment-{op}` stores signed amount, reason,
   actor and subscription reference. Intent: subscription/customer, amount,
   normalized reason, actor/type. Existence currently returns without comparing
   fields; another subscription/type can use a separate key. Complete local
   immutable entries can support comparisons, but do not provide common binding.

8. **Attendance — `lib/attendance.ts:markAttendance` (:138).** AttendanceRoster or
   trainer roster UUID → `app/attendance-actions.ts:markAttendanceAction`.
   Persistence: Booking attendance ID/outcome, original subscription ledger
   `attendance-{op}`, deterministic audit IDs. Intent: Booking/Slot/customer,
   original subscription/reservation, outcome and actor/type. Same-ID/outcome
   terminal retries return; occupied consumption key throws plain
   ATTENDANCE_OPERATION_CONFLICT. Across-subscription/type binding is missing.

9. **Attendance correction — `correctAttendance` (:215).** AttendanceRoster UUID
   → `correctAttendanceAction`. Latest correction ID/outcome/reason and
   `attendance-correction-{op}` audit with target/reason/before/after; NO extra
   consumption. Intent: Booking/Slot, requested outcome, normalized reason, actor.
   Current fast replay compares ID/outcome, not reason; audit existence alone
   does not validate a matching target. Preserve independent Incident reversal.

10. **Waitlist join/withdraw/remove — `lib/waitlist.ts` (:18/:19/:20).** UUIDs from
    WaitlistActions/WaitlistManagement → customer join/withdraw actions and studio
    `removeWaitlistEntryAction`. Join persists latest entry.operationId; entry ID
    is Slot/customer and reused across cycles. Prefixed join/withdraw/remove audit
    IDs persist; no ledger. Intent: kind, entry/Slot/customer, specific entry cycle,
    removal reason when applicable. Current active/terminal fast paths may ignore
    the requested ID; rejoin replaces cycle state. Current entry alone cannot
    prove all older request/cycle identities.

11. **Promotion — `promoteOneWaitlistEntry` (:66).** Internal ID is
    `waitlist-promotion-{entryId}-{entry.operationId or createdAt or legacy}`,
    not a public UUID. Callers: recovery `runClaim` and `promoteWaitlistUntilFull`.
    Persistence: promoted entry, ordinary Booking, owning reservation ledger and
    cycle audits, using create-only financial writes. Intent: trusted entry/cycle/
    customer/Slot and selected original funding/result. Repeated ticks process
    queue state rather than a fresh user-chosen request. The literal legacy cycle
    fallback alone is not full intent proof; do not apply UUID validators here.

12. **Recovery — `waitlist-recovery-tasks.ts:enqueueWaitlistRecovery` and
    `waitlist-recovery.ts:claim/runClaim/settle`.** Sources: cancellation,
    reschedule, immediate subscription cancellation and capacity increase; callers
    include immediate recovery and secret-authenticated worker GET route. Task ID
    = Slot, generation increments, lease token = server UUID. No direct ledger;
    promotion supplies financial identity. Intent/ownership = trusted task path,
    generation and lease; a new lease token is not a new reservation operation.
    Existing settlement fencing is not universal effect fencing (separate R-14/C).

13. **Expiry/Incident source resolutions — `expireSubscriptionInTransaction`,
    `recordIncidentInTransaction`, `reverseNoShowIncidentInTransaction`.** IDs
    derive from subscription (`expiry-{sub}`) or Booking/Incident type, not a
    customer-supplied UUID. Callers: lifecycle reads/provisioning, cancellation,
    no-show and source correction helpers as applicable. Owning ledger/Incident/
    audit records persist. Intent: original expiry source or factual Booking/type
    and reversal basis. State/source identity prevents ordinary repeats; retain
    those semantics rather than forcing a booking-specific UUID format.

14. **Class create / Slot create-update — `lib/schedule.ts:createClass`,
    `createSlot`, `updateSlot` (:73/:79/:110).** UUIDs from ScheduleManager/Class
    forms → corresponding studio schedule actions. Create ID = UUID; update audit
    ID = UUID; no ledger. Intent: full Class name/description/duration/status or
    Slot Class/date/start/end/trainer/capacity/status; update includes source Slot.
    Existence ignores requested fields. Mutable created objects and incomplete
    update audits have B-LEGACY gaps. Class update and Slot cancellation do not
    accept an operation ID; do not invent one to claim this contract already exists.

15. **Plan create — `lib/entitlements.ts:createPlan` (:90).** EntitlementManager
    UUID → `createPlanAction`; Plan ID = UUID, random audit, no allocation ledger
    until assignment. Intent: normalized name/description, pricePaise, allocation,
    exactly one duration form and status. Existence ignores differences; later
    updates can replace terms without complete old creation evidence (B-LEGACY).
    updatePlan/retirePlan do not themselves take an operation UUID.

16. **Invitation create/reissue — `lib/team.ts:createTeamInvitation`,
    `reissueTeamInvitation` (:28/:186).** StudioInvitationDialog/TeamManager UUIDs
    → studio `createInvitationAction`/`reissueInvitationAction`. Create ID = UUID;
    latest reissue ID, hashed-token lookup and random audits persist, no ledger.
    Intent: kind, invitation target, normalized email/displayName/role set and
    requesting Owner. Create rejects existing IDs; reissue rotates each call.
    Original response secret cannot be recovered from its hash (B-LEGACY).

17. **Incident policy/waiver/reversal/review — `lib/incidents.ts` functions
    `saveIncidentPolicy`, `waiveIncident`, `reverseIncident`,
    `acknowledgeIncidentReview` (:84/:92/:97/:105).** IncidentManager UUIDs → named
    studio Incident actions. Prefixed per-operation audits and selected latest
    Incident fields persist; no ledger. Intent: kind, policy target/status or
    Incident target, actor and reason for waiver/reversal; factual linkage for
    reversal. Policy retry compares status only; other audit/terminal fast paths
    can skip requested target/reason comparison. Source presence is not proof.

18. **Platform palette — `lib/brand-palettes.ts:createBrandPalette` (:19).** UUID
    from SuperAdminThemeControls → `createBrandPaletteAction`. Platform
    `brandPalettes/{op}` plus random platform audit, no Studio/ledger. Intent:
    platform actor/type, normalized name and four colors. Existence skips write
    but returns the newly constructed caller palette, potentially different from
    stored data. Platform scope must not be replaced with fabricated Studio scope.

19. **Other request-ID stores — inspected for completeness.**
    `lib/whatsapp/service.ts:sendMessage` uses studio API requestId UUID,
    `whatsappOperations/{id}` actor/fingerprint/conversation and messages; replay
    compares actor and hash of `JSON.stringify(input)`. Intent includes recipient,
    text or template/ordered parameters/consent and provider account context.
    `lib/festivals/service.ts:mutate` uses festivalOperations actor/fingerprint/
    target for UUID list/recipient/campaign/state/send requests via festival POST.
    It hashes parsed payload, not a separate explicit operation-kind tag. These
    are subsystem receipts, not a common registry or proven canonical comparison;
    replacing old hashes requires a versioned compatibility plan. Festival job
    tokens are leases; uncertain external sends cannot be treated as safe new
    financial retries. No ledger or messaging implementation changed here.

20. **Provider IDs and non-idempotency UUIDs.** `lib/meta-leads/service.ts:importLead`
    derives Enquiry identity from trusted Page+lead IDs; WhatsApp inbound IDs come
    from the provider. These event intents depend on authoritative source/root
    routing, not client booking UUID semantics. Random audit IDs, and provisioning/
    password/theme/lifecycle commands without operation parameters, are not an
    existing shared request-intent registry. No blanket UUID rule is proposed.

### Concrete persistence/compatibility proposal — NOT implemented

1. Versioned immutable bindings shared by participating tenant writers, keyed by
   verified tenant namespace + operation ID rather than subscription alone. Store
   explicit kind/actor/customer/source/target/ORIGINAL funding and durable result
   references. Platform scope stays separate. Independent Studios may reuse an
   opaque UUID without accessing/authorizing another Studio's operation; preserve
   R-02-A tenant compatibility rather than inventing a cross-tenant lookup.
2. Canonical comparison uses an explicit per-kind field schema/order and type
   normalization: distinguish absent/null, normalize allowed defaults, sort only
   semantic sets such as roles and retain ordered parameters. No arbitrary object
   serialization/property-order equality. Version the comparison representation.
3. Existing successful retries use committed original facts, not today's active
   subscription, live Plan terms or recomputed cancellation timing. Different
   customer/kind/source/target/original funding in the same shared namespace must
   become a typed conflict. Never resurrect a terminal Booking or charge twice.
4. Read binding, source and original effect evidence before any staged write;
   create binding and effects atomically. Retain R-02-A ledger get/create protection
   and existing source authorization. External Auth/provider calls remain outside
   transactions. This does not authorize R-03/R-04 refactors or effect fencing.
5. COMPLETE legacy evidence may support verified non-destructive binding adoption
   only after full validation. INCOMPLETE evidence cannot be populated from a new
   request/current mutable state. A specific approved compatibility path is needed
   for unreconstructable legitimate retries; neither silent acceptance nor blanket
   refusal is assumed compatible. No backfill or migration was attempted.
6. Invitation response-secret replay and historical messaging fingerprints need
   explicit secure/versioned designs. Do not persist plaintext invitation secrets
   or change ID formats as an unreviewed workaround. No new collections or fields
   were created under this stopped task.

Review required: the bounded prospective binding schema and participating writers,
verified legacy evidence map, and treatment of unreconstructable retries/secret
results. If preserving EVERY legitimate historical retry is impossible, identify
the exact compatibility exception before code. These are technical scope questions;
none reopens the 22 approved Fixed Schedule business decisions.

### Verification and remaining work

Executed inspection command families include `rg -n 'operationId|OperationId' lib
-g '*.ts'`, `rg -l 'operationId|OperationId' lib -g '*.ts'`, caller/requestId/token
searches and targeted Get-Content reads. These are source evidence, not a live
inventory or test execution. The R-02-A code/tests and five source-of-truth documents
were inspected before deciding to stop.

Focused/emulator/regression tests, typecheck, lint and build were NOT run in this
task: **0 application tests executed; pass/fail/skipped counts N/A**, not a passing
run. No new conflict error or transaction code is implemented. The R-02-A typed
error is unchanged. No new concurrency guarantee is claimed. After compatibility
review, the user's 14-category test matrix remains required, including different
subscription/customer/type/Booking, reschedule source/destination, complete versus
incomplete legacy evidence and actual emulator concurrent intent tests.

At that historical Phase A stop, only the audit/checklist changed, parent R-02
was OPEN/BLOCKER and B was BLOCKED. The later approval and implementation in §7d
supersede B's historical status. C/D remain unimplemented. At that stop R-01/R-02-A,
approved policies, application/tests, Firebase configuration/rules/indexes and
production/deployment remain untouched. STOP at the user's §5 gate; await review.


## 7d. Authorized R-02-B implementation and local evidence — 2026-11-23

**Current status: R-02-B implemented locally; parent R-02 remains OPEN/BLOCKER.
R-02-C/D are NOT implemented or authorized.** This section supersedes the
historical Phase A stop gate and its no-code/no-tests statements in §7c. The
product owner approved all six recommendations, explicitly including the legacy
retry exception, before implementation. D-FWS-01–22 and the approved product
rules are unchanged.

### Approved receipt contract implemented

- Studio scope: `studios/{verifiedStudioId}/operationReceipts/{sha256(operationId)}`.
  Platform palette scope: `platformOperationReceipts/{sha256(operationId)}`.
  The key excludes actor, subscription and operation kind, so conflicting intent
  contends on the same receipt within its authority namespace. Studio scopes stay
  independent; a UUID is not global tenant authorization.
- Version 1 fields: `schemaVersion`, original `operationId`, `studioId`
  (null for platform), `actorUid`, `kind`, `status: issued | committed`,
  `canonical`, explicit normalized `request`, trusted `context`,
  `provenance: new | verified_legacy`, `issuedAt` for new requests,
  `committedAt`, and a replayable non-secret `result`. Verified legacy adoption
  also records `evidenceRefs`. There is no client-editable binding or expiring
  financial deduplication window.
- `issueOperation` generates a fresh server UUID; it never blesses a caller-chosen
  historical UUID as a new request. It parses the existing operation schema and
  checks current authority before creating an issued receipt. Issuance reserves
  no seat and changes no balance. Financial/eligibility errors leave it issued.
- `canonicalOperationIntent` compares a versioned explicit ordered list of
  operation-specific field/value pairs after schema parsing. It normalizes
  optional descriptions/reasons/names and set-valued roles/list IDs; positional
  template parameters retain order. Extra request fields and arbitrary object
  key order cannot redefine intent. The old subsystem fingerprints are retained
  for stored record compatibility, not used as the new canonical contract.
- Trusted context is read inside the transaction: Booking/customer/original
  funding/reservation/source Slot; current subscription pointer for a new
  reservation; subscription owner; waitlist entry cycle; resume pause cycle; and
  provisioning target plus previous latest subscription identity. A renewal
  issued for an earlier term cannot later renew a different term. Lifecycle
  expiry of that same original term remains governed by R-01.
- Before committing a financial mutation, issued context is compared with fresh
  trusted context. Reservation/source changes reject before the work callback.
  Provisioning preserves R-01 eligibility error precedence: its callback may stage
  writes, but a changed predecessor term aborts the entire transaction before commit.
  A changed funding source is an explicit conflict, never a silent
  switch to a renewed subscription. After commit, retries replay the recorded
  original outcome without selecting today's subscription or re-running finances.
- Existing target/audit/ledger document existence alone is not a successful
  first execution. Occupied creation/adjustment/update records conflict when
  reached under an issued receipt; proven legacy retries are handled before these
  callbacks. Existing accounting balances, cutoff/expiry and ledger meanings are
  retained. R-02-A's reservation key lookup and create-only reservation ledger
  write remain present.

### Operation paths, fields and replay boundaries

The sources/callers, ID formats and persistence locations in §7c remain the
historical inventory. The following guards now apply to those paths. Every
client operation also binds version, actor, tenant/platform and kind.

- **Reservation — `bookings.createBooking`:** Slot request plus trusted customer
  and subscription. The computed Booking and reservation ledger link are retained.
  Same committed intent returns the original Booking, including after renewal,
  cancellation or rescheduling; it never resurrects that Booking.
- **Customer cancellation — `cancelCustomerBooking`:** Booking ID plus trusted
  customer, original subscription, source Slot and reservation. Replay returns
  its recorded cancellation/credit outcome. The existing durable recovery nudge
  still uses the original source Slot on replay.
- **Reschedule — `rescheduleCustomerBooking`:** source Booking ID and destination
  Slot ID, trusted source Slot/customer/subscription/reservation. Replay returns
  the original destination Booking and nudges source recovery. Reservation MOVE
  semantics and the normal cutoff are unchanged.
- **Plans and subscriptions — `entitlements.createPlan`,
  `provisionSubscription` (`assignSubscription`/`renewSubscription`),
  `cancelSubscription`, `pauseSubscription`, `resumeSubscription`,
  `adjustCredits`:** plan creation binds name, description, price in paise,
  allocation, fixed-day/calendar duration and status. Provisioning binds
  customer, Plan ID, assign versus renew, new subscription ID and previous
  subscription identity. Cancellation binds subscription, immediate/end-of-term
  mode and reason. Pause binds subscription and requested days; resume additionally
  captures the current pause operation/start cycle. Adjustment binds subscription,
  amount and reason. Immediate cancellation retries retain recovery nudges without
  repeating releases. R-01's projected lifecycle result/renewal eligibility
  algorithm remains intact; only the operation boundary and existence-only
  shortcut handling changed.
- **Attendance — `markAttendance`/`correctAttendance`:** Slot, Booking, outcome,
  correction reason where applicable, trusted customer/original funding and
  reservation. Committed replay cannot consume again. Current membership/role
  and trainer assignment are checked before trainer replay. No attendance,
  no-show, correction or subscription-expiry policy changed.
- **Waitlist — `joinWaitlist`/`withdrawWaitlist`/`removeWaitlistEntry`:**
  Slot for customer join/withdraw; entry ID and reason for staff removal; trusted
  entry/customer/Slot and entry operation/creation cycle. Old committed withdrawal
  retries do not withdraw a subsequently rejoined cycle.
- **Promotion — `promoteOneWaitlistEntry` + `promotionReceipt`:** preserves
  `waitlist-promotion-{entryId}-{cycle}` identity and existing Booking/ledger IDs.
  The system receipt binds entry, cycle, customer, Slot and selected subscription,
  with `system:waitlist` authority. Receipt read precedes all writes; receipt,
  promotion, reservation and queue transition commit together. Recovery tasks
  retain their own trusted-path generation/lease/checkpoint identities. Their
  tokens are not client financial request IDs; the worker protocol was not replaced.
- **Classes/Slots — `createClass`/`createSlot`/`updateSlot`:** class name,
  description, duration, status; Slot class/date/start/end/trainer/capacity/status;
  update also binds Slot ID. Ordinary class edits and unbooked Slot cancellation
  do not accept an operation ID and retain their existing authority/lifecycle.
  This does not implement Series, materialized Slot changes or studio closure.
- **Incidents — policy, waive, reverse and review functions:** policy status;
  incident ID with required waiver/reversal reason; review incident ID. Existing
  source-derived incident creation/review reconciliation remains tied to its
  Booking/source and unchanged accounting transaction, not a new client UUID.
- **Invitations — `createTeamInvitation`/`reissueTeamInvitation`:** normalized
  email, display name and role set for create; target invitation ID for reissue.
  A committed replay returns metadata with `secret: null` and
  `secretUnavailable: true`, before another Auth lookup/token rotation. A racing
  replay likewise receives no new secret. Server Actions do not send another
  email or construct a token URL on that replay. Use an explicit fresh Reissue
  when a new link is needed. Plaintext secrets/URLs are not stored in receipts.
  Acceptance, password changes, membership edits and revocation use their own
  existing target/state authority and have no client operation-ID contract here.
- **Platform palette — `createBrandPalette`:** platform actor, name and four
  colors; no fabricated Studio. Existing palette existence no longer returns
  caller-provided metadata as proof of a successful operation.
- **WhatsApp — `sendMessage`:** recipient, body/template, ordered parameters and
  consent, actor and Studio. The receipt commits with the durable local send
  reservation. Replay reads original conversation/message status and never calls
  the provider again, even if provider finalization was lost. This does not claim
  exactly-once provider delivery.
- **Festival — `mutate` and its list/recipient/campaign/state/send callers:**
  explicit subtype, applicable target and complete normalized fields from the
  per-subtype schema (including campaign content/year/date/image/template/lists,
  audience fingerprint, send mode/phone/consent, cancellation/retry target).
  Server-generated import preview binds list/update policy/file name; creative
  persistence binds the trusted storage path. Import continuation retains its
  existing actor-owned preview/cursor transaction and deterministic chunk audit;
  it does not acquire a new client request ID. Worker claim tokens, webhook
  message/event identities, provider-status evidence and delivery leases stay
  separate from user operation intent.

### Legacy compatibility and failure types

Missing receipt does **not** mean fresh intent. There is no destructive migration,
collection scan or automatic financial repair.

- Booking create can adopt only linked Booking + original subscription owner +
  reservation ledger proof (operation, customer, Slot, reference, action, amount,
  actor). Cancellation requires matching original Booking cancellation identity
  and linked cancellation ledger. Reschedule requires matching source/destination
  linkage, customer, original funding and reservation.
- Attendance/correction and adjustment use their deterministic audit/ledger evidence
  with actual intent fields. Provisioning needs original subscription terms/actor
  and matching create-versus-renew audit. Its audit lookup is bounded to 50
  target-ID results; insufficient evidence is a review error, not an assumption.
- Only provable current immediate cancellation, latest pause, waitlist lifecycle,
  immutable invitation metadata/latest reissue, or incident audit can be adopted.
  End-of-term cancellation and resume history without sufficient immutable proof
  fail closed. Mutable plan/class/Slot/palette history and old subsystem messaging
  hashes without complete canonical proof are not guessed valid.
- Complete proof creates a committed `verified_legacy` receipt and returns the
  verified prior result in the same transaction, without repeating a financial
  mutation. Absent or incomplete proof throws
  `LegacyOperationIntentUnverifiableError`
  (`LEGACY_OPERATION_INTENT_UNVERIFIABLE`); explicit disagreement throws
  `OperationIntentConflictError` (`OPERATION_INTENT_CONFLICT`).
  R-02-A's `ReservationOperationConflictError`
  (`RESERVATION_OPERATION_CONFLICT`) remains a compatible typed subtype.
- Action/API feedback requires review rather than silently issuing a replacement
  for a failed older request. This approved exception intentionally means some
  legitimate historical retries need staff review. It does not prove that old
  history never contained collisions; no production data inventory was performed.

### Atomicity, authority and client integration

`operationTransactions` reads receipt/current actor/source before existing work;
the existing service callback still performs eligibility, capacity, accounting
and domain writes. Receipt completion/result commits in that same Firestore
transaction. An aborted transaction leaves both financial effects and receipt
completion uncommitted. Ledger records are never replaced to repair a conflict.
Current Studio/member/role checks also precede committed replay; trainer assignment
and platform authority retain their scoped checks. No client-provided Studio,
customer, original subscription or source Slot is accepted as authoritative.

`prepareOperationAction` and `prepareExternalOperationAction` resolve the current
server principal. Client form adapters cache in-flight issuance and the issued ID
across failed execution retries; after an acknowledged success, a later explicit
submit can start a new intent. Client random nonces are not server authorization
or receipt registration. Waitlist removal, trainer attendance, invitation, pause,
schedule, plan, palette and customer Booking callers are included. Festival import
continuation is deliberately excluded from new-client-ID issuance.

This is operation binding, not R-03 accounting extraction or R-04's repository-wide
authorization refactor. It does not add recurring entities, allocation, new
eligibility, worker scheduling, R-02-C fencing or compensation.

### Executed verification

All application test commands ran from `C:\Ruchita\booking`. Transaction-sensitive
tests used a real local Firestore emulator, `127.0.0.1:8088`, demo project
`demo-studioflow`; no production credentials/database were used for test execution.
Generated `.vercel` copies were explicitly excluded.

The final relevant regression command (before the final additional predecessor-term
guard/test) was:

```powershell
$env:FIRESTORE_EMULATOR_HOST='127.0.0.1:8088'; npm test -- --exclude '.vercel/**' tests/operation-intent.emulator.test.ts tests/operation-intent.test.ts tests/subscription-renewal.emulator.test.ts tests/reservation-collision.emulator.test.ts tests/attendance-roster.emulator.test.ts tests/waitlist-recovery.emulator.test.ts tests/waitlist-views.emulator.test.ts tests/schedule-overlap.emulator.test.ts tests/firestore-emulator.test.ts tests/booking-membership-regressions.emulator.test.ts tests/whatsapp.test.ts tests/festivals.test.ts
```

Observed: **12 files passed; 141 passed, 0 failed, 0 skipped**, exit 0,
74.92 s. This comprises 97 emulator cases and 44 pure/provider-mock cases.
The provider tests use mocked external providers, not actual sends. R-01's
16 cases and R-02-A's 8 cases passed. Booking, rescheduling, cutoff, attendance,
original-subscription cancellation, pause/resume, capacity races, waitlist recovery,
source replay nudges and roster/tenant regressions passed in this selection.

After binding provisioning to the previous subscription identity, the focused
follow-up command and final typecheck were:

```powershell
$env:FIRESTORE_EMULATOR_HOST='127.0.0.1:8088'; npm test -- --exclude '.vercel/**' tests/operation-intent.emulator.test.ts tests/operation-intent.test.ts tests/subscription-renewal.emulator.test.ts tests/reservation-collision.emulator.test.ts
npm run typecheck
```

Observed final follow-up: **4 files passed; 48 passed, 0 failed, 0 skipped**,
exit 0, 24.52 s (44 emulator cases plus 4 pure cases). This includes all 20 new
R-02-B emulator cases, all 16 R-01 cases and all 8 R-02-A cases.
Final `npm run typecheck`: **exit 0**, after the final source changes.

New emulator tests exercise actual server issuance (not a mocked receipt gate),
same/conflicting intent, original funding after renewal, changed funding before
execution, stale renewal term, customer/tenant/kind/Booking/source/destination
conflicts, unknown IDs, complete/incomplete legacy evidence, concurrent identical
and conflicting requests, adjustment/subscription/reason, attendance consumption,
pause/resume, waitlist cycle replay, system promotion context, invitation
metadata-only replay, trainer reassignment and immutable occupied ledger history.
Concurrency claims are limited to these scenarios and the named existing suites.

Existing emulator regression fixtures now explicitly seed issued receipt metadata
for caller-known IDs, without replacing an existing binding; their real service
transactions/domain assertions still run. In-memory provider fixtures likewise seed
metadata without mocking the guard. These fixtures are not proof of production
issuance; the dedicated new emulator suite supplies that coverage. A missing
staff Membership fixture was completed. One contended schedule test explicitly
retries only the emulator's code-3 closed-transaction response with the SAME intent,
as an existing adjacent test already did; no production retry policy was changed.

Development runs are not hidden: early 8-suite attempts had 60 pass/22 fail, then
79 pass/3 fail (82 cases each) while issuance fixtures, replay nudges and compatibility
error mapping were corrected. An earlier full canonical run
`$env:FIRESTORE_EMULATOR_HOST='127.0.0.1:8088'; npm test -- --exclude '.vercel/**'`
had **287 passed/23 failed**, 42 passed/4 failed files (310 cases), exit 1.
A first predecessor-binding follow-up had 47 passed/1 failed: concurrent renewal
returned intent conflict ahead of R-01's existing ineligible-renewal error. The
transaction wrapper was corrected to preserve that precedence while aborting
staged writes for a changed eligible term; the final follow-up result above
records the actual rerun.

Those broad-run failures included the old caller fixtures and subtype parsing subsequently
corrected and covered by the focused runs. A final full-suite rerun was declined
and did not execute; there is **no final full-suite pass claim**.

One independently observed failure is unchanged:
`tests/firestore-policy.test.ts` reports the unwrapped transaction in
`lib/invitation-email.ts:emailTeamInvitation`. The source SHA-256 matched the
pre-task baseline:
`9fdd955b17ec0aac7d1196b3297a74ddee1a231c952a4350ee43afcddb579f57`.
This existing quota-boundary issue was not changed under R-02-B. Earlier failed
typecheck attempts were corrected; only the final exit code above is completion
evidence. No lint/build, interactive browser, deployed rules/index, SMTP delivery,
load test or production/staging verification is claimed.

### Exact files changed in this authorized slice

Pre-existing unrelated workspace modifications are retained. Comparison against
the 346-file pre-task source/documentation fingerprint inventory identifies these
modified files (generated logs/cache and secrets excluded):

- `app/attendance-actions.ts`
- `app/api/studio/festivals/route.ts`
- `app/api/studio/whatsapp/route.ts`
- `app/components/attendance-roster.tsx`
- `app/components/booking-confirmation.tsx`
- `app/components/booking-management-actions.tsx`
- `app/components/entitlement-manager.tsx`
- `app/components/incident-manager.tsx`
- `app/components/schedule-management.tsx`
- `app/components/schedule-manager.tsx`
- `app/components/studio-class-library.tsx`
- `app/components/studio-invitation-dialog.tsx`
- `app/components/studio-pause-board.tsx`
- `app/components/subscription-pause-control.tsx`
- `app/components/super-admin-theme-controls.tsx`
- `app/components/team-manager.tsx`
- `app/components/trainer-manager.tsx`
- `app/components/waitlist-actions.tsx`
- `app/components/waitlist-management.tsx`
- `app/customer/actions.ts`
- `app/customer/subscription-actions.ts`
- `app/customer/waitlist-actions.ts`
- `app/studio/schedule-actions.ts`
- `app/studio/waitlist-actions.ts`
- `app/studio/entitlements/actions.ts`
- `app/studio/festivals/workspace.tsx`
- `app/studio/incidents/actions.ts`
- `app/studio/team/actions.ts`
- `app/studio/whatsapp/whatsapp-inbox.tsx`
- `app/super-admin/actions.ts`
- `app/trainer/slots/trainer-roster-actions.tsx`
- `lib/attendance.ts`
- `lib/booking-logic.ts`
- `lib/bookings.ts`
- `lib/brand-palettes.ts`
- `lib/entitlements.ts`
- `lib/incidents.ts`
- `lib/schedule.ts`
- `lib/team.ts`
- `lib/waitlist.ts`
- `lib/festivals/service.ts`
- `lib/whatsapp/service.ts`
- `docs/FIXED_SCHEDULE_TECHNICAL_READINESS_AUDIT.md`
- `docs/IMPLEMENTATION_PLAN.md`
- `tests/attendance-roster.emulator.test.ts`
- `tests/booking-membership-regressions.emulator.test.ts`
- `tests/festivals.test.ts`
- `tests/firestore-emulator.test.ts`
- `tests/reservation-collision.emulator.test.ts`
- `tests/schedule-overlap.emulator.test.ts`
- `tests/subscription-renewal.emulator.test.ts`
- `tests/waitlist-recovery.emulator.test.ts`
- `tests/waitlist-views.emulator.test.ts`
- `tests/whatsapp.test.ts`

Added files:

- `app/operation-actions.ts`
- `app/components/use-issued-operation.ts`
- `lib/operation-intent.ts`
- `lib/operation-receipts.ts`
- `tests/issued-operation-fixtures.ts`
- `tests/memory-operation-receipt.ts`
- `tests/operation-intent.emulator.test.ts`
- `tests/operation-intent.test.ts`

The decision register, FWS business rules and FWS specification were not changed;
only the technical audit/plan were updated. Firebase configuration, rules and
indexes match their pre-task fingerprints. Emulator fixture writes are local only.

### Remaining risks and stop point

- R-02-C must review broader multi-writer interleavings, recovery/fencing,
  contention, cleanup/replay horizons and operational limits beyond the exact
  scenarios tested here. It is the next implementation-ready slice after explicit
  authorization; no C implementation was started.
- R-02-D must perform the complete parent closure/evidence review after C, including
  all operation families and legacy inventory. R-02 is not marked resolved.
- Incomplete legacy history intentionally requires review; this is not automatic
  repair. Do not delete receipts or reissue IDs behind the customer's back to
  bypass that result. Receipt growth, retention/access operations, orphaned issued
  requests and measured read budgets need operational review before release.
- New request issuance is an additional server round trip. No interactive browser
  verification or cross-refresh client outbox is claimed. Committed server receipts
  remain durable; new explicit user submissions are new operations.
- Existing R-03/R-04 and other readiness barriers remain open. No subscription,
  flexible booking, cancellation, attendance or ledger policy was redefined.
  No migration, production data write, Firebase rules/index/configuration change,
  deployment or recurring-generation enablement occurred. That historical B stop
  preceded the separately authorized C implementation recorded in §7e.

## 7e. R-02-C concurrency/recovery audit and implementation — recorded 2026-11-24

Authorization: R-02-C only. R-01/A/B and D-FWS-01–22 are preserved; R-02-D,
recurring processing, deployments and Firebase configuration/rules/index changes
remain excluded. Implementation/verification results follow the source audit.

### Phase A — verified pre-change boundaries

- `operation-receipts.ts:issueOperation`: UUID generation is outside the SDK
  callback; one transaction reads current authority/source and creates the issued
  binding. Retried callbacks use that same UUID; separate explicit issuances are
  distinct operations, not deduplicated by identical form contents.
- `operationTransactions`: receipt/authority/context reads precede domain work;
  `work(tx)` stages domain/accounting/audit writes, then receipt completion is
  staged in the SAME transaction. Provisioning preserves R-01 error precedence
  and aborts a changed predecessor before commit. Concurrent callbacks may both
  read issued, but cannot both commit an issued-to-committed update. Actual ledger,
  Booking, count and balance invariants still require emulator verification.
- Existing v1 receipt states are only `issued` and `committed`. New means absent,
  never fresh authorization. Processing is an uncommitted SDK transaction, not a
  durable receipt status. Failure/rollback leaves issued; post-commit disconnect
  leaves committed and must replay. There is no receipt lease to steal and no
  stuck processing receipt to reset. Unsupported statuses fail closed; do not add
  failed/processing/interrupted states or a competing failure writer here.
- `bookings.ts:createBooking/cancelCustomerBooking/rescheduleCustomerBooking`,
  `entitlements.ts:provisionSubscription/cancelSubscription/adjustCredits`, and
  `attendance.ts:markAttendance/correctAttendance` use that boundary for actual
  reservation/MOVE/release/expiry/consumption. R-02-A retains create-only
  reservation ledger protection. No finance occurs during issuance/replay.
- `operationTransactions` currently invokes `onReplay` INSIDE the SDK callback.
  An aborted/retried callback can run that process-side hook more than once,
  before a successful transaction. Existing hook consumers assign local state;
  subscription cancellation also accumulates opened Slots in a Set across attempts.
  These are not proof of duplicate finance, but require attempt-local handling.
- `waitlist-recovery-tasks.ts:enqueueWaitlistRecovery` atomically enqueues a new
  generation with the seat-opening source. `waitlist-recovery.ts:claim` uses a
  processing token and two-minute dueAt lease; runClaim invokes separate promotion
  transactions. `settle` checks generation/token, but not lease expiry. Critically,
  `waitlist.ts:promoteOneWaitlistEntry` receives NO lease: an old claimant can
  mutate a queue or reserve a session after ownership was superseded. Receipt and
  capacity/credit guards prevent repeating a particular committed promotion, but
  do not authorize a stale worker's NEXT promotion. Fence each effect transaction.
- Promotion writes Booking, create-only reservation, balances/count, queue outcome,
  system receipt and audits together. Crash before commit leaves none; crash after
  commit/before task settlement leaves a recoverable processing task, not a missing
  financial commit. Recovery must inspect current queue/receipt rather than repeat
  a reservation. Re-enqueue/replacement must conflict with the old effect's task read.
- Waitlist task states remain pending/processing/complete; failure records pending
  with backoff/redacted promotion_failed, or lease expiry permits recovery if even
  settlement fails. No schema/status migration or abandoned-work scanner is needed.
- `team.ts` invitation callbacks store no plaintext result; replay preflight and
  callback replay suppress token/SMTP repetition. `whatsapp/service.ts` commits a
  local send reservation/receipt before external fetch; failure after dispatch
  remains uncertain and is never an automatic resend. Festival `mutate` commits
  its receipt with the target/outbox; import chunks have atomic cursors/audits.
- Festival `worker.ts:claimTarget/finish` separately owns job tokens; finish rejects
  replacement tokens and can reconcile a definitive late response under its same
  token. Its pre-send check reads run/contact but not current job ownership/lease.
  Tighten that check without changing delivery/retry policy. External calls cannot
  be atomically fenced with a Firestore commit; do not claim exactly-once delivery.
- Worker endpoints still require existing secrets; tenant/Slot identity comes from
  trusted task references. This is existing receipt/promotion hardening, not the
  future recurring worker implementation tracked by R-14; R-14 remains open.

### Implemented safeguards and unchanged contracts

- `operationTransactions`: SDK callback returns an attempt-local result/replay
  envelope. `onReplay` runs once after the successful SDK transaction returns,
  never inside an aborted attempt. This hook is process-local follow-up, NOT an
  exactly-once external side-effect mechanism across separate retries.
- `entitlements.cancelSubscription`: clear opened-Slot follow-up state at the
  start of each financial attempt and on committed replay. A retry cannot nudge
  Slots accumulated from a discarded attempt; committed legacy replay still uses
  the existing trusted cancellation query. No renewal/lifecycle algorithm changed.
- `bookings.cancelCustomerBooking`: an issued request reaching an occupied
  cancellation ledger with an unresolved Booking now raises typed intent conflict.
  It cannot manufacture a committed cancellation result from ledger existence.
  Proven receipt/legacy retries still replay before that callback; no historical
  ledger is overwritten or repaired.
- `waitlist-recovery-tasks.readWaitlistRecoveryLease`: check exact trusted task
  path, processing state, token, positive generation and unexpired dueAt in the
  effect transaction. Return a check to repeat immediately before writes after
  domain reads. `WAITLIST_RECOVERY_LEASE_LOST` aborts all staged effects.
- `promoteOneWaitlistEntry`: the worker passes its lease; read/check it in EACH
  transaction attempt before queue expiration, ineligible-entry updates or any
  promotion/accounting write. Task replacement/re-enqueue participates in this
  transaction's conflict set. Non-worker internal promotion keeps its existing
  domain rules; all current production recovery calls pass the trusted lease.
- `waitlist-recovery.claim/runClaim/settle`: reject malformed generations; carry
  ownership into promotion; stop an obsolete worker without settling another
  owner's task. Settlement checks lease expiry too and reports completion only
  if its settlement committed. Existing pending/processing/complete, two-minute
  lease, retry backoff, task identity and discovery bounds are unchanged.
- Festival worker: resolve Auth status before the final transactional run/contact/
  job preflight; verify job token, sending state and unexpired lease. Lost ownership
  must NOT dispatch or mark skipped. Skip settlement also checks expiry. Existing
  same-token definitive late provider evidence remains reconcilable; replaced
  tokens cannot settle. No network call moved into a transaction or send retry
  policy changed. Provider delivery cannot be atomically committed with Firestore.

Receipt schema remains VERSION 1: absent -> issued only by fresh server issuance;
issued -> committed only with its domain transaction; committed -> recorded replay
without financial work. Provable legacy absence -> committed adoption with no
financial work. Processing is transient transaction execution; rollback/failure
leaves issued, and interrupted post-commit response leaves committed. Unsupported
processing/failed/completed/interrupted receipt status strings are rejected, not
reset. No new persisted receipt statuses, processing lease, error writer, cleanup
scanner, collection, migration or expiry/renewal/accounting policy was introduced.

Ownership replacement is protected by the task read/version conflict in the same
financial transaction. Lease time is checked per attempt and again before writes
using trusted server time. This is not proof of an exact physical-commit-time
clock predicate or globally synchronized clocks. A valid earlier committed Booking
is not undone by a later takeover. Receipt deletion/corruption and mixed old/new
writers are not automatic repair paths; R-02-D rollout/closure review remains.

### Verification evidence (observed, not inferred)

Source: actual SDK transactions against local demo Firestore, 127.0.0.1:8088,
project `demo-studioflow`. External providers were mocked. Faults emulate process
interruption at transaction/response boundaries; no literal OS-kill guarantee is
claimed. SDK ABORTED code 10 is injected after real callback staging, and actual
SDK callback retry counts plus balances/counts/Bookings/immutable ledgers/receipts
are asserted. New worker tests use per-Studio recovery; fixtures close abandoned
local tasks so unrelated collection-group scans do not consume them.

Final focused command:

```powershell
$env:FIRESTORE_EMULATOR_HOST='127.0.0.1:8088'; npm test -- --exclude '.vercel/**' tests/operation-concurrency.emulator.test.ts tests/festivals.test.ts
```

Observed: **49 passed, 0 failed, 0 skipped; 2 files passed; exit 0**, 33.91 s.
21 are new real-emulator concurrency/recovery cases; festival's 28 provider-mock
cases include 3 new stale-dispatch/settlement cases. Tests cover same/conflicting
intent, issuance retry, financial retry, pre-commit abort, post-commit lost response,
post-success hooks, unsupported states, concurrent cancellation, occupied ledger,
lease token/generation/expiry/path mismatch, expiry after domain reads, takeover
on transaction retry, post-promotion interruption, expired settlement, malformed
claim, concurrent legacy adoption and attempt-local cancellation follow-up.

Development evidence is retained: the first focused run had 45 pass/1 fail (18
emulator + 28 festival cases). Its expired festival claimant incorrectly became
skipped; production checks were corrected, not the expectation weakened. The
intermediate 20-emulator + 28-festival run passed all 48 cases. The final 49-case
run above includes the added unresolved-cancellation ledger case.

Relevant existing regression command:

```powershell
$env:FIRESTORE_EMULATOR_HOST='127.0.0.1:8088'; npm test -- --exclude '.vercel/**' tests/operation-intent.emulator.test.ts tests/operation-intent.test.ts tests/subscription-renewal.emulator.test.ts tests/reservation-collision.emulator.test.ts tests/firestore-emulator.test.ts tests/booking-membership-regressions.emulator.test.ts tests/attendance-roster.emulator.test.ts tests/waitlist-recovery.emulator.test.ts tests/waitlist-views.emulator.test.ts tests/schedule-overlap.emulator.test.ts tests/whatsapp.test.ts tests/waitlist-recovery-routes.test.ts
```

**Evidence limitation:** the tool-host reset lost this command's console/process
handle. Its Vitest merged cache showed nonzero durations and failed:false for
11 selected canonical files (including R-01/A/B, accounting, waitlist recovery and
worker authority); schedule-overlap was failed:true. The cache does NOT provide
per-case counts, skip counts, original error text or aggregate exit code. No
120-case passing aggregate is claimed. Historical/generated entries in that
merged cache were excluded from this evidence. The filtered snapshot is saved at
`C:/Users/Admin/AppData/Local/Temp/codex-r02c-regression-cache.json`.

Only the failed schedule suite was rerun for investigation, without changing code
or weakening a test:

```powershell
firebase emulators:exec --only firestore --project demo-studioflow "npm test -- --exclude '.vercel/**' tests/schedule-overlap.emulator.test.ts --reporter=default --reporter=json --outputFile=C:/Users/Admin/AppData/Local/Temp/codex-r02c-schedule-results.json"
```

Observed: **12 passed, 0 failed, 0 skipped; 1 file passed; exit 0**, 36.15 s.
The emulator was shut down by emulators:exec. The original aggregate failure did
not reproduce in isolation; its cause is unverified because the console was lost.
Do not call it proven emulator flakiness or a production concurrency guarantee.
Passing regression suites were not rerun after the user's incremental test rules.

Final `npm run typecheck`: **exit 0** after the final source/test changes. The early
new test ledger projection typing error was corrected before that final pass.
No application code changed after these final passing checks. No full suite,
build, lint, browser, SMTP/provider delivery, cloud load, deployed scheduler,
production/staging data/configuration or release check was performed in C. The
previously documented unrelated invitation-email quota-wrapper issue is untouched.

### Exact R-02-C file scope and handoff

Modified services:

- `lib/operation-receipts.ts` — post-transaction replay outcome hook.
- `lib/bookings.ts` — fail closed on inconsistent cancellation ledger completion.
- `lib/entitlements.ts` — attempt-local cancellation follow-up state.
- `lib/waitlist-recovery-tasks.ts` — trusted ownership/lease assertion and typed loss.
- `lib/waitlist-recovery.ts` — claim validation, effect lease and safe settlement.
- `lib/waitlist.ts` — fence existing recovery effects before writes.
- `lib/festivals/worker.ts` — owned preflight and non-stale skip settlement.

Tests/documentation:

- Added `tests/operation-concurrency.emulator.test.ts`.
- Updated `tests/festivals.test.ts` only for relevant worker ownership regressions.
- Updated this audit and `docs/IMPLEMENTATION_PLAN.md` only where C status/evidence
  and its dependency references changed. R-01/A/B suites and business policies
  were not edited. No unrelated source or Firebase rules/index/config edits.

R-02-C is implemented and locally verified to the exact evidence above. Parent
R-02 stays OPEN/BLOCKER. **STOP before R-02-D**; its closure review must address
remaining rollout/legacy/retention/read-budget evidence and the lost aggregate
regression output. No broad accounting/auth refactor, recurring worker/allocation,
other R-item implementation, production data write or deployment occurred.
Future R-14 recurring workers and R-17 notification delivery remain open. The
existing waitlist fencing improvement is required by this authorized C slice and
does not close those broader barriers.

## 7f. R-02-D closure review — 2026-11-24

**Review completed; closure NOT accepted. R-02 remains OPEN/BLOCKER.**
This authorization is for the R-02 closure/evidence review and the two technical
documents only. No application/test changes, deployment, production inspection or
other R-item work was performed. R-01/A/B/C implementations and D-FWS-01–22 remain
unchanged. Completing this review does not assert that every R-02 exit gate passed.

### Evidence accepted, without rerunning passing tests

- A (§7b): existing reservation key/create-only protection, historical retry and
  same/conflicting Slot races have recorded local emulator evidence.
- B (§7d): explicit per-kind comparison, trusted original funding/source context,
  fail-closed unknown IDs, receipt/effect atomicity and original-result replay are
  present. The 48-case final follow-up includes 20 B emulator, 16 R-01 and 8 A
  cases, plus 4 pure cases. Its earlier 141-case selection predates the final
  predecessor-term change; it is not a fresh current-source aggregate.
- C (§7e): accept the directly observed 49-case focused run (21 emulator/28
  provider-mock cases), final typecheck and isolated 12-case schedule investigation.
  Do NOT add overlapping selections together as unique coverage.
- C's lost regression console remains lost. The saved filtered cache records 11
  selected files without failure and one schedule failure, not per-case/skip/exit
  totals. The saved schedule JSON was read in D and confirms 12 passed, zero
  failed/pending and success:true. This is artifact inspection, not a test rerun;
  it neither reconstructs the old failure cause nor proves an aggregate pass.
- Actual wrapper and worker code was inspected: `operationTransactions` completes
  the receipt with domain work in one SDK transaction; replay hooks run afterward.
  `readWaitlistRecoveryLease`, promotion and settlement check trusted task scope,
  token/generation and lease within the effect transaction. No persisted processing
  receipt, competing failed writer or unsafe receipt-reset recovery was introduced.

### Applicable writer/intent review

The register contains 27 client-operation kinds plus system promotion. The B
inventory remains the detailed field/caller contract; this is its closure delta.

- Booking create/cancel/reschedule: original customer/subscription/Slot/reservation
  binding and same/conflicting intent have direct targeted evidence. Cancellation
  of an unresolved Booking with an occupied ledger fails closed after C. Legacy
  cancellation result reconstruction has the new gap D-01 below.
- Provisioning, adjustment, pause/resume: binding and projected renewal lifecycle
  remain present; funding/term changes, adjustments and pause days have targeted
  evidence. Assignment/renewal customer/Plan changes and cancellation mode/reason
  still need an explicit operation-family coverage mapping (D-02).
- Attendance: marking outcome, original funding and trainer reassignment are
  covered. Ordinary correction regression is distinct from demonstrating rejection
  of a reused correction ID with a changed reason/outcome/Booking (D-02).
- Waitlist: current production recovery passes the lease to promotion; entry-cycle
  replay and system context/fencing are covered. Join/withdraw/removal are bound
  by source, but removal target/reason conflicts are not established merely by
  the ordinary view/removal regressions or the client issuance adapter (D-02).
- Plans/classes/Slots/platform palettes and incidents: source shows per-kind field
  lists and the shared receipt gate. Schedule overlap tests prove overlap rules,
  not rejection of every changed operation-defining payload. The reviewed four
  R-02-specific suites do not supply direct per-family negative intent/legacy
  evidence for these paths. This is a coverage gap, not proof the gate is absent.
- Invitations: secret-free replay and explicit reissue are covered in B; no secret
  is stored in a receipt. Messaging/festival paths retain separate local intent,
  job token and provider-outcome boundaries. Their mock tests cannot establish
  exactly-once SMTP/provider delivery, which is not an R-02 closure promise.
- Source-derived incident/recovery identities and import checkpoints remain
  separate from client UUID issuance; no new competing financial writer was found
  in the targeted boundary review. This does not close R-03/R-04/R-14/R-17.

### R-02 closure gaps (not new R-items or business decisions)

**D-01 — HIGH, source-verified legacy cancellation result validation gap.**
Affected: `lib/operation-receipts.ts:verifiedLegacy`, booking.cancel branch;
`lib/bookings.ts:CancellationResult/cancelCustomerBooking` is the reference contract.
The CURRENT writer does store `cancellationKind`; there is no current-writer
omission. However, the legacy verifier requires cancellation operation/status and
a truthy creditOutcome, then returns `kind: b.cancellationKind` without checking
that kind exists, is free/late or agrees with the terminal status. A legacy record
missing kind can pass the proof checks and produce result.kind=undefined. The
receipt adoption then stages that result. `lib/firebase/admin.ts` enables no
ignoreUndefinedProperties setting, and the installed Firestore serializer rejects
undefined object values. The expected SDK failure is inferred from these sources,
NOT reproduced in a new emulator run in D. Invalid truthy creditOutcome values
also are not explicitly rejected by this branch before result construction.

Risk: an older/incomplete or inconsistent cancellation can escape the approved
typed-review path and fail receipt adoption, or return an invalid replay shape.
This is not evidence of duplicate deductions or production corruption. The
accepted legacy exception permits refusal with a typed review error, not guessing
missing fields valid or persisting an unchecked result.

Smallest proposed follow-up: validate terminal outcome/result fields; derive free/
late from the already-proven terminal status when sufficient, reject contradictory
stored kind/outcome/ledger evidence, and otherwise return the existing typed legacy
review error. Do not recompute against today's cutoff, recancel, move funds or
migrate history. Required focused emulator evidence: complete free/late and expired
credit outcomes; missing kind; contradictory kind/status; invalid outcome or ledger
proof; same-ID replay and zero additional domain/ledger writes. Not implemented.

**D-02 — HIGH, full operation-family closure coverage is not evidenced.**
Affected: `operationFields`, `parseOperationInput`, `verifiedLegacy`, their service
entry points and `tests/operation-intent*.test.ts`/concurrency tests. Four generic
canonical tests and shared-wrapper races do not demonstrate every applicable
family's parser/field mapping and historical proof/result. In particular the
missing-kind branch above is not exercised by the existing complete-legacy Booking
CREATE test. Add a compact family-to-test map and only missing targeted conflict/
legacy cases; do not demand every payload permutation or rerun every ordinary UI
test. Existing positive accounting regressions remain valid evidence for their
actual scenarios. No failing implementation is inferred solely from absent tests.

**D-03 — MEDIUM, aggregate evidence provenance is incomplete.**
The C console/exit/counts cannot be reconstructed from merged cache or passing
isolation. Preserve the failed flag, unknown cause and separate passing report.
Do not rerun passing suites now just to erase this limitation. After a separately
authorized D-01 source fix/new D-02 tests, plan ONE focused-plus-relevant-regression
run and retain its machine-readable report/exit code. A new source change justifies
that run under the user's rules. No need for full suite, lint/build or cloud work
solely to close this evidence gap. No such run was executed in D.

### Release conditions kept separate from local R-02 closure

Receipt retention currently has no TTL/cleanup writer: do not delete a committed
binding or silently issue a fresh ID for an uncertain old operation. Before rollout,
document the compatible writer/client version set, older-client review response,
support handling for unverifiable history and conservative receipt preservation.
Do not claim a production legacy inventory or add a migration without authorization.
Measure added receipt/authority/source/task reads with the owning query/operational
work. Production IAM/index/scheduler/load/provider validation and the unrelated
invitation-email quota-wrapper failure are not fixed by this review and must not
be relabelled as passed R-02 checks. Existing R-04/R-14/R-16/R-17 gates remain their
own work; none is implemented here or used to reopen an approved business policy.

### Testing, files and stop point

D executed **zero application tests** and no typecheck/lint/build/emulator start:
source/artifact review and documentation checks only; application pass/fail/skip
counts for D are N/A. Prior A/B/C results retain their dates and limitations.
Only this audit and `docs/IMPLEMENTATION_PLAN.md` were edited. No application,
test, approved policy, Firebase rules/index/configuration or production data change.

R-02-D review is performed, but parent closure is deferred on D-01/D-02, with D-03
tracked as an evidence limitation. Next bounded work would be the R-02-specific
legacy result validation and missing coverage, under a NEW explicit authorization.
STOP here: do not begin that fix, R-03 or another R-item, deploy, or enable recurring
generation. There is no unresolved product-owner business-policy decision.

## 7g. Authorized R-02 legacy validation/coverage follow-up — 2026-11-24

**Historical result before §7h: legacy/intent cases passed; combined regressions
failed and R-02 remained open. The later accepted local closure is in §7h.**
The product owner authorized the D-01 fix, missing D-02 tests and one combined
focused/regression run. R-01/A/B/C, receipt v1, IDs, accounting and approved business
decisions are preserved. No other R-item, migration, deployment or production work.

### Changes and coverage map

- `lib/operation-receipts.ts:verifiedLegacy`, booking.cancel branch only: derive
  free/late from the already-proven terminal status, without consulting today's
  cutoff. An absent redundant cancellationKind is allowed; an invalid present kind
  needs typed legacy review and a contradictory valid kind is an intent conflict.
- Validate creditOutcome against released/expired/consumed and its consistency with
  free/late status. Require ledger reference, Slot, actor, action and amount, and
  compare them with that original cancellation. Missing proof returns the existing
  typed legacy-unverifiable error; contradictory proof returns typed intent conflict.
  A verified result contains a defined, validated kind. No historical source/ledger
  is rewritten and no financial callback is replayed to reconstruct the result.
- Added `tests/operation-intent-closure.emulator.test.ts`: 22 hand-written service
  cases exercise the real issuance/parser/receipt and domain service entry points.
  Each changes applicable schema-valid intent fields under the same issued ID,
  checks committed replay, and models pre-receipt data to test adoption or the
  approved review-only fallback. All 47 cases passed in the approved run below.
- Service cases cover assign/renew customer and Plan, subscription cancellation
  target/mode/reason, pause days/resume target, adjustment target/amount/reason,
  Plan fields, attendance/correction Slot/Booking/outcome/reason, waitlist
  join/withdraw/removal target/reason, Class fields, Slot creation/update fields,
  incident policy/waive/reverse/review, invitation metadata/reissue target and all
  platform palette fields. Domain/audit/member/ledger snapshots check no extra
  writes; platform palette/audit scope is checked separately.
- The completeness assertion maps these 22 kinds plus the 5 existing targeted
  Booking/provider kinds to all 27 registered client kinds. Existing B/C suites
  retain Booking, system promotion and provider concurrency coverage. This does
  not claim every payload permutation or provider delivery behavior is tested.
- Additional definitions: 6 complete cancellation replay cases (free/released,
  free/expired, late/consumed, each with/without redundant kind); 16 missing or
  contradictory kind/outcome/ledger cases; immediate subscription-cancellation
  legacy adoption and completed-reschedule legacy adoption. Assertions preserve
  historical financial state, reject receipt adoption on invalid proof and retain
  historical outcome after session start/subscription expiry.
- New suite total: **47 defined cases**, including the registry completeness case.
  Mutable/unprovable Plan/Class/Slot/palette creation, end-of-term cancellation and
  resume history explicitly expect typed review rather than unsafe reconstruction.
  Local fixture-only receipt removal models old data; no production deletion or
  migration is performed. Recovery nudges are suppressed for isolated assertions;
  existing C/worker regressions remain in the planned combined selection.

### One planned verification run and actual result

The initial submission was declined without execution. After explicit product-owner
approval, this exact combined command executed ONCE:

```powershell
firebase emulators:exec --only firestore --project demo-studioflow "npm test -- --exclude '.vercel/**' --maxWorkers=1 tests/operation-intent-closure.emulator.test.ts tests/operation-intent.emulator.test.ts tests/operation-concurrency.emulator.test.ts tests/operation-intent.test.ts tests/subscription-renewal.emulator.test.ts tests/reservation-collision.emulator.test.ts tests/firestore-emulator.test.ts tests/booking-membership-regressions.emulator.test.ts tests/attendance-roster.emulator.test.ts tests/waitlist-recovery.emulator.test.ts tests/waitlist-views.emulator.test.ts tests/schedule-overlap.emulator.test.ts tests/whatsapp.test.ts tests/festivals.test.ts tests/waitlist-recovery-routes.test.ts --reporter=default --reporter=json --outputFile=C:/Users/Admin/AppData/Local/Temp/codex-r02-closure-results.json"
```

Observed: **214 passed, 2 failed, 0 skipped; 13 files passed, 2 files failed
(216 tests / 15 files); exit 1**, 169.34 s. All **47 new closure tests passed**.
The R-02-B 20-case and R-02-C 21-case suites also passed. The command used the
local demo Firestore emulator, one suite worker, actual concurrent SDK operations
inside race tests, and mocked external providers. Generated `.vercel` copies were
excluded. The emulator shut down when emulators:exec finished.

Actual failures, preserved without weakening assertions or retrying tests:

1. `tests/schedule-overlap.emulator.test.ts:121` — "serializes two edits moving
   different slots into the same free period": the losing request returned
   `3 INVALID_ARGUMENT: Transaction is invalid or closed.` instead of the expected
   `TRAINER_SLOT_OVERLAP`. Later assertions in that test were not reached.
2. `tests/subscription-renewal.emulator.test.ts` — "replays concurrent identical
   renewals with one expiry and one allocation": the concurrent request rejected
   with the same SDK error. The stack includes `lib/entitlements.ts:122` and
   `lib/operation-receipts.ts:292`. Post-success accounting assertions in that test
   were not reached; do not claim this race passed or that it duplicated finance.

Both are current verification blockers. Their underlying cause is NOT established
by this run; do not dismiss them as proven emulator flakiness or assume the old C
failure had the same cause. No application code was changed or further test run
started to investigate them under this execution-only instruction.

Durable report:
`C:/Users/Admin/AppData/Local/Temp/codex-r02-closure-results.json`.
Its counts/failure names were read after completion; success is false. SHA-256:
`906cc771567c62533f2bdcaef61c16943d63d0616cbf8e3ffccd0be37350b1e2`.
This supplies a traceable CURRENT aggregate, not a reconstruction or deletion of
the historical C console loss/failed flag.

Typecheck's prior **exit 0** remains prior evidence; it was **not repeated**.
No additional application tests, lint/build, deployment, provider send or live
Firebase inspection. Only the audit/checklist changed after this approved run.

### Gate at that failed run and exact file scope

- D-01: implemented and verified by the new valid/invalid legacy cancellation cases.
- D-02: the added operation-family conflict/legacy cases and registry mapping passed;
  this does not override the two failing concurrency regressions.
- D-03: current aggregate/exit/report recorded. Historical C evidence limitations
  remain explicit; no old failed flag was erased or historical pass invented.
- OPEN verification gate: investigate the two SDK invalid/closed-transaction
  failures above under a new explicit instruction. Parent R-02 is NOT closed.
- Files changed in this slice: `lib/operation-receipts.ts`; new
  `tests/operation-intent-closure.emulator.test.ts`; this audit; and
  `docs/IMPLEMENTATION_PLAN.md`. No R-01/A/B/C tests, unrelated source, Firebase
  configuration/rules/indexes or approved policies changed.

The execution-only instruction changed only this audit and the implementation
checklist. STOP after recording these results: do not rerun tests/typecheck, change
application code, mark parent R-02 resolved, start another R-item or deploy.

## 7h. Closed-transaction recovery and local R-02 closure — 2026-11-24

**R-02 RESOLVED LOCALLY for the current implemented writers and tested scenarios.**
The two §7g failures were investigated and the authorized combined verification
passed. This closes the R-02 source/verification gates, not deployment, recurring
generation, all cloud interleavings or other R-items. R-01/A/B/C remain preserved.

### Diagnosis and smallest change

The failed run's emulator log records transaction lock timeouts and subsequent
`Transaction is invalid or closed.` failures from
`EmulatorTransactionManager.reuseExisting`. Its pre-fix log was preserved at
`C:/Users/Admin/AppData/Local/Temp/codex-r02-before-recovery-firestore.log` before
starting the new emulator. The installed SDK's `transaction.js:rollback` retains
the previous transaction ID; `withLazyStartedTransaction` supplies it as
retryTransaction. Its `isRetryableTransactionError` retries code 3 only for the
different message `transaction has expired`. The observed closed-transaction
error therefore escaped to both receipt-backed services. This establishes the
recovery gap and observed emulator sequence, not a reproduced production incident
or a claim to explain every source of contention.

`lib/operation-retry.ts:retryClosedOperationTransaction` now wraps ONLY the SDK
transaction call inside `operationTransactions`:

- Match RPC code 3 (numeric/string) with exact closed-transaction details; use the
  exact coded message only if details are absent. Unrelated INVALID_ARGUMENT,
  intent/legacy errors, authorization, quota and native ABORTED handling are not
  converted into blanket retries. Conflicting explicit details are not overridden.
- Start a NEW SDK transaction, avoiding reuse of the abandoned transaction ID.
  Keep the SAME operation ID, request and receipt. Each attempt rereads authority,
  receipt/intent and trusted source state and runs normal domain validation.
- Permit at most TWO additional SDK starts (three total) with 100–149 ms and
  200–249 ms backoff. Existing SDK retries remain intact inside each start; this
  is a bound on SDK starts, not a new global latency SLA. Exhaustion propagates
  the final error without inventing a completed receipt or financial repair.
- A rollback leaves issued/no committed effects. If a commit succeeded but its
  response was lost, the new transaction replays the stored receipt instead of
  allocating again. Replay hooks remain outside the whole successful transaction
  recovery. No external send is enclosed by this helper.

No change to R-01's projected expiry/renewal eligibility, subscription accounting,
Slot overlap/capacity rules, authorization policy, v1 schema or persisted IDs.
Neither of the two original failing test files/assertions was modified.

### Single combined run and verification evidence

```powershell
firebase emulators:exec --only firestore --project demo-studioflow "npm test -- --exclude '.vercel/**' --maxWorkers=1 tests/operation-retry.test.ts tests/operation-intent-closure.emulator.test.ts tests/operation-intent.emulator.test.ts tests/operation-concurrency.emulator.test.ts tests/operation-intent.test.ts tests/subscription-renewal.emulator.test.ts tests/reservation-collision.emulator.test.ts tests/firestore-emulator.test.ts tests/booking-membership-regressions.emulator.test.ts tests/attendance-roster.emulator.test.ts tests/waitlist-recovery.emulator.test.ts tests/waitlist-views.emulator.test.ts tests/schedule-overlap.emulator.test.ts tests/whatsapp.test.ts tests/festivals.test.ts tests/waitlist-recovery-routes.test.ts --reporter=default --reporter=json --outputFile=C:/Users/Admin/AppData/Local/Temp/codex-r02-transaction-recovery-results.json"
```

Executed ONCE after the fix: **232 passed, 0 failed, 0 skipped; 16 files passed;
exit 0**, 178.96 s. Real local demo Firestore used 127.0.0.1:8088; external providers
were mocked. One suite worker avoids cross-suite discovery interference; race tests
still make concurrent SDK calls. Generated `.vercel` copies were excluded.
The emulator shut down after completion. No test rerun was performed.

- Original renewal suite: all 16 passed, including concurrent identical renewal
  replay with one expiry/allocation. Original Slot-overlap suite: all 12 passed,
  including the competing edits with the expected overlap rejection.
- Added 12 pure tests for exact classification, successful result preservation,
  bounded exhaustion and non-retryable domain/legacy/validation/quota/native errors.
- Added 4 real-emulator fault cases to C's existing 21: closed pre-commit attempt,
  lost post-commit response, changed funding on restart and persistent exhaustion.
  They assert stable receipt identity, one or zero committed financial effects,
  unchanged ledgers/count/balance on abort, and current-context revalidation.
- All 47 legacy/intent closure tests, 20 B cases, 8 A cases and the named ordinary
  booking/accounting/attendance/waitlist/provider/worker-authority selections passed.
  These are one run's 232 cases, not sums of overlapping historical selections.

`npm run typecheck` also ran once after these source/test changes: **exit 0**.
No lint/build/full-suite, browser, production/provider, scheduler or deployment
check was run. The unrelated invitation-email quota-wrapper issue was not changed
and its previously failing full-suite check is not claimed passed.

Durable JSON report:
`C:/Users/Admin/AppData/Local/Temp/codex-r02-transaction-recovery-results.json`.
Observed success:true; SHA-256:
`4f9aa7c51cc9b4e8f92a2d5aeda881069ad14b9feb41a2e62388428d4539e8ee`.
The §7g report (214 pass/2 fail) and older C evidence limits remain historical;
neither was overwritten or relabelled as passing.

### Scope, closure and stop

Changed ONLY `lib/operation-receipts.ts`; new `lib/operation-retry.ts`; appended
tests in `tests/operation-concurrency.emulator.test.ts`; new
`tests/operation-retry.test.ts`; this audit; and `docs/IMPLEMENTATION_PLAN.md`.
No other application source, R-01/A/B original assertions, Firebase configuration,
rules/indexes, approved policies, production data or deployment changed.

D-01/D-02 legacy/intent gates and D-03 current evidence were verified; the final
concurrency verification gate is now passed and the D closure verdict accepted
locally. Remaining receipt rollout/legacy support/retention, read budgets, cloud
load/index/IAM and future worker/feature conditions retain their separate owners;
local closure does not authorize those changes or guarantee success after an
arbitrary outage beyond the bounded retries. Existing receipts/history are retained.

STOP after R-02. Nineteen parent findings remain open; no R-03/R-04/other R-item
was started and recurring generation remains disabled. Further work needs its own
instruction; no deployment is authorized.

## 8. Audit validation and remaining unknowns

Performed: repository inventory and symbol/call-site searches, source/config/test
definition inspection, decision/rule/dependency consistency review. The document
register and plan checklist are checked structurally after this refresh: 21 stable
findings, R-01 resolved, 20 open with severity-matched unchecked entries, valid ID
references and balanced Markdown fences. These are documentation checks, not
application tests. A content fingerprint comparison of the 344 inventoried
application, service, test, script, documentation and root source/configuration
files checks that only this audit and the plan changed during the refresh.
Environment secrets, Git internals, generated logs/typecheck cache and binary/public
assets are excluded and are not touched. Pre-existing modifications, including the
authorized R-01 code/tests, are preserved.

Not performed: any application suite/lint/build/typecheck, emulator startup or
fixture writes, dependency install, web/provider inquiry, Firebase/hosting queries,
index/rules validation against a deployed project, SMTP send, scheduler invocation,
production browsing or feature enablement. Historical STATUS test counts and
historical SMTP checks are explicitly not current audit execution evidence. §7
records prior tests actually observed in this session, separately from this audit.

The approved specification's T-01 source-defect description predates the R-01 fix;
its current technical status is the resolved entry and evidence here. No approved
business policy is superseded by that status update. Editing the specification,
decision register, rules or baseline documents is outside this two-document refresh.

Remaining unknowns are technical: current deployed indexes/config/IAM, supported
scheduler and runtime limits, clock behavior/observability, actual data invariants,
provider outcome reconciliation, workload/cost and measured contention. Address
them with the stated implementation/staging evidence; do not invent infrastructure
or a new policy. There are no pending D-FWS business approvals in this audit.

The documentation-only refresh evidence above remains historical. The later,
explicitly authorized R-02-A implementation/verification is recorded in §7b;
the statements that the audit itself ran no tests do not apply to that later task.

Current stop point: R-02 is RESOLVED LOCALLY (§7h): final combined run 232 passed,
0 failed, 0 skipped; typecheck exit 0. The two original failed suites/assertions
now pass without weakening. STOP after this R-02 task; do not start another R-item,
repeat passing checks or deploy. Recurring generation remains disabled.


## 7i. Authorized R-03 shared accounting extraction — 2026-11-24

Scope: R-03 only, explicitly authorized after R-02 local closure. No approved
business decision changed. R-01 projected-expiry renewal and R-02 receipt,
legacy-proof, create-only collision, retry and recovery protections are retained.

### Source changes and transaction contract

- `lib/reservation-accounting.ts` owns the internal NEW/read-only adoption/MOVE/
  terminal accounting primitives. It does not start a transaction, issue a
  receipt, authorize an actor, generate an occurrence or publish an action.
- `lib/bookings.ts` retains customer authorization and existing eligibility,
  cancellation classification, reschedule policy, incidents/audits and recovery
  enqueue. Shared primitives stage financial effects inside the existing
  `operationTransactions` callback; its receipt still commits atomically.
- `lib/waitlist.ts:promoteOneWaitlistEntry` prepares NEW accounting before any
  queue write, then checks its existing lease and stages the reservation, queue
  outcome, receipt and audits in the same transaction. No queue-priority or
  flexible-booking behavior changes.
- `lib/attendance.ts:markAttendance` validates original funding/lineage before
  incident writes, then consumes the held reservation through shared settlement.
  Attendance correction remains factual-only, without a second consumption.
- `lib/entitlements.ts:cancelSubscription` validates every future held reservation
  before writes, rejects duplicate held funding/duplicate live customer-Slot
  contexts, projects all releases and then performs the existing final expiry.
  Existing cancellation recovery and replay behavior remain unchanged.

NEW uses create-only Booking/reservation writes; settlement uses create-only
terminal ledger writes. MOVE creates a new Booking but never changes the
original reservation record or debits available sessions. All financial/domain
writes remain in their source Firestore transaction; transaction retries reread
all contexts and never rely on process-local accounting state.

`readHeldReservation` follows backward MOVE links with reciprocal forward and
operation checks, scoped to the same Studio/customer/original subscription/ledger.
It verifies one live confirmed leaf and rejects cycles, forks and inconsistent
historical evidence. Optional legacy redundant fields are validated when present;
when absent, the original Booking and scoped subscription prove the context.
Root reference and reservation action/amount are required; incomplete evidence
fails closed with `BOOKING_INVALID`, with no destructive migration. This validates
live financial mutations; R-02 committed historical replay/legacy exception is
unchanged and still owns retry behavior.

### Verification

One combined run, executed once with the real local Firestore emulator and demo
project (no mocks replacing transaction conflict behavior):

```powershell
firebase emulators:exec --only firestore --project demo-studioflow "npm test -- --exclude '.vercel/**' --maxWorkers=1 tests/reservation-accounting.emulator.test.ts tests/operation-retry.test.ts tests/operation-intent-closure.emulator.test.ts tests/operation-intent.emulator.test.ts tests/operation-concurrency.emulator.test.ts tests/operation-intent.test.ts tests/subscription-renewal.emulator.test.ts tests/reservation-collision.emulator.test.ts tests/firestore-emulator.test.ts tests/booking-membership-regressions.emulator.test.ts tests/attendance-roster.emulator.test.ts tests/waitlist-recovery.emulator.test.ts tests/waitlist-views.emulator.test.ts tests/schedule-overlap.emulator.test.ts tests/booking.test.ts tests/attendance.test.ts tests/entitlements.test.ts tests/subscription-lifecycle.test.ts tests/waitlist.test.ts --reporter=default --reporter=json --outputFile=C:/Users/Admin/AppData/Local/Temp/codex-r03-accounting-results.json"
```

Result: **253 passed, 0 failed, 0 skipped; 19 canonical files; exit 0; 211.78 s**.
The new R-03 file contributed **25 passing tests**. The other 228 cases include
R-01 renewal/expiry/pause/old-funding settlement; R-02 A/B/C/closure/legacy/retry;
Slot-edit concurrency; booking/cancellation/reschedule; attendance/correction;
subscription lifecycle and waitlist recovery/views. Both manual/promotion races
ran concurrent SDK operations: one final seat and one last available session.
This is evidence for those scenarios, not a guarantee about unimplemented writers.
No existing regression test or assertion was weakened or modified.

Durable JSON: `C:/Users/Admin/AppData/Local/Temp/codex-r03-accounting-results.json`;
SHA-256 `fbdad4afab49363fb1d4acde5a4b07c814827e7e693fbda9f983f072bc6c7300`.
The emulator shut down normally. No passing test was rerun. `.vercel` copies were
excluded; no full-suite or production/provider delivery claim is made.
`npm run typecheck` ran once for the completed source/tests: **exit 0**.
No lint or build was run (no UI/route changes).

### Remaining boundaries

R-04 stays OPEN. The original dependency graph is a release/integration order:
this explicitly authorized extraction retains existing guards, rather than
implementing current-actor authorization work or exposing new system authority.
Before unattended/new callers, R-04 must provide that trusted authority contract.
No fixed/alternative writer exists, so no claim is made about races against
those future writers; their shared primitive integration, occurrence adoption
and fulfillment are R-06/07/08/10/19 evidence, not implemented here.

Lineage reads grow with the actual MOVE chain (cycle-detected, no arbitrary cap
that would silently invalidate legitimate history). NEW performs defensive
Booking/duplicate reads even where a caller already checked them; held validation
adds a live-leaf equality query. Local emulator evidence does not prove production
index availability, latency, read budgets or rollout readiness. R-16/19/21 remain
open for that operational proof. Immediate cancellation retains its existing
transaction-size limitation (R-13); this task does not add chunked cancellation.
No application authority, Firebase configuration, rules, indexes, deployment,
production data or production generation was changed. STOP after R-03.


R-03 changed files: `lib/reservation-accounting.ts`, `lib/bookings.ts`,
`lib/waitlist.ts`, `lib/attendance.ts`, `lib/entitlements.ts`,
`tests/reservation-accounting.emulator.test.ts`, this audit and
`docs/IMPLEMENTATION_PLAN.md`. R-01/R-02 implementation/tests were preserved.
R-03 is resolved locally for this extraction; 18 parent findings remain OPEN.


## 7j. Authorized six-slice plan — Slice 1 foundations, 2026-11-25

The product owner approved the six-slice scope-reduction plan and authorized
Slice 1 ONLY. D-FWS-01–22, R-01/R-02/R-03 and their regression assertions are
preserved. R-04–R-21 remain OPEN; foundation progress is not parent closure.

### Implemented source and authority boundaries

- `lib/transaction-authority.ts:readStudioActor` reads current Studio and actor
  membership/roles in the domain transaction. It uses the verified Principal's
  Studio, rejects platform/access-denied workspaces, and provides current roles
  for ownership decisions. No authentication/session system was replaced.
- `lib/schedule.ts` shares that guard for Slot placement and adds it to
  `updateClass`/`cancelSlot`; cancellation still rejects Booking history. This
  does not implement booked closure or the materialized-change workflow.
- `lib/entitlements.ts:updatePlan`/`retirePlan` and
  `lib/team.ts:updateTeamMembership`/`revokeTeamInvitation` now check current
  transactional actor authority. Invitations/team management stay Owner-only.
  Existing receipt-backed authority remains in R-02's wrapper.
- Pause/resume ownership uses CURRENT roles, not a cached former Staff role.
  `pauseSubscription` performs no separate preauthorization expiry transaction.
  After all ownership/context reads, it uses the unchanged R-01 lifecycle helper
  inside its receipt/domain transaction and validates the projected status.
  Rejected pause rolls back staged lifecycle writes as well as pause writes;
  normal standalone due-expiry processing is unchanged. This intentionally removes
  rejected/foreign pause requests' side effects, not reservation/attendance expiry
  policy. Due pause-end can precede a newly eligible pause atomically.
- `lib/fixed-schedule-guards.ts:readFixedWorkerAuthority` derives Studio, task kind,
  customer and bound subscription from a validated persisted owner path/record.
  Only Series materialization and customer allocation contracts are accepted;
  no payload Principal or fabricated user is used. It checks current membership,
  original bound ownership/expiry or live Class/trainer, and token/generation/lease
  inside each effect transaction, with a final pre-write lease check available.
  There is NO route, claim loop, worker dispatcher or financial effect caller.

The future dispatcher still must authenticate its invocation and check Firebase
Auth account eligibility outside Firestore before dispatch. Existing authenticated
session and worker-secret boundaries are preserved; no exact cross-service
atomicity is claimed. Credential-change/Auth-only operations were not refactored.
These are explicit remaining R-04 integration boundaries, not implemented features.

### Identity, state and shared coordination contracts

`lib/fixed-schedule-contracts.ts` supplies version-1 ordered tuple UUID-v5 codecs
for dated Slots, occurrences and NEW fixed-origin Bookings. The namespace is fixed;
retry, revision, renewal and display values do not alter Slot/occurrence identity.
Stored tuple comparison remains required. New fixed Booking IDs are bounded to
36 characters for long UIDs; existing flexible/promoted ID formats, ledger keys,
receipt issuance and legacy proof are untouched. No existing document is migrated.

Schemas cover weekly same-day templates and inclusive effective dates, one
multi-line approved customer schedule with explicit subscription binding, and
separate generation/offer/fulfillment fields. They require a valid original Slot
identity and complete fulfillment funding, validate an open offer's full-result
block/deadline, and preserve historical Booking fulfillment after offer expiry.
A pure transition guard prevents identity changes, removal of original suppression,
deadline/full-result reset and reopening terminal offers. It is not an allocator
or a replacement Booking lifecycle. New contract-only `*Ms` fields use integral
instants; existing Slot/Booking Firestore Timestamp fields remain unchanged.

`lib/fixed-schedule-guards.ts` also provides:

- `readFixedGenerationGate`: `studios/{studioId}.fixedScheduleGenerationEnabled`
  must be exactly true on an active Studio; missing/false/malformed values are
  disabled. No application setter or production document was written. Future
  generation must read it on every effect attempt. Closure/delivery will have
  separate recovery guards and must not depend on NEW-generation enablement.
- `readCustomerPlacementGuard`: read/stage a shared member placement revision;
  no new lock collection. Existing Booking writers are NOT yet wired to it.
- `assertFixedAttributionAvailable`: separate occurrence-choice/Booking-attribution
  conflict checks, with no linking writes or flexible restriction.
- `assertSlotMutationOpen`: absent closure metadata preserves legacy behavior;
  non-null `fixedClosure` blocks competing mutation. No closure can be started,
  and existing writers are not yet integrated with this new marker.

Source integration, actual overlap query execution, fulfillment/history writes and
closure recovery remain Slices 3–5. Passing these guard contracts does not prove
unimplemented cross-writer races safe.

### Query shapes and budget contract — R-16 foundation only

The executable descriptors are `fixedQueryContracts`; they do not execute queries
or create indexes. All ordinary requests use verified Studio paths. A future
secret-authenticated sweep may discover owner records across tenants, but validates
path/owner/Studio in its effect transaction before acting.

- Series/customer due work: scoped `slotSeries` / `fixedSchedules`, pending or
  processing `work.state`, `work.dueAtMs <= now`, order by due time/document ID.
  `dueAtMs` must represent next runnable time (including lease expiry while
  processing). Use bounded pages and persist cursor/retry progress; never declare
  completion because a page/budget ended. Exact indexes accompany the actual query.
- Customer occurrences: customer UID plus an approved 14-studio-calendar-day
  original-start range, ordered by `originalStartsAtMs`, Series ID and document ID.
  Continue bounded pages; unresolved candidates are reconsidered in approved order,
  without changing their stable IDs or original-full suppression.
- Customer overlap: existing confirmed Bookings for the customer, strict
  `slotEndsAt > candidateStart` and `slotStartsAt < candidateEnd`, ordered by end,
  start and document ID. Member revision coordinates empty ranges and ALL affected
  writers later; only automatic allocation gets the new rejection policy.
- Guard reads are bounded direct document reads: Studio + actor, Studio + owner +
  customer/bound subscription, or Studio + owner + Class/trainer. The current
  implementation does not scan histories. Existing source transaction queries and
  R-03 lineage reads retain their prior budget limits.

Initial future worker budget can reuse the existing bounded route pattern (short
pages and work deadline), but numeric scan limits, complete exception/alternative/
closure query coverage, indexes, real read/write costs and staging readiness must
be established in their owning slices. No new index/configuration is changed here.

### Verification

Executed once with the real local Firestore emulator, isolated demo project and
canonical test paths (generated `.vercel` copies excluded):

```powershell
firebase emulators:exec --only firestore --project demo-studioflow "npm test -- --exclude '.vercel/**' --maxWorkers=1 tests/fixed-schedule-contracts.test.ts tests/fixed-foundation.emulator.test.ts tests/reservation-accounting.emulator.test.ts tests/operation-retry.test.ts tests/operation-intent-closure.emulator.test.ts tests/operation-intent.emulator.test.ts tests/operation-concurrency.emulator.test.ts tests/operation-intent.test.ts tests/subscription-renewal.emulator.test.ts tests/reservation-collision.emulator.test.ts tests/firestore-emulator.test.ts tests/booking-membership-regressions.emulator.test.ts tests/attendance-roster.emulator.test.ts tests/waitlist-recovery.emulator.test.ts tests/waitlist-views.emulator.test.ts tests/schedule-overlap.emulator.test.ts tests/booking.test.ts tests/attendance.test.ts tests/entitlements.test.ts tests/subscription-lifecycle.test.ts tests/waitlist.test.ts tests/access.test.ts tests/auth-server.test.ts tests/team.test.ts tests/schedule.test.ts tests/waitlist-recovery-routes.test.ts --reporter=default --reporter=json --outputFile=C:/Users/Admin/AppData/Local/Temp/codex-fixed-slice1-results.json"
```

**335 passed, 0 failed, 0 skipped; 26 files; exit 0; 214.49 s**.
New coverage: **18 pure identity/state tests + 38 emulator foundation tests**.
The other 279 cases preserve R-01 renewal, R-02 intent/collision/retry/recovery,
R-03 accounting, scheduling, membership/auth and existing booking/attendance/
subscription/waitlist behavior. No existing test or assertion was modified.

The new emulator cases include current-role rejection across six non-receipt
mutations, role revocation racing a domain commit, SDK retry after revocation,
foreign pause without expiry side effects, current multi-role ownership, atomic
pause-end/new-pause handling, default-off/malformed flags, persisted owner/funding
checks, lease/token/generation failures, flag revocation on retry, live trainer
eligibility and shared placement-revision contention. No claim is made about
unimplemented allocation, overlap or closure effects.

JSON: `C:/Users/Admin/AppData/Local/Temp/codex-fixed-slice1-results.json`.
SHA-256: `68d4731686db476125cb4f236aab9137629a9c11f418dbc0ff87d8a4b64dc374`.
The emulator shut down normally. No test was rerun. Slice 1 is complete locally
for its defined contracts/guard scope; all 18 remaining parent findings stay OPEN.
`npm run typecheck` ran once for completed source/tests: **exit 0**.
No lint/build was run; no UI/route changed. No existing test/assertion was weakened.

### Stop point and changed files

Source: `lib/transaction-authority.ts`, `lib/fixed-schedule-contracts.ts`,
`lib/fixed-schedule-guards.ts`, `lib/schedule.ts`, `lib/entitlements.ts`, `lib/team.ts`.
Tests: `tests/fixed-schedule-contracts.test.ts`, `tests/fixed-foundation.emulator.test.ts`.
Docs: this audit and `docs/IMPLEMENTATION_PLAN.md`.

No recurring CRUD, dated Slot generator, allocation, offers UI, new scheduler,
Firebase configuration/rules/index changes, migration, production flag mutation or
deployment was performed. Slice 2 is NOT started. STOP after completed local
Slice 1 verification; wait for explicit authorization for any later slice.


## 7k. Authorized Slice 2 — weekly setup and dated Slots, 2026-11-25

Scope: Slice 2 only, preserving R-01/R-02/R-03, Slice 1 and D-FWS-01–22.
No automatic customer Booking/occurrence generation or production enablement.
Parent findings remain OPEN for their remaining integration/release evidence.

### Implemented behavior and exact boundaries

- `lib/fixed-setup.ts` adds Staff-approved weekly Series and one customer
  schedule, immutable effective-dated revision children, explicit subscription
  binding, customer change-request children/review, and independent fixed
  pause/resume/cancel. Pending requests never replace the approved pattern.
  Approval validates current Studio/actor/customer and owned active funding.
  Renewal does not follow the active membership pointer automatically.
- Current and future revisions are separate. `effectiveFixedVersion` chooses the
  highest approved revision eligible for the requested date, so a later approval
  with an earlier effective date does not resurrect an older future revision.
  It pages descending revision in batches of 20, stopping after five pages with
  an explicit review error rather than choosing incomplete history. Root lifecycle
  remains independent; restart approval records an activation start date.
- `materializeFixedSeries` is an explicitly authorized Staff action, not an
  unattended worker or flag setter. It checks current authority per dated
  transaction and creates ordinary published Slots only within the exclusive
  28-studio-calendar-day horizon and inclusive configured dates. Deterministic
  UUID Slot identities and stored tuple verification make reruns restartable;
  existing/amended/cancelled dated Slots are never overwritten or recreated.
  The action performs at most 29 dated checks. A placement failure stops the
  current run without rolling back previously committed dates; the Series work
  remains pending and the same Staff action safely resumes missing dates.
- `lib/schedule.ts:prepareSlotPlacement` centralizes existing Class/trainer,
  future-time and trainer-overlap/revision checks for ordinary creation,
  materialization and explicit unbooked dated edits. R-02 receipt behavior and
  original one-off Slot fields/actor/audits are preserved. Existing materialized
  edits/cancellation now point Staff to the reviewed workflow instead of silently
  using the one-off editor.
- `lib/fixed-setup-time.ts` classifies possible wall-time offsets, including
  half-hour DST transitions. Gaps/folds create deduplicated Series/date/revision
  review records, not guessed Slots. Studio time is authoritative for new dated
  conversion; already-materialized instants stay unchanged.
- Explicit date-scoped Studio/Series/trainer exceptions first preview impact and
  bind its fingerprint, scope/date and confirmation to the mutation. Affected
  future unbooked published Slots are cancelled and their queues closed without
  promotion. Booked/elapsed impact is rejected for Slice 5 reconciliation.
  The exception writes a Studio revision: placement's Studio read conflicts with
  exception creation, including initially empty Slot ranges. No automatic makeup
  or substitute session is created.
- Explicit unbooked dated update/cancel validates the original identity,
  fingerprint, authority and confirmation. Booked/elapsed sessions and active
  waitlists on time edits are blocked; capacity/trainer guards remain. Existing
  terminal Booking history is preserved. Booked changes are NOT implemented.

Seven setup kinds are declared in `lib/fixed-setup-schema.ts`. They use the
EXISTING Studio `operationReceipts` namespace, v1 issued/committed states,
server-issued UUIDs, explicit per-kind canonical field tuples, typed conflict/
unverifiable errors and R-02's bounded transaction retry helper. Receipt result,
setup changes and audits commit together. This setup-only adapter adds no wallet,
reservation ledger or second Booking system. The 27 existing operation kinds and
R-02 legacy verification remain unchanged. An absent setup receipt never creates
an unsafe fresh/legacy operation. Actual financial primitives are not invoked.

### Interfaces and queries

New authenticated `/studio/fixed-schedules` and `/customer/fixed-schedule` panels
use Server Actions in `app/fixed-actions.ts`. Schedule/customer entry links keep
existing navigation. Staff can approve patterns/renewal binding, review requests,
revise templates, explicitly materialize sessions and review exceptions/dated
changes. Customers can request/withdraw changes and pause/cancel their own
schedule. Existing booking history is linked, not duplicated. Series selections
can load further pages while preserving selected choices; customer choices,
schedules and request history are paged. Leases are removed from read DTOs.

The dated editor passes only plain display primitives to its Client Component;
Firestore Timestamp objects remain server-side. UI uses the shared theme tokens,
44px controls, pending/error/success states and explicit confirmation. Static
render/route-boundary tests are evidence for these checks, not authenticated
browser acceptance or production readiness.

New data families: Studio-scoped `slotSeries`, `fixedSchedules`,
`scheduleExceptions`, and bounded Series `revisions`/`reviews` plus customer
`revisions`/`requests` children. Existing Slots, audit events, memberships,
waitlists and receipt paths are reused. No occurrence records or Bookings are
created by setup/materialization. Embedded pending work is durable source intent;
automatic dispatch/catch-up is a later slice, not claimed here.

Queries use single-field revision/date ordering and existing scoped equality
patterns. Impact rejects more than 100 dated Slots or cumulative 100 queue entries
before writes; no unbounded cancellation loop. Materialization remains a bounded
manual action with restartable per-date transactions, not a claimed hosting SLA.
R-16 staging index/budget evidence and R-15 execution wiring remain open.

### Verification and correction evidence

The planned combined run executed ONCE with the local Firestore emulator:
**362 passed, 1 failed, 0 skipped; 30 files; exit 1; 394.61 s**.
All 339 preserved/relevant existing regressions passed (R-01–03, Slice 1 and
schedule-action feedback). The only failure was the new setup read model's
`reviews.orderBy("__name__", "desc")`: RPC 9, descending key scan unsupported.
It was corrected to ordering by the stored `localDate` field. No test/assertion
was weakened. Original JSON is retained, not relabeled as a passing combined run:
`C:/Users/Admin/AppData/Local/Temp/codex-fixed-slice2-results.json`, SHA-256
`d6b0b2c9533bbcf7de2ef1fe5efe97a4a61862bd747c0e208fe9fe0f4a93d04c`.

A final boundary review corrected raw Firestore Timestamp props in the dated
editor, and added an actual server-page DTO regression. Accepted non-UUID Series
references were aligned with Slice 1's generic identity contract while dated Slot
IDs remain UUIDs; a compatibility regression was added. An unused import was
removed. These affected-file corrections justify focused verification; the 339
passing existing regressions were not rerun.

Focused correction run: **18 passed, 0 failed, 0 skipped; 2 files; exit 0;
45.82 s**. This includes all 17 current setup emulator cases (the earlier failing
query/privacy case and new non-UUID Series compatibility case included) plus the
new server/client DTO regression. The earlier main failure is now resolved.
The unchanged 339 existing regressions were not rerun. There is no claim of a
second all-green full combined run: original failure evidence remains intact.

Its first startup attempt ran NO tests because Firebase CLI tried to remove an
in-use global emulator JAR (EPERM). The successful retry used supported
`FIREBASE_EMULATORS_PATH` in a temporary cache with the downloaded v1.21.0 JAR,
leaving global processes and repository configuration untouched. The local demo
emulator shut down normally after the passing focused run.
Correction JSON: `C:/Users/Admin/AppData/Local/Temp/codex-fixed-slice2-correction-results.json`;
SHA-256 `e3c6210819912c7caa84ac51e308c0a92452f7ff4744e92ceb412241a1d41ccd`.

Slice 2 is COMPLETE LOCALLY within the stated boundaries. Parent findings stay
OPEN; authenticated browser acceptance, production index/query budgets and
unattended execution have not been verified.

Build: `npm run build` passed initially and again after the source corrections.
Typecheck: `npm run typecheck` ran once on final source and passed (exit 0).
Targeted lint passed initially with one unused-import warning; after correction,
only changed files/new DTO test were linted again, exit 0 with no warnings.
No deployment, Firebase configuration/rules/index changes or production writes.

### Changed files and remaining gates

- Services: `lib/fixed-setup.ts`, `lib/fixed-setup-schema.ts`,
  `lib/fixed-setup-time.ts`, `lib/schedule.ts`.
- UI/actions: `app/fixed-actions.ts`, `app/components/fixed-setup-panel.tsx`,
  `app/components/fixed-setup.module.css`, `app/components/schedule-manager.tsx`,
  `app/studio/fixed-schedules/page.tsx`, `app/customer/fixed-schedule/page.tsx`,
  `app/studio/schedule/page.tsx`, `app/studio/schedule-actions.ts`, `app/customer/page.tsx`.
- Tests: `tests/fixed-setup-time.test.ts`, `tests/fixed-setup.emulator.test.ts`,
  `tests/fixed-setup-ui.test.tsx`, `tests/fixed-setup-route.test.tsx`.
- Documentation: this audit and `docs/IMPLEMENTATION_PLAN.md`.

R-04/05/08/16/18/19/20/21 have Slice 2 progress, not parent closure. Slice 3 must
resolve effective versions per candidate/date and honor root lifecycle/activation
bounds before accounting; do not use a cached root's old binding/pattern. It must
add actual occurrence/source/overlap/queue integration and eligibility/expiry
reconciliation. Slice 4 must integrate offer closure/relevant dependencies into
these lifecycle writers. Slice 5 supplies booked changes, closure and required
notifications; Slice 6 supplies invocation/index/operational release evidence.
No new booking engine, external queue or infrastructure was introduced.
STOP after Slice 2; Slice 3 is NOT started or authorized.


### Executed commands — Slice 2

Main combined run (362/1/0, exit 1):

```powershell
firebase emulators:exec --only firestore --project demo-studioflow "npm test -- --exclude '.vercel/**' --maxWorkers=1 tests/fixed-setup-time.test.ts tests/fixed-setup.emulator.test.ts tests/fixed-setup-ui.test.tsx tests/fixed-schedule-contracts.test.ts tests/fixed-foundation.emulator.test.ts tests/reservation-accounting.emulator.test.ts tests/operation-retry.test.ts tests/operation-intent-closure.emulator.test.ts tests/operation-intent.emulator.test.ts tests/operation-concurrency.emulator.test.ts tests/operation-intent.test.ts tests/subscription-renewal.emulator.test.ts tests/reservation-collision.emulator.test.ts tests/firestore-emulator.test.ts tests/booking-membership-regressions.emulator.test.ts tests/attendance-roster.emulator.test.ts tests/waitlist-recovery.emulator.test.ts tests/waitlist-views.emulator.test.ts tests/schedule-overlap.emulator.test.ts tests/booking.test.ts tests/attendance.test.ts tests/entitlements.test.ts tests/subscription-lifecycle.test.ts tests/waitlist.test.ts tests/access.test.ts tests/auth-server.test.ts tests/team.test.ts tests/schedule.test.ts tests/schedule-actions.test.ts tests/waitlist-recovery-routes.test.ts --reporter=default --reporter=json --outputFile=C:/Users/Admin/AppData/Local/Temp/codex-fixed-slice2-results.json"
```

Focused correction after source fixes (18/0/0, exit 0). The first invocation of
the same Firebase command failed during startup before tests; these cache setup
lines were added for the successful retry:

```powershell
$env:FIREBASE_EMULATORS_PATH = Join-Path $env:TEMP 'codex-fixed-slice2-emulator-cache'
New-Item -ItemType Directory -Path $env:FIREBASE_EMULATORS_PATH -Force | Out-Null
Copy-Item -LiteralPath 'C:\Users\Admin\.cache\firebase\emulators\cloud-firestore-emulator-v1.21.0.jar' -Destination (Join-Path $env:FIREBASE_EMULATORS_PATH 'cloud-firestore-emulator-v1.21.0.jar')
firebase emulators:exec --only firestore --project demo-studioflow "npm test -- --exclude '.vercel/**' --maxWorkers=1 tests/fixed-setup.emulator.test.ts tests/fixed-setup-route.test.tsx --reporter=default --reporter=json --outputFile=C:/Users/Admin/AppData/Local/Temp/codex-fixed-slice2-correction-results.json"
```

One final explicit `npm run typecheck` passed. `npm run build` passed before and
after source corrections (build rerun was required by changed source, not repeated
unchanged checks). Initial targeted lint command, exit 0 with one warning:

```powershell
npm run lint -- lib/fixed-setup.ts lib/fixed-setup-time.ts lib/fixed-setup-schema.ts lib/schedule.ts app/fixed-actions.ts app/components/fixed-setup-panel.tsx app/components/schedule-manager.tsx app/studio/fixed-schedules/page.tsx app/customer/fixed-schedule/page.tsx app/studio/schedule/page.tsx app/studio/schedule-actions.ts app/customer/page.tsx tests/fixed-setup.emulator.test.ts tests/fixed-setup-time.test.ts tests/fixed-setup-ui.test.tsx
```

After removing the unused import and correcting the boundary/query, only these
changed files/new regression were linted, exit 0, zero warnings:

```powershell
npm run lint -- lib/fixed-setup.ts app/studio/fixed-schedules/page.tsx tests/fixed-setup-route.test.tsx
```

## 7l. Authorized Slice 3 — automatic ordinary Bookings, 2026-11-25

Scope: Slice 3 only, preserving R-01/R-02/R-03, Slices 1–2 and D-FWS-01–22.
Earlier slice stop statements above are historical. No business decision changed.

### Implemented source boundaries

- `lib/fixed-allocation.ts`: `processFixedCustomer` and `processFixedAllocations`
  are trusted internal functions, with exact secret authentication and a default-off
  active-Studio gate. Customer/tenant identity derives from the persisted owner
  path; account preflight uses Firebase Auth, then each financial transaction reads
  current Studio/member, effective approved pattern/binding, Slot and lease.
  No fabricated customer Principal or bypass of ordinary financial validation.
- `claim`/`readLease`/`settle`: owner-embedded allocation state, token/generation,
  two-minute lease, reclaim after interruption, owned settlement and durable next
  due time. Completed active work is due again in 15 minutes; failed work backs off.
  Default-off/account-unavailable work is deferred, not destructively discarded.
- `plan` enumerates the complete bounded 14-calendar-day candidate set and sorts
  by actual start, Series ID, occurrence ID before spending. Date-effective versions,
  activation floor, inclusive end dates and approved funding apply. `allocate`
  rechecks eligibility and `>=24 elapsed hours` on every financial attempt. Sessions
  after expiry may be reserved while currently eligible; no expiry/attendance policy
  was tightened. Missing/ineligible/insufficient/overlapping outcomes spend nothing;
  unresolved eligible work is reconsidered without displacing confirmed Bookings.
- `allocate` invokes existing waitlist recovery first, then transactionally checks
  the active queue AND pending/processing recovery before non-full allocation.
  Queue writers touch their Slot and persist a relevant Studio wake. Incomplete or
  failed recovery defers allocation. Ordinary flexible creation/promotion receives
  no new queue priority or overlap eligibility rule.
- Actual reservation uses `prepareNewReservation`, the existing create-only ledger
  and a deterministic `fixed.reserve` committed v1 receipt in the existing Studio
  receipt namespace. Explicit ordered intent binds tenant/customer/subscription/
  Slot/occurrence/Booking. Domain, receipt, occurrence, history and audits commit
  together. Occupied mismatching or unattributed receipt state fails for review;
  historical ledgers are never overwritten or migrated.
- `lib/fixed-booking-links.ts`: all linkage reads precede source writes. Original
  manual Booking/promotion can fulfill an unresolved occurrence and close its offer
  atomically. Adoption validates original funding/MOVE lineage through R-03 and
  does not transfer funds, add a reservation or relabel manual/waitlist provenance.
  One Booking cannot be attributed to two occurrences; a fulfilled occurrence is
  never overwritten by a later independent Booking.
- `lib/reservation-accounting.ts`, `lib/bookings.ts`, `lib/attendance.ts` and
  `lib/entitlements.ts`: shared NEW/MOVE/terminal writers stage linkage, permanent
  cancellation/reschedule-away/void suppression and append-only history. Funding
  and reservation math remain centralized. Occurrence fulfillment is traceability;
  actual attendance/cancellation outcome remains on the ordinary Booking.
- All placement-affecting accounting writers touch the existing member's
  `bookingPlacementRevision`. Automatic allocation alone checks strict interval
  overlap; adjacency is allowed. Flexible Booking and ordinary promotion preserve
  their existing eligibility, even if a flexible request wins after fixed booking.
- `lib/entitlements.ts:reconcileOwnedSubscription` verifies ownership before reusing
  the unchanged R-01 lifecycle transition. Balance changes, subscription lifecycle,
  setup, queue and source Booking effects atomically dirty relevant owner work or
  a bounded Studio fan-out. Pause end is reconciled without resuming a paused fixed
  schedule. Renewal never silently changes an approved binding.
- Full original Slots persist permanent original suppression plus immutable offer
  time/deadline and a relevant-only configuration fingerprint; no alternative is
  discovered, held, charged, booked or waitlisted here. `reconcileOffers` closes/
  expires existing offers without reopening them. Unrelated revision changes alone
  do not invalidate them. Alternative discovery/acceptance/withdrawal consent is
  explicitly Slice 4, not implemented here.
- `lib/fixed-setup.ts:skipFixedOccurrence` adds an owned, receipted unbooked skip;
  a fulfilled/confirmed Booking requires normal cancellation. No new skip UI was
  added. `lib/fixed-versions.ts` extracts the existing version lookup unchanged to
  avoid a source-service import cycle. `lib/schedule.ts` preserves the closure guard.

### Files changed in this slice

New: `lib/fixed-allocation.ts`, `lib/fixed-booking-links.ts`,
`lib/fixed-versions.ts`, `tests/fixed-allocation.emulator.test.ts`.

Modified: `lib/reservation-accounting.ts`, `lib/bookings.ts`, `lib/attendance.ts`,
`lib/entitlements.ts`, `lib/waitlist.ts`, `lib/schedule.ts`, `lib/fixed-setup.ts`,
`lib/fixed-setup-schema.ts`, `lib/fixed-schedule-contracts.ts`,
`lib/fixed-schedule-guards.ts`, this audit and `docs/IMPLEMENTATION_PLAN.md`.

### Verification and evidence limits

The single planned combined run passed **390/390, 0 failed, 0 skipped; 30 files;
exit 0**. Of these, 29 are new allocation cases and 361 are selected regressions.
It used the local Firestore emulator and real SDK transactions. Only the external
Auth lookup was stubbed in allocation fixtures; fault injection tested actual
transaction rollback/retry. Generated `.vercel` tests were excluded.

Final review after the new cases had passed found that adoption could label an
existing Booking as automatic. The final source preserves its original source and
records `fixed.adopted` history. The reservation audit amount was also aligned with
the existing `-1` convention. A missing original-promotion/source regression was
added. This source change requires the affected allocation/accounting correction
run and final typecheck recorded below; unchanged suites are not repeated.

New tests cover receipt/domain/ledger consistency, identical claims, two-customer
capacity contention, balance wakeups/earliest dates, full suppression, manual
fulfillment, historical funding/adoption, session-after-expiry, expiry/renewal and
independent pause behavior, cancellation/MOVE/skip/attendance, queue-first and
incomplete recovery, overlap/adjacency/flexible races, current gate/member/account,
missing/cancelled/holiday/trainer outcomes, post-commit closed-response recovery,
stale generation after ABORTED, abandoned lease, relevant-only offer invalidation,
Studio fan-out, horizon and inclusive notice boundary. The new promotion case
checks ordinary original-Slot fulfillment without relabeling it automatic.
These are scenario-specific local proofs, not exhaustive concurrency guarantees.

### Remaining dependencies and operational boundaries

- No new route, scheduled trigger, feature flag setter, index, rule, Firebase
  configuration, deployment or production data change. Existing explicit Staff
  28-day materialization remains; unattended materialization dispatch and real
  15-minute/immediate invocation remain release work in Slice 6/R-08/14/15.
- Source-atomic wakes exist for the listed financial/setup/queue writers; membership,
  Studio/account and other external configuration changes need remaining event
  coverage/activation verification. Financial effects already recheck current
  Firestore membership/Studio and account preflight; periodic due work repairs
  eligibility changes. Do not claim every external change executes immediately.
- Auth and Firestore are separate systems. Preflight is repeated before each
  effect; exact Auth-revocation-at-physical-commit enforcement is not claimed.
- Technical bounds: 64 selections/128 planned candidates, 100 effective-version
  search rows, 100 exception/offer review records per pass, 20-customer fan-out/
  discovery pages and bounded execution time. Exceeding planning/review budgets
  stops financial work for review; it does not spend a truncated candidate order.
  Production cost, transaction budgets, indexes, volume/fairness and realistic
  timeout evidence remain R-16/Slice 6. No live indexes were inspected or changed.
- Alternative acceptance/consent/exclusions (Slice 4), booked closure/notices/
  materialized changes (Slice 5), operator visibility and production execution/
  rollback/activation (Slice 6) remain mandatory. Parent R-04–21 findings are not
  blanket-closed. Production automatic booking remains disabled.

### Executed commands — Slice 3

The existing temporary emulator cache avoids the unrelated locked global JAR;
this is a CLI environment override, not a Firebase configuration change:

```powershell
$env:FIREBASE_EMULATORS_PATH = Join-Path $env:TEMP 'codex-fixed-slice2-emulator-cache'
firebase emulators:exec --only firestore --project demo-studioflow "npm test -- --exclude '.vercel/**' --maxWorkers=1 tests/fixed-allocation.emulator.test.ts tests/fixed-setup-time.test.ts tests/fixed-setup.emulator.test.ts tests/fixed-schedule-contracts.test.ts tests/fixed-foundation.emulator.test.ts tests/reservation-accounting.emulator.test.ts tests/operation-retry.test.ts tests/operation-intent-closure.emulator.test.ts tests/operation-intent.emulator.test.ts tests/operation-concurrency.emulator.test.ts tests/operation-intent.test.ts tests/subscription-renewal.emulator.test.ts tests/reservation-collision.emulator.test.ts tests/firestore-emulator.test.ts tests/booking-membership-regressions.emulator.test.ts tests/attendance-roster.emulator.test.ts tests/waitlist-recovery.emulator.test.ts tests/waitlist-views.emulator.test.ts tests/schedule-overlap.emulator.test.ts tests/booking.test.ts tests/attendance.test.ts tests/entitlements.test.ts tests/subscription-lifecycle.test.ts tests/waitlist.test.ts tests/access.test.ts tests/auth-server.test.ts tests/team.test.ts tests/schedule.test.ts tests/schedule-actions.test.ts tests/waitlist-recovery-routes.test.ts --reporter=default --reporter=json --outputFile=C:/Users/Admin/AppData/Local/Temp/codex-fixed-slice3-results.json"
```

Affected-source correction, after the provenance/source-test change:

```powershell
firebase emulators:exec --only firestore --project demo-studioflow "npm test -- --exclude '.vercel/**' --maxWorkers=1 tests/fixed-allocation.emulator.test.ts tests/reservation-accounting.emulator.test.ts --reporter=default --reporter=json --outputFile=C:/Users/Admin/AppData/Local/Temp/codex-fixed-slice3-correction-results.json"
npm run typecheck
```

Typecheck had also passed before that final source correction. No lint or build
was run: this slice changes backend services and tests, not UI/Next routes.
Final affected-source correction: **55/55 passed, 0 failed, 0 skipped; 2 files;
exit 0** (30 allocation cases, 25 R-03 accounting cases). Final
`npm run typecheck`: **exit 0**. The previous typecheck was repeated only because
the source changed afterward. No further code changed after final verification.

Machine-readable reports, independently read back after execution (`success=true`):

- `C:\Users\Admin\AppData\Local\Temp\codex-fixed-slice3-results.json`,
  SHA-256 `F466F590C230319584B6F2CC634E3DC29352683F2294C88BCE39B08BFD6A20C4`.
- `C:\Users\Admin\AppData\Local\Temp\codex-fixed-slice3-correction-results.json`,
  SHA-256 `270CE84CC4324343FF6D5AB60373DB0DBFBDAC45A15F164F40EC28A40A8EA552`.

**Slice 3 COMPLETE LOCALLY** within its disabled construction scope. The correction
run overlaps the main run; these are not 445 distinct cases. R-01/R-02/R-03 and
Slices 1–2 remain preserved by the selected regressions. Release dependencies
listed above remain open, not new business questions or approvals.
STOP after Slice 3. Slice 4 has not been started. No deployment or production
generation enablement occurred.

## 7m. Authorized Slice 4 — customer-confirmed alternatives, 2026-11-26

Only Slice 4 is authorized. Earlier slice stop statements are historical;
this authorization does not permit Slice 5, deployment or production generation.
D-FWS-01–22 and R-01/R-02/R-03/Slices 1–3 remain preserved.

### Implementation and transaction boundaries

- `lib/fixed-alternatives.ts:discoverAlternatives` reuses published ordinary Slots
  within the 14-calendar-day rolling horizon. Two ordered query phases prioritize
  the same Studio date and Class at a different time, then other eligible sessions.
  Each page returns up to 12 choices, scanning at most 80 rows with a scoped cursor;
  an empty partial page retains its continuation instead of claiming no results.
  The old 60-Slot/50-Booking UI lists are not reused as complete search results.
  Display/selection/refresh have no receipt, Booking, capacity, balance or ledger
  writes. Availability remains advisory; no holds or waitlist enrollment.
- `plannedElsewhere` resolves date-effective approved patterns and weekly Series,
  activation/end dates and deterministic planned Slot identities without requiring
  another occurrence/Booking to exist. Materialized identity remains relevant after
  an explicit dated edit. Exclusion is rechecked at confirmation; changing another
  weekly line can invalidate a suggestion without globally closing the original
  offer. The original Slot is never offered as its own alternative.
- `readOffer` verifies current customer/Studio authority, owned occurrence identity,
  independent fulfillment, fixed status and the existing relevant-only dependency
  fingerprint. Deadline is immutable. Each acceptance attempt checks strict trusted
  server time before it, including immediately before staging writes. Actual commit
  timestamps remain server timestamps; exact physical-commit-time enforcement is
  not claimed. Closed/expired/fulfilled offers cannot produce a new confirmation.
- `issueAlternativeConfirmation` persists only an issued v1 receipt in the EXISTING
  Studio receipt namespace. Canonical intent explicitly binds occurrence, selected
  target, final confirmation, withdrawal consent and waitlist cycle. A strictly
  validated context binds Studio/customer/occurrence/target/funding subscription/
  existing Booking. Comparisons use named fields/ordered tuples, not property order.
  No financial operation occurs during issuance or selection.
- `confirmAlternative` reads current authority and receipt before any domain effect.
  A committed receipt replays the recorded target/funding/choice with the ordinary
  Booking's current status, including after cancellation/MOVE; it never resurrects
  or re-executes the reservation. A changed intent/context receives the existing
  typed operation conflict. Missing receipt is unverifiable; malformed/missing
  context or unsupported processing state fails closed. This prospective kind has
  no historical alternative receipts to migrate; other R-02 kinds/IDs/legacy proof
  exceptions remain unchanged.
- NEW reservations call `prepareNewReservation` inside the SAME transaction as
  receipt completion, occurrence acceptance, reverse attribution, append-only
  acceptance history and audits. An owned confirmed, unassigned existing target
  uses `readHeldReservation` and linkage only: original funding/provenance/capacity/
  ledger remain unchanged, including valid reservations whose funding expired.
  New reservations require currently eligible approved funding; no silent renewal
  rebind. Ordinary start/capacity/accounting apply, with no unattended 24-hour
  notice or new manual-overlap/queue eligibility restriction.
- `lib/fixed-booking-links.ts` and `lib/reservation-accounting.ts` gain an OPTIONAL
  trusted alternative-occurrence context. Existing callers retain their behavior.
  New alternatives record `fixed-alternative` origin; existing manual/promoted
  Bookings retain theirs. Cancellation/MOVE/attendance reuse Slice 3 source hooks
  and R-03 accounting; current fulfillment/history remain distinct from permanent
  original-generation suppression. No duplicate wallet, Booking lifecycle or queue.
- With unchecked consent, the original waitlist entry is untouched; later normal
  promotion may create an independent Booking and reserve another session without
  replacing accepted fulfillment. Checked consent binds the exact stored entry
  cycle (`operationId`/creation evidence); rejoined/changed/unverifiable entries
  are never blindly withdrawn. Withdrawal, target reservation/adoption, occurrence,
  receipt, history and withdrawal audit commit atomically. Original manual booking
  or promotion wins through the same occurrence/Booking conflict guards. No
  external calls or post-commit compensating financial operations occur here.

### Customer and Staff surfaces

`app/components/fixed-alternatives-panel.tsx` supplies in-app offers, session details,
advisory availability, review before final confirmation, an unchecked optional
original-waitlist withdrawal, promotion warning, pending/error/no-results/expired/
closed/fulfilled states, non-reserving refresh/pagination and ordinary booking
management. Selection alone does not issue or submit an operation. Transport retry
retains its same intent operation; definitive rejection requires a fresh explicit
review. No alternative is selected automatically.

`app/customer/fixed-schedule/page.tsx` renders owned reservations/offers alongside
existing setup. The existing Staff page has paginated read-only customer occurrence
visibility; Staff cannot invoke the customer confirmation actions. New server actions
authenticate each invocation and return plain display DTOs, never Firestore
Snapshots/Timestamps, receipt internals, account credentials or tenant authority.
Routine/no-results feedback remains in-app; no outbound notice or Slice 5 delivery
implementation was added.

### Files changed

New: `lib/fixed-alternatives.ts`, `lib/fixed-alternative-contracts.ts`,
`app/fixed-alternative-actions.ts`, `app/components/fixed-alternatives-panel.tsx`,
`tests/fixed-alternatives.emulator.test.ts`, `tests/fixed-alternatives-ui.test.tsx`,
`tests/fixed-alternative-actions.test.ts`.

Modified: `lib/fixed-booking-links.ts`, `lib/reservation-accounting.ts`,
`app/customer/fixed-schedule/page.tsx`, `app/studio/fixed-schedules/page.tsx`,
this audit and `docs/IMPLEMENTATION_PLAN.md`. No approved decision/rule document,
Firebase rule/index/configuration, worker route or production data was changed.

### Verification scope and remaining release gates

The planned combined run includes the new 32 emulator, 4 UI and 4 action cases
with the relevant R-01/R-02/R-03/Slice 1–3 regressions. New emulator cases use real
SDK transactions; failures/retries are injected at real callback/response boundaries.
Coverage includes listing without effects, preferred ranking, 85 preceding full
Slots with continuation, planned-pattern exclusion/recheck, no-results versus lookup
error, strict deadline equality/expiry on retry, consent/rejoin, retained-entry
promotion, original manual/promotion wins, simultaneous promotion/confirmation,
two targets/one occurrence, two occurrences/one existing Booking, identical retries,
final-seat contention, ownership/tenant/revocation, renewal/paused funding, adoption
after expiry, source provenance, closed-response recovery, cancellation replay,
MOVE and attendance. These are scenario-specific local proofs, not an exhaustive
concurrency or production index/load guarantee.

Production remains disabled. Query/index/cost/large-pattern budgets, real worker
invocation, missed-event coverage and authenticated browser/staging acceptance
remain Slice 6/R-15/16/19/21 release evidence. This bounded discovery intentionally
returns a continuation or explicit lookup/review error rather than claiming a
truncated search is exhaustive. New consent needs verifiable entry-cycle evidence;
corrupt records are not repaired or guessed. Booked studio closure, its reconciliation
and required email/in-app delivery remain Slice 5. No business approval is reopened.

### Executed commands — Slice 4

```powershell
$env:FIREBASE_EMULATORS_PATH = Join-Path $env:TEMP 'codex-fixed-slice2-emulator-cache'
firebase emulators:exec --only firestore --project demo-studioflow "npm test -- --exclude '.vercel/**' --maxWorkers=1 tests/fixed-alternatives.emulator.test.ts tests/fixed-alternatives-ui.test.tsx tests/fixed-alternative-actions.test.ts tests/fixed-allocation.emulator.test.ts tests/fixed-setup-time.test.ts tests/fixed-setup.emulator.test.ts tests/fixed-setup-ui.test.tsx tests/fixed-setup-route.test.tsx tests/fixed-schedule-contracts.test.ts tests/fixed-foundation.emulator.test.ts tests/reservation-accounting.emulator.test.ts tests/operation-retry.test.ts tests/operation-intent-closure.emulator.test.ts tests/operation-intent.emulator.test.ts tests/operation-concurrency.emulator.test.ts tests/operation-intent.test.ts tests/subscription-renewal.emulator.test.ts tests/reservation-collision.emulator.test.ts tests/firestore-emulator.test.ts tests/booking-membership-regressions.emulator.test.ts tests/attendance-roster.emulator.test.ts tests/waitlist-recovery.emulator.test.ts tests/waitlist-views.emulator.test.ts tests/schedule-overlap.emulator.test.ts tests/booking.test.ts tests/attendance.test.ts tests/entitlements.test.ts tests/subscription-lifecycle.test.ts tests/waitlist.test.ts tests/access.test.ts tests/auth-server.test.ts tests/team.test.ts tests/schedule.test.ts tests/schedule-actions.test.ts tests/waitlist-recovery-routes.test.ts --reporter=default --reporter=json --outputFile=C:/Users/Admin/AppData/Local/Temp/codex-fixed-slice4-results.json"
npm run lint -- lib/fixed-alternatives.ts lib/fixed-alternative-contracts.ts lib/fixed-booking-links.ts lib/reservation-accounting.ts app/fixed-alternative-actions.ts app/components/fixed-alternatives-panel.tsx app/customer/fixed-schedule/page.tsx app/studio/fixed-schedules/page.tsx tests/fixed-alternatives.emulator.test.ts tests/fixed-alternatives-ui.test.tsx tests/fixed-alternative-actions.test.ts
```

Targeted lint initially exited 1 for one test-only `prefer-const` error. The array
binding was changed to `const` before the new emulator file ran; no application
behavior changed. Only that affected file was linted again, exit 0, zero warnings:

```powershell
npm run lint -- tests/fixed-alternatives.emulator.test.ts
```

Final route review made customer/Staff panels refresh from changed authoritative
offer/fulfillment state, so a completed confirmation cannot leave an old open card.
Those two changed pages alone were relinted, exit 0, zero warnings:

```powershell
npm run lint -- app/customer/fixed-schedule/page.tsx app/studio/fixed-schedules/page.tsx
```

**Single combined emulator/regression run: 435/435 passed, 0 failed, 0 skipped;
35 canonical files; exit 0.** This is 40 new cases plus 395 selected regressions.
No test was rerun and no passing assertion or timeout was weakened. `.vercel/**`
copies were explicitly excluded. The JSON report was read back with
`success=true`, 435 passed and 35 file results:

- `C:\Users\Admin\AppData\Local\Temp\codex-fixed-slice4-results.json`
- SHA-256 `6A03032E5B0DB3C95C5A55A0659190D19B9C6FE95D024014747A42D36DE6F439`

UI/route changes require local lint/build under AGENTS.md. `npm run build` first
compiled successfully but exited 1 when the Windows sandbox blocked its TypeScript
child process (`spawn EPERM`). The same command, with process permission and no
source/configuration change, then **passed, exit 0**, including TypeScript, page
generation and both dynamic fixed-schedule routes. This was an environment retry,
not a repeated passing build or deployment. The standalone typecheck command ran
once after the successful build:

```powershell
npm run build
npm run typecheck
```

Final standalone `npm run typecheck`: **exit 0**. No application source changed
after the final checks. No live Firebase, production index, SMTP/provider or
authenticated browser evidence is claimed from these local checks.

**Slice 4 COMPLETE LOCALLY** within its authorized construction scope. R-01,
R-02, R-03 and Slices 1–3 are preserved by the selected regression evidence.
Parent readiness findings remain open for their remaining release dependencies;
all 22 approved business decisions remain unchanged.
STOP after Slice 4. Slice 5 has not been started. No deployment or production
generation enablement occurred.

## 7n. Authorized Slice 5 — studio closure, replacement and notices, 2026-11-26

Only Slice 5 is authorized. Earlier slice stops are historical. Preserve R-01/02/03,
Slices 1–4 and D-FWS-01–22. No rule/decision document or business approval changed.

### Closure and accounting boundaries

- `lib/studio-closures.ts:previewStudioClosure/beginStudioClosure` resolve the
  verified Staff/Owner's tenant, current Slot, confirmed Bookings and active queue.
  A bounded impact fingerprint binds actual Booking/funding identities, dated
  details/counts and queue changes; stale impact requires another explicit review.
  Only future published/draft Slots enter this workflow. Existing terminal history
  is not reversed. Native and materialized Slots use the same operational service.
- Initiation commits a v1 operation receipt, audit and Slot `fixedClosure` owner
  atomically. The Slot becomes cancelled immediately; existing placement, promotion,
  normal settlement and edit guards block competing effects. Waitlist recovery is
  fenced/completed without promotion. A committed initiation receipt means a durable
  cancellation request, not a claim that every refund/email already completed.
- The bounded closure runner claims a token/generation/two-minute lease. Every
  effect transaction rechecks persisted owner/path/state/expiry. One confirmed
  Booking is resolved per transaction; at most 30 steps per pass, with due work
  persisted between passes. Abandoned claims are reclaimable; stale owners cannot
  settle or spend after replacement review changes their generation.
- The worker reads original subscription/reservation and validates R-03 reciprocal
  MOVE lineage and single live fulfillment. `readHeldReservation` has an optional
  trusted closure lease, checked inside the transaction; all ordinary callers keep
  the original closed-Slot rejection. There is no browser bypass boolean.
- `stageReservationResolution` remains the only release/expiry math. Still-valid
  active/paused original funding is restored; paused balance stays paused. Expired/
  inactive original funding uses the existing reserved-expiry treatment, with no
  usable restoration, transfer to renewal, compensation or reactivation. Unused
  subscription-wide expiry behavior remains R-01, not a new closure policy.
- Each resolution atomically writes a create-only deterministic ledger entry,
  voids the still-confirmed Booking with `studio_cancelled` reason, decrements
  capacity, maintains occurrence suppression/history and audits, records one
  consolidated notification and advances progress. No customer late/no-show
  Incident is created. Occupied/inconsistent effects fail for support review;
  counters/ledger ownership are never guessed or destructively repaired.
- Subsequent bounded phases close active queue entries without promotion, reconcile
  unresolved original occurrences/offers and verify no confirmed Booking/active
  entry/count remains. Earlier terminal Bookings and accepted alternatives on other
  Slots remain historical facts. An already-approved closure continues recovering
  when NEW generation is disabled or the Studio becomes inactive; inactive Studios
  cannot initiate a new closure or publish its proposed replacement.

### Explicit materialized replacement

Staff can confirm a separate replacement proposal with dated time/trainer/capacity,
or cancel without one. Old Slots/Booking snapshots are never silently patched or
moved. After cancellation reconciliation, shared `prepareSlotPlacement` rechecks
current future time, class/trainer and overlap before creating one deterministic
ordinary replacement Slot. Original materialized identity remains cancelled and
cannot be regenerated. `replacesSlotId`, closure identity and optional
`fixedSeriesOrigin` preserve lineage. Slice 4 suitability recognizes that origin so
another weekly occurrence cannot consume its replacement as an alternative.

A conflict/elapsed proposal leaves completed refunds/notices committed and the
finish phase recoverable with a visible error. A new explicitly receipted Staff
review may revise/remove an uncreated proposal; generation fencing invalidates an
old worker. A materialized replacement cannot be silently revised through that
proposal action. Replacement creation never books/moves customers or grants makeup
sessions. Existing unbooked dated/exception workflows remain; booked exceptions
link Staff to per-Slot cancellation review before recording the exception.

### Notices, SMTP and recovery

- `studios/{studioId}/bookingNotices/{deterministicEventId}` is ONE consolidated
  notification family, with in-app intent and email work per affected cancellation
  Booking/customer/event. It is created in the financial transaction. There is no
  second accounting system, external queue or outbound call inside that transaction.
- `lib/booking-notices.ts` processes pending email with leased per-attempt state.
  Prepared dispatch is durably marked before SMTP. A provable pre-dispatch crash
  reclaims that attempt; interrupted sending becomes uncertain and is NOT blindly
  resent. Completion checks token/generation/attempt/deadline. SMTP processing
  cannot reverse cancellation, repeat refunds or create another Booking.
- Known failure uses one initial attempt plus at most three retries, with increasing
  minimum delays of 60 seconds, 5 minutes and 30 minutes. Four attempts is a hard
  maximum, including Staff-triggered processing. Delay values are engineering
  settings, not a new SLA or business decision. Exhaustion remains visible.
- Uncertain acceptance requires explicit, receipted Staff provider-evidence review.
  Non-acceptance review also requires verifying no old sender remains in flight;
  only a verified failure may requeue within the remaining budget. Verified
  submission records that result without another send. Review never touches money.
  No exactly-once SMTP/inbox guarantee is claimed; the local transactional fence
  cannot revoke a request that has already crossed the external SMTP boundary.
- `lib/booking-notice-email.ts` reuses the existing SMTP environment settings,
  validates recipient/configuration, escapes content, disables file/URL access and
  uses stable message identity. Recipient comes from the owned member/verified
  Auth UID fallback, never a browser address or CONTACT_TO_EMAIL. Explicit SMTP
  rejection is distinguished from unknown network acceptance; raw provider details
  and secrets are not returned/stored as operational errors. Invitation email and
  Owner-only provisioning behavior are unchanged.
- Staff sees attention/failure/uncertainty and bounded cancellation progress in
  `/studio/closures`; a specific Slot remains inspectable beyond the recent list.
  Customer-owned notices are visible on Bookings and `/customer/notices` with
  pagination. Email failure never hides the in-app cancellation. Routine/alternative
  notices remain in-app only; no new outbound Staff channel or routine email.

### Scope and changed files

New services: `lib/studio-closure-contracts.ts`, `lib/studio-closure-operations.ts`,
`lib/studio-closure-guards.ts`, `lib/studio-closures.ts`,
`lib/booking-notice-email.ts`, `lib/booking-notices.ts`.

Modified hooks: `lib/reservation-accounting.ts`, `lib/fixed-booking-links.ts`,
`lib/fixed-schedule-contracts.ts`, `lib/fixed-alternatives.ts`, `lib/fixed-setup.ts`.

New UI: `app/studio/closures/actions.ts`, `app/studio/closures/page.tsx`,
`app/customer/notices/page.tsx`, `app/components/studio-closure-panel.tsx`.
Modified entry points: `app/customer/bookings/page.tsx`,
`app/components/fixed-setup-panel.tsx`, `app/components/schedule-manager.tsx`,
`app/studio/schedule/page.tsx`, `app/fixed-actions.ts`.

New tests: `tests/studio-closures.emulator.test.ts`,
`tests/booking-notice-email.test.ts`, `tests/studio-closure-ui.test.tsx`,
`tests/studio-closure-actions.test.ts`. Documentation: this audit and the checklist
in `docs/IMPLEMENTATION_PLAN.md`. R-13's immediate-subscription bulk rewrite is not
implemented. No Firebase rule/index/configuration, cron, deployment or production
data changed. No Slice 6 route/orchestrator/activation was started.

### Verification and remaining release evidence

The planned single combined emulator run includes 32 new real-transaction cases,
4 SMTP boundary, 4 UI and 4 action cases with relevant existing regressions. SMTP
and required Auth lookups are mocked; no real customer/provider message was sent.
The cases cover barrier-before-effect, original valid/paused/expired/inactive funds,
fresh expiry, native/fixed/MOVE history, stale impact/authority, concurrent approval/
processors, 65 queued entries, 31 reservations across bounded passes, stale/reclaimed
leases, closed commit responses, terminal/late history, replacement creation/
conflict/revision/removal/planned exclusion, notification atomicity/tenant DTOs,
concurrent delivery, retry ceiling/delays, interrupted prepared/sending states,
stale delivery completion, uncertain evidence review and generation-off recovery.
These are scenario-specific local proofs, not exhaustive load/concurrency evidence.

Release still requires Slice 6's actual scheduled/immediate host invocation,
missed-event coverage, production query/index/budget/load validation, authenticated
browser/staging acceptance, SMTP runtime/provider evidence and activation/rollback.
The internal secret-authenticated functions and Staff recovery actions exist, but
no recurring/closure/delivery scheduler was configured or enabled here. Exact
provider uncertainty cannot be eliminated by Firestore alone; visibility and
evidence-based reconciliation are intentional, not a delivery guarantee. Approved
policies remain settled. Parent findings retain their remaining release gates.

### Executed commands — Slice 5

```powershell
$env:FIREBASE_EMULATORS_PATH = Join-Path $env:TEMP 'codex-fixed-slice2-emulator-cache'
firebase emulators:exec --only firestore --project demo-studioflow "npm test -- --exclude '.vercel/**' --maxWorkers=1 tests/studio-closures.emulator.test.ts tests/booking-notice-email.test.ts tests/studio-closure-ui.test.tsx tests/studio-closure-actions.test.ts tests/fixed-alternatives.emulator.test.ts tests/fixed-alternatives-ui.test.tsx tests/fixed-alternative-actions.test.ts tests/fixed-allocation.emulator.test.ts tests/fixed-setup-time.test.ts tests/fixed-setup.emulator.test.ts tests/fixed-setup-ui.test.tsx tests/fixed-setup-route.test.tsx tests/fixed-schedule-contracts.test.ts tests/fixed-foundation.emulator.test.ts tests/reservation-accounting.emulator.test.ts tests/operation-retry.test.ts tests/operation-intent-closure.emulator.test.ts tests/operation-intent.emulator.test.ts tests/operation-concurrency.emulator.test.ts tests/operation-intent.test.ts tests/subscription-renewal.emulator.test.ts tests/reservation-collision.emulator.test.ts tests/firestore-emulator.test.ts tests/booking-membership-regressions.emulator.test.ts tests/attendance-roster.emulator.test.ts tests/waitlist-recovery.emulator.test.ts tests/waitlist-views.emulator.test.ts tests/schedule-overlap.emulator.test.ts tests/booking.test.ts tests/attendance.test.ts tests/entitlements.test.ts tests/subscription-lifecycle.test.ts tests/waitlist.test.ts tests/access.test.ts tests/auth-server.test.ts tests/team.test.ts tests/schedule.test.ts tests/schedule-actions.test.ts tests/waitlist-recovery-routes.test.ts --reporter=default --reporter=json --outputFile=C:/Users/Admin/AppData/Local/Temp/codex-fixed-slice5-results.json"
npm run lint -- lib/studio-closure-contracts.ts lib/studio-closure-operations.ts lib/studio-closure-guards.ts lib/studio-closures.ts lib/booking-notice-email.ts lib/booking-notices.ts lib/reservation-accounting.ts lib/fixed-booking-links.ts lib/fixed-schedule-contracts.ts lib/fixed-alternatives.ts app/studio/closures/actions.ts app/studio/closures/page.tsx app/customer/notices/page.tsx app/components/studio-closure-panel.tsx app/customer/bookings/page.tsx app/components/fixed-setup-panel.tsx app/components/schedule-manager.tsx app/studio/schedule/page.tsx app/fixed-actions.ts tests/studio-closures.emulator.test.ts tests/booking-notice-email.test.ts tests/studio-closure-ui.test.tsx tests/studio-closure-actions.test.ts
```

Targeted lint passed, exit 0, no errors/warnings. The planned combined run passed
**479/479 tests, 0 failed, 0 skipped; 39 canonical files; exit 0**, including 44
new cases and 435 selected regressions. Its JSON was read back with `success=true`:

- `C:\Users\Admin\AppData\Local\Temp\codex-fixed-slice5-results.json`
- SHA-256 `6CA527F6D4046F29B6965F6B627A7B9AFF9FEA8241386EB4B2997A1358281A65`

Final review found a required exception boundary: a pending replacement must
recheck newly recorded Studio/trainer/Series exceptions before materialization.
The final source adds that check, includes replacement origin in explicit Series
exception review and alternative suitability, and adds two focused regressions.
Completed cancellation/refunds stay final when a new exception blocks replacement;
Staff can revise/remove the proposal. No approved policy changed.

Only the changed services/test were relinted, exit 0, zero warnings. Only the
affected closure/setup/alternative suites are verified again after this source
change; unrelated passing suites are not repeated:

```powershell
npm run lint -- lib/studio-closures.ts lib/fixed-setup.ts lib/fixed-alternatives.ts tests/studio-closures.emulator.test.ts
firebase emulators:exec --only firestore --project demo-studioflow "npm test -- --exclude '.vercel/**' --maxWorkers=1 tests/studio-closures.emulator.test.ts tests/fixed-setup.emulator.test.ts tests/fixed-alternatives.emulator.test.ts --reporter=default --reporter=json --outputFile=C:/Users/Admin/AppData/Local/Temp/codex-fixed-slice5-correction-results.json"
```

Final affected-source verification: **83/83 passed, 0 failed, 0 skipped; 3 files;
exit 0** (34 closure/notification cases, 17 setup cases, 32 alternative cases).
These overlap the primary run; they are not 562 distinct tests. The two new cases
exercise Studio/trainer/Series exception checks and explicit replacement lineage
in exception review. Machine-readable report read back with `success=true`:

- `C:\Users\Admin\AppData\Local\Temp\codex-fixed-slice5-correction-results.json`
- SHA-256 `E15AA0E2F2D5D7595A5C87CF0102965F20297CFE959FAE3570D8AB2D4990549B`

New query families needing Slice 6 index/budget verification: nested Slot closure
state/due discovery (20), confirmed Booking by Slot (one per settlement), active
queue by Slot/name (20 per phase), original occurrence by Slot/name (20), notice
customer/attention plus created-time/name pagination (21), email state/due discovery
(10), and replacement-date exceptions (101 review bound). Existing trainer and
R-03 reservation-lineage queries are reused; long lineage/read cost is not claimed
bounded merely by the per-pass write limits. No production indexes were inspected,
declared, created or deployed here.

Required local UI build ran once, with process permission because the earlier
Windows sandbox `spawn EPERM` limitation was already known: **`npm run build`
passed, exit 0**, including TypeScript, generation and dynamic `/studio/closures`
and `/customer/notices`. No failed/default build was repeated in this slice.
One standalone typecheck ran afterward:

```powershell
npm run build
npm run typecheck
```

Final standalone `npm run typecheck`: **exit 0**. No application code changed after
the final verification. Production hosting/provider delivery and authenticated
browser acceptance remain unverified. No staged/live SMTP message or Firebase
mutation was performed.

**Slice 5 COMPLETE LOCALLY** within the authorized construction scope. R-01,
R-02, R-03, Slices 1–4 and all approved decisions are preserved. The initial combined
run and affected-source correction are separate evidence; no blanket concurrency,
index, hosting or inbox-delivery guarantee is implied. Remaining parent release
gates and the deferred R-13 volume work are unchanged.
STOP after Slice 5. Slice 6 has not been started. No deployment or production
generation enablement occurred.

## 7o. Authorized Slice 6 — local execution and release evidence, 2026-11-26

Authorization: “start slice 6”. Preserve R-01/02/03, Slices 1–5 and D-FWS-01–22.
The approved reduction plan groups R-15/16/13/19/21 release work and R-20 alignment
here. It does not authorize deployment, cloud index changes, production generation
or real provider sends. Earlier slice stops are historical.

### Verified local source changes

- **R-08/14/15:** `lib/fixed-materialization.ts::materializeFixedDate` extracts the
  existing Staff date-placement primitive. `fixed-setup.ts` still performs Staff
  materialization through it. New `fixed-materialization-worker.ts` claims embedded
  Series work, checks generation/token/lease per transaction, checkpoints one date
  atomically, reclaims expired claims and preserves existing Slots. Past dates are
  skipped on recovery; timezone cursor drift resets for a fresh pass.
- **R-15:** `fixed-runtime.ts::runFixedGeneration/runFixedRecovery` orchestrates
  bounded batches with shared cooperative deadlines. New secret-authenticated
  `/api/internal/fixed-generation` and `/api/internal/fixed-recovery` handlers
  ignore browser tenant input, sanitize failures, return no-store and declare
  60/120 seconds. No synthetic Staff Principal or client generation API is added.
- `app/fixed-worker-kick.ts::kickFixedGeneration` uses documented Next `after()`
  after successful domain mutations: weekly setup/materialization, alternatives,
  customer Booking create/cancel/MOVE, subscription assignment/renewal/pause/resume/
  cancellation/adjustment, relevant Staff schedule/team/queue/closure and Studio
  lifecycle actions. Scope comes from the authenticated Principal or platform-
  authorized management target after that mutation. No mail is dispatched here.
  Missing context/secret or callback failure cannot fail a committed action;
  durable source work remains discoverable. Direct service callers without the
  accelerator and external Auth console changes rely on periodic processing.
- `fixed-booking-links.ts::wakeFixedConfiguration` adds embedded coalesced Studio
  Series sweep alongside allocation sweep. Exception, Class, team-role/status and
  Studio lifecycle transactions stage relevant wakes. Fanout reads at most 21,
  wakes 20 and checkpoints transactionally; newer writes reset it. Financial Slot
  effects wake allocation only, preventing a materialization feedback loop.
- `fixed-allocation.ts::processFixedAllocations/processFixedCustomer`,
  `studio-closures.ts::processStudioClosures` and
  `booking-notices.ts::processCancellationNotices` accept trusted internal scope/
  deadline/batch options while preserving direct-call defaults. No receipt,
  shared ledger, cancellation, renewal or attendance semantics change.
- **R-16:** `fixed-versions.ts::fixedVersionReader` caches immutable revision pages
  inside one SDK attempt, reused by allocation planning. Per-effect reads remain
  fresh; existing revision/selection/candidate guards remain. Local
  `firestore.indexes.json` adds 17 required composite declarations; `vercel.json`
  adds two 15-minute cron declarations and retains existing timers. No cloud
  index, timer or flag was installed, inspected or enabled.
- **R-13/19/21:** runtime/routes/config and cancellation-volume regressions,
  read-only `scripts/inspect-fixed-readiness.mjs` and the release runbook provide
  local evidence and operational verification steps. The script rejects implicit/
  mismatched project targets, samples due work and writes nothing; it was not run
  against cloud data. No public flag setter is added.
- **R-20:** BUSINESS_RULES/DECISIONS now point historical one-off/booked-closure
  deferrals to the approved extension. ARCHITECTURE, DATA_MODEL, FLOWS, UI, ROADMAP
  and STATUS reference approved rules/current evidence. FWS policy/spec headers
  distinguish their original documentation authorization from later local work.
  No policy content or approval is invented; shared BR accounting stays centralized.

### Executed checks

**Single planned combined local emulator/regression run:** 498 passed, 0 failed,
0 skipped; **43 canonical files**, exit 0, 524.33 seconds. Emulator host was local
127.0.0.1:8088, project `demo-studioflow`, cached Firestore emulator v1.21.0.
No `.vercel` generated copy was counted; no passing suite was repeated.

New cases: eight trusted runtime emulator cases, six route/accelerator cases,
two declaration cases and one 128-reservation volume case. Existing 481 cases
cover R-01/02/03 and Slices 1–5 plus their relevant baseline regressions. This is
a selected regression run, not the whole repository or authenticated browser suite.

Measured revision envelope: 14 dates, one immutable revision query page within
one transaction attempt. Measured R-13 envelope: **128 reservations, 1,772 ms** for
real financial cancellation (post-commit waitlist draining mocked), **257 ledger
rows**, including 128 unchanged original reservations, 128 releases and one
aggregate expiry; **128 durable recovery intents**. Receipt retry added no ledger
or member-placement effects. These measurements are local, not cloud throughput.

Exact executed command (line wrapping is only presentation):

```powershell
$env:FIREBASE_EMULATORS_PATH = Join-Path $env:TEMP 'codex-fixed-slice2-emulator-cache'
firebase emulators:exec --only firestore --project demo-studioflow "npm test -- tests/fixed-runtime.emulator.test.ts tests/fixed-cancellation-volume.emulator.test.ts tests/fixed-runtime-routes.test.ts tests/fixed-runtime-config.test.ts tests/studio-closures.emulator.test.ts tests/booking-notice-email.test.ts tests/studio-closure-ui.test.tsx tests/studio-closure-actions.test.ts tests/fixed-alternatives.emulator.test.ts tests/fixed-alternatives-ui.test.tsx tests/fixed-alternative-actions.test.ts tests/fixed-allocation.emulator.test.ts tests/fixed-setup-time.test.ts tests/fixed-setup.emulator.test.ts tests/fixed-setup-ui.test.tsx tests/fixed-setup-route.test.tsx tests/fixed-schedule-contracts.test.ts tests/fixed-foundation.emulator.test.ts tests/reservation-accounting.emulator.test.ts tests/operation-retry.test.ts tests/operation-intent-closure.emulator.test.ts tests/operation-intent.emulator.test.ts tests/operation-concurrency.emulator.test.ts tests/operation-intent.test.ts tests/subscription-renewal.emulator.test.ts tests/reservation-collision.emulator.test.ts tests/firestore-emulator.test.ts tests/booking-membership-regressions.emulator.test.ts tests/attendance-roster.emulator.test.ts tests/waitlist-recovery.emulator.test.ts tests/waitlist-views.emulator.test.ts tests/schedule-overlap.emulator.test.ts tests/booking.test.ts tests/attendance.test.ts tests/entitlements.test.ts tests/subscription-lifecycle.test.ts tests/waitlist.test.ts tests/access.test.ts tests/auth-server.test.ts tests/team.test.ts tests/schedule.test.ts tests/schedule-actions.test.ts tests/waitlist-recovery-routes.test.ts --exclude .vercel/** --maxWorkers=1 --reporter=default --reporter=json --outputFile=C:/Users/Admin/AppData/Local/Temp/codex-fixed-slice6-results.json"
```

Report: `C:/Users/Admin/AppData/Local/Temp/codex-fixed-slice6-results.json`;
SHA256 `E1BB3339DE583A719EFCA568689F98F163CEF0AD728150283FC32BB749DD2ABE`.

Targeted lint executed once and passed, exit 0:

```powershell
npx eslint lib/fixed-materialization.ts lib/fixed-materialization-worker.ts lib/fixed-runtime.ts lib/fixed-versions.ts lib/fixed-allocation.ts lib/fixed-setup.ts lib/fixed-booking-links.ts lib/team.ts lib/provisioning.ts lib/schedule.ts lib/studio-closures.ts lib/booking-notices.ts app/fixed-worker-kick.ts app/fixed-actions.ts app/fixed-alternative-actions.ts app/api/internal/fixed-generation/route.ts app/api/internal/fixed-recovery/route.ts app/customer/actions.ts app/customer/subscription-actions.ts app/customer/waitlist-actions.ts app/studio/entitlements/actions.ts app/studio/team/actions.ts app/studio/schedule-actions.ts app/studio/waitlist-actions.ts app/studio/closures/actions.ts app/super-admin/actions.ts tests/fixed-runtime.emulator.test.ts tests/fixed-runtime-routes.test.ts tests/fixed-runtime-config.test.ts tests/fixed-cancellation-volume.emulator.test.ts scripts/inspect-fixed-readiness.mjs
```

One required local build, with process permission due to the known Windows
sandbox child-process limitation, passed including both new dynamic worker routes.
One standalone typecheck passed. Both exit 0; neither was repeated:

```powershell
npm run build
npm run typecheck
```

Application source was complete before these final checks; only documentation
evidence changed afterward. `firebase.json`, rules, package scripts/dependencies,
core entitlement/receipt/reservation/attendance implementation and all existing
test assertions remained unchanged. No full-repository lint/test pass, live index,
provider delivery, hosting or browser guarantee is claimed.

### Remaining external gates and limits

`FIXED_SCHEDULE_RELEASE_RUNBOOK.md` records query families, bounded execution,
acceptance-test map, activation/rollback drill and primary hosting/Firestore
references. These remain **unverified**, separate from local construction:

- **R-15:** deployed credentials/handlers, installed 15-minute timers, actual
  repeated ticks, interruption/recovery and hosting duration support. Historical
  STATUS records Hobby cadence rejection and Preview manual recovery, not new
  unattended execution. No plan upgrade or external scheduler is assumed.
- **R-16:** Ready deployed indexes, Query Explain/billed reads, real tenant/
  history/cardinality budgets and backlog throughput. Emulator declaration/query
  tests cannot prove these. SDK/SMTP calls can outlive cooperative deadlines;
  malformed configuration fails safely for support review, without guessed repair.
- **R-13:** a local 128-reservation envelope is not proof for unbounded histories,
  long MOVE chains, production contention or request/transform limits. No larger
  cancellation rewrite or new customer booking cap is introduced.
- **R-19:** authenticated mobile/browser acceptance, target-environment eligibility/
  recovery, inbox/provider failures/uncertainty and Staff alert evidence. Emulator
  SMTP and Firebase Auth account responses are mocked.
- **R-21:** approved target, explicit activation authorization and hosted rollback
  evidence. Missing/false/malformed generation flag remains off. Disabling it
  preserves committed financial history and independently recoverable approved
  closures/notices. No cloud flag was read/written during this slice.

Release remains BLOCKED on these evidence/authorization gates. Do not mark parent
R-13/15/16/19/21 production-ready or mark R-04–21 all closed from local evidence.
No new business decision is requested. STOP after Slice 6 local evidence; no
deployment, production generation or other R-item is started.

## 7p. Read-only deployment checklist — 2026-11-26

After discussing release, the user said “first do the checklist part”. This phase
is read-only preflight; deployment authorization is not exercised here. It adds
target evidence without changing any D-FWS approval or closing production gates.

### Verified checks

- Local project link: Vercel `studioflow-615s`, project
  `prj_3DF5nHFKqAT1h2xpetQyXR7oJyyM`, team `team_MLjPxudJFsXeal3Z3ACMSzdq`.
  Live project metadata confirms Next.js, no custom root, Preview protection
  configured, and team billing plan **Hobby**. Live cron definitions are **empty**.
- `.firebaserc` and local environment allowlisted IDs distinguish testing
  `bookingsystem-27cdc` from production `studiocalendar-91fb0`. Local development
  client/server IDs and service-account project suffix agree. Testing credentials
  successfully authenticated read-only Firestore index/list requests. Production
  credentials/data were not used or inspected; only the local production project
  ID was compared. This is not proof of any deployed runtime's credential values.
- Testing index Admin API: **39 local declarations, 22 exact Ready matches,
  17 missing**. Missing groups: Series/allocation due scans in both query scopes
  (4); closure and notice due scans in both scopes (4); Studio allocation/Series
  sweeps (2); completed closure history (1); preferred alternatives (1); automatic
  Booking overlap (1); open-offer/occurrence lists (2); customer/Staff notices (2).
  No indexes were installed or deleted. Exact-declaration comparison is not Query
  Explain and does not independently prove alternative index plans unusable.
- Preview project environment metadata has the four inspected Firebase variable
  names; `CRON_SECRET` and `SMTP_HOST/PORT/USER/PASSWORD` are **absent at project
  Preview scope**. Values were not decrypted or printed. Deployment-level overrides
  were not inspected, so this is not a claim that every old Preview lacked them.
- Local testing SMTP fields are populated; the separate ignored development worker
  secret file is present and at least 32 characters. No SMTP connection/message or
  credential-delivery proof was attempted. Inspection of the old ignored Preview
  deploy helper confirms it forwards Firebase variables and CRON_SECRET, but not
  SMTP. The helper was **not executed** or changed.
- Read-only testing Studio inventory: **2 Studios, 0 generation-enabled**, including
  zero active enabled Studios. Selected fields were status/generation flag only;
  no customer, Booking or ledger data was read, and no flag changed.
- Project Node setting is 24.x; source `engines.node` is 22.x. Per
  [Vercel Node version precedence](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions),
  the package pin overrides that setting. Record the effective build/runtime Node
  version on the eventual deployment; this difference is not by itself a proven
  deployment failure. Actual deployed handler durations remain unverified.

### Evidence and execution limits

Used existing ignored `.vercel/check-dev-indexes.cjs` (reviewed for reads only),
plus a new ignored `.vercel/fixed-preflight.cjs` support helper. The latter makes
GET-only Vercel metadata requests and a testing-only selected-field Studio read;
it emits no credential values and saves a sanitized local report at
`.vercel/fixed-preflight-results.json`. No application code was modified.

```powershell
node .vercel/check-dev-indexes.cjs
node .vercel/fixed-preflight.cjs
```

Initial sandboxed index access failed on the restricted local network proxy;
the permissioned read then returned the 22 Ready / 17 missing result (nonzero
readiness exit). Vercel CLI 65.11.0 help was read; its sandbox telemetry child
encountered `spawn EPERM`. Permissioned helper execution succeeded, exit 0.
The helper used these GET endpoints, filtering all output to safe metadata:
`/v9/projects/{projectId}`, `/v2/teams/{teamId}` and
`/v10/projects/{projectId}/env?target=preview` with team scope as applicable.
No tokens/private keys/SMTP passwords were printed or copied into documentation.
No test/lint/build/typecheck was repeated; the unchanged application retains §7o's
local verification, not a new test-pass claim.

### Deployment blockers and recommended order

1. Install the 17 missing declarations in **testing**, then wait for Ready and
   verify actual query shapes. This remains a cloud write, not done in preflight.
2. Configure a secure Preview worker secret/SMTP environment and explicitly bind
   the deployment to testing Firebase. Do not run the old helper unchanged and
   assume cancellation email is ready. Do not reuse local `.env.production.local`.
3. Deploy a protected isolated Preview with generation off. Validate environment,
   authentication and manual endpoint behaviour without registering live timers.
4. Resolve native scheduling support before unattended rollout. Current
   [Vercel cadence limits](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing)
   make Hobby's daily cron insufficient for approved 15-minute processing.
   [Preview cron limitations](https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs)
   mean a Preview deployment cannot prove scheduled execution. Recommend a supported
   plan on the existing host for eventual native scheduling; no purchase, upgrade,
   external scheduler or reduced cadence is approved/executed by this checklist.
5. Retain representative query/load/cancellation tests, authenticated mobile
   acceptance, authorized provider delivery/failure evidence and hosted rollback.
   Neither application deployment nor a successful manual worker GET authorizes
   production generation. Review evidence before a separately approved pilot.

Preflight complete with three concrete setup barriers: missing testing indexes,
missing Preview worker/email configuration, and unsupported native cron cadence.
No deployment, remote configuration/index/data mutation, authenticated worker
invocation, provider send or production generation change occurred. Stop for
review of the checklist results.

## 7q. Authorized testing indexes, Preview secrets and deployment — 2026-11-26

User authorized: “Fix the missing testing indexes and configure Preview secrets,
then deploy a protected Preview. Keep production generation off, don’t upgrade
hosting yet, and don’t rerun passing tests unless code changes.” This supersedes
the deployment stop solely for the protected testing Preview and its prerequisites.
No application code, business policy, Firebase rules/configuration source or
production infrastructure/data/flag is changed.

### Changes and results

- Testing Firebase `bookingsystem-27cdc`: **17 missing composite declarations
  created additively**, existing 22 retained, no deletes/field-override changes.
  Final Admin API comparison: **39 required, 39 READY, 0 pending**, exit 0.
- Five new Vercel environment variables are **sensitive, Preview-only**:
  CRON_SECRET, SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD. Metadata readback
  confirms each targets only Preview. Secret values never enter documentation or
  command arguments. Existing Firebase variable records target both production and
  Preview; those records were **not upserted or edited**. The new deployment instead
  receives explicitly guarded testing Firebase values through its own runtime and
  build overrides. The test client/server IDs and service-account project agree.
- A nodemailer connection-only `verify()` authenticated the configured SMTP login
  from the local execution environment. **No email sent**. This does not verify
  outbound SMTP from Vercel, recipient delivery or the application's durable mail
  retry/review workflow; those acceptance gates remain.
- Protected Preview deployed to project `studioflow-615s`, ID
  **`dpl_G4evXJckbrbU7TfYT6rFYU18xyAw`**, Ready:
  [Preview](https://studioflow-615s-oaev0qyqs-ruchitagodses-projects.vercel.app),
  [deployment inspection](https://vercel.com/ruchitagodses-projects/studioflow-615s/G4evXJckbrbU7TfYT6rFYU18xyAw).
  Deployment protection is `vercel_authentication`, project protection remains
  `all_except_custom_domains`. It is not promoted to a production domain.
- A fresh ignored source snapshot contains 441 files and omits environment files,
  local build/dependency/credential artifacts and cron registration. Repository
  `vercel.json` is unchanged; the Preview-only copy omits its `crons` property.
  **Hobby plan unchanged, zero registered cron definitions** before and after.
  This Preview does not demonstrate unattended 15-minute execution.
- Final production deployment pointer remains **`dpl_4cPM4TPF5CXbWPTHtrG5JwXRiuMm`**.
  No production environment record, index, document or flag was changed. Read-only
  testing inventory after deployment: **2 Studios, 0 generation-enabled**. Production
  document flags were not inspected; this task never enabled production generation.

### Verification actually executed

The deployment's necessary remote build succeeded and reached Ready. No local
test/lint/build/typecheck was repeated; unchanged application retains §7o's 498-case
selected regression evidence. Comparison of **298 runtime/source/config files**
between the uploaded manifest and workspace found no differences. Documentation
evidence changes afterward do not alter application behavior.

HTTP checks via CLI-authenticated access to the protected deployment, exit 0:

- Without Vercel access: **302 to protection/login**, not a publicly accessible app.
- With Vercel access but no application session: login **200**, password form
  present. Inspected browser chunks contain testing Firebase project ID and no
  production Firebase project ID. None of the inspected 20 response bodies contain
  the configured server private-key, SMTP-password or CRON-secret values.
- `/studio/fixed-schedules`, `/customer/fixed-schedule`, `/studio/closures` and
  `/customer/notices`: unauthenticated application access produces streamed
  `NEXT_REDIRECT` responses (HTTP 200 after streaming began); no signed-in acceptance
  is claimed from this check.
- Both `/api/internal/fixed-generation` and `/api/internal/fixed-recovery` return
  **401 Unauthorized + no-store** without their worker credential.
  **No authenticated worker was invoked**, so no new Booking/ledger/owner mutation
  or queued cancellation email was triggered by deployment verification.
- Current project/target metadata confirms production pointer unchanged and no cron
  installation. Read-only testing index status confirms all declarations Ready.

### Helpers, commands and retained evidence

All new deployment helpers/evidence are local and ignored under `.vercel/`; no
secret-bearing helper directory is uploaded. The old helper was reviewed but not
run. New files: `prepare-fixed-preview.cjs`, `deploy-fixed-preview.cjs`,
`verify-fixed-preview.cjs`, sanitized result files and the source manifest.

```powershell
node .vercel/prepare-fixed-preview.cjs indexes --cli-account
node .vercel/prepare-fixed-preview.cjs secrets
node .vercel/check-dev-indexes.cjs
node .vercel/deploy-fixed-preview.cjs
node .vercel/verify-fixed-preview.cjs
node .vercel/fixed-preflight.cjs
```

Initial creation with the application service account returned IAM 403; no IAM
permissions were broadened. The already signed-in Firebase CLI account successfully
created the missing testing indexes through the Admin API, without deletes. The
first Vercel CLI JSON-input secret requests returned 400 Invalid JSON and left the
five keys absent (readback verified). The documented REST API with existing CLI
authentication then created the five Preview-only keys successfully. Sensitive
request bodies/tokens stayed in memory, never shell arguments or source logs.
Index checks observed CREATING before READY; those were infrastructure polling,
not repeated application test runs. The remote deployment command exited 0.

Evidence paths and SHA256 under ignored `.vercel/`:

- `fixed-preview-source-manifest.json`:
  `042d97e47c7ce080884729b26194d7faa9590a84cba79881145900e60494932e`
- `fixed-preview-index-status.json`:
  `b43bdb1c7aabe03bb585e1271a92cd3d4b5abfa4bf58252d0eb379051cb4f4db`
- `fixed-preview-secrets-result.json`:
  `4f583d73666dc79bb688e5dada8d70f76ec37ee4bc7a5dede0fb6c4e456bc676`
- `fixed-preview-http-verification.json`:
  `f833920e2709ef1cb23b031a905ebf12f616935a987968496e5552452ef5afcf`

Additional sanitized records: `fixed-preview-index-creation.json`,
`fixed-preview-deploy-result.json`, `fixed-preview-project-before.json`,
`fixed-preview-source-verification.json`, `fixed-preview-smtp-verification.json`
and final `fixed-preflight-results.json`; the initial preflight was preserved as
`fixed-preview-preflight-before-deploy.json`.

### Remaining gates and stop

R-16's missing **testing indexes** and the Preview worker/SMTP configuration gaps
are resolved. Production indexes, Query Explain/billed reads, representative backlog/
cancellation load, authenticated Staff/customer/mobile acceptance, real application
email delivery/failure/alerts, hosted worker interruption/rollback and native timed
execution remain unverified. Do not close parent release items from Preview smoke
checks alone. Do not automatically enable generation for either testing Studio or
send test/customer messages without the next controlled acceptance scope.

STOP after protected Preview deployment and evidence. No hosting upgrade, external
scheduler, production promotion or production-generation enablement occurred.

## 7r. Fixed module UI corrections and protected Preview update — 2026-11-26

Scope: finish the user's ten reported UI/loading/approval-feedback issues. Prior
interrupted drafts were not claimed deployed or verified. The completed changes
below preserve D-FWS-01–22, R-01/02/03 and all existing financial/lifecycle guards.
No new booking policy, recurring generation, collection, rule, index or hosting
upgrade is implemented by this correction.

### Fixes and affected files

- `app/components/customer-booking-shell.tsx`, `booking.module.css`,
  `app/customer/fixed-schedule/page.tsx`: dedicated **Weekly** customer tab, accessible
  “My weekly schedule” label and correct active state. Five mobile tabs fit the
  existing theme/navigation system; other customer destinations remain available.
- New `weekly-pattern-overview.tsx` and revised `fixed-setup-panel.tsx`: seven-day
  overview, complete day/Class/time/trainer rows, Studio-local effective dates,
  separate current/next approvals and visible pending/status cards. Structured
  native checkbox cards show selected border/surface/count and retain keyboard
  operation. `fixed-setup.module.css` corrects the overly broad fieldset-label flex
  selector that had affected ordinary inputs, adds min-width/width constraints,
  touch-sized controls and one-column mobile selection/form layout. Template and
  holiday sections can collapse to reduce scrolling.
- `lib/fixed-setup.ts::getFixedSetupPage`: display-only, date-effective Series
  metadata resolves every approved reference even beyond the first directory page;
  request-local immutable-version caching deduplicates repeated display reads.
  Initial Staff customer choices are loaded server-side. Studio generation status
  is presented from persisted configuration; no flag setter is added.
- `fixedCustomerApproval` and `app/fixed-actions.ts::loadFixedCustomerApprovalAction`:
  current verified Owner/Staff authority scopes each selected-customer lookup.
  Fresh membership, revision, approved IDs and plain selected-Series display data
  replace the hard-coded revision-zero assumption. Selected approved classes outside
  the directory page remain visible. Response counters ignore stale prior-customer
  replies. Retry/refresh/loading/ineligible-membership states are explicit.
- `fixedSeriesChoices/loadFixedSeriesAction`: bounded selection pagination no longer
  reloads every customer schedule, request and overview. No browser tenant parameter
  or direct browser Firestore access is introduced.
- Empty Staff assignment offers a create-weekly-class anchor, rather than a
  submit button with no selections. Customer requests similarly explain missing
  setup. First-step Class/Trainer prerequisites have links. Client empty-selection
  checks and server Zod feedback identify selection, membership, date, time and
  capacity problems. Server stale-revision/eligibility checks remain authoritative.
- Effective-date guidance follows existing first-approval/change rules; form dates
  are Studio-local and date-only display avoids device-timezone shifts. Explicit
  pause/resume buttons, cancellation confirmation, status chips and action-specific
  success feedback explain preservation of confirmed Bookings and independent
  membership state. Existing operation-ID retry cache is preserved.
- `app/customer/page.tsx`, `customer/bookings/page.tsx`, `customer-schedule.tsx` and
  `fixed-alternatives-panel.tsx`: available sessions, weekly preferences and actual
  reservations are labelled separately, with direct navigation. Disabling automatic
  reservations is stated clearly; zero generated Bookings is not treated as a bug.

The mutation implementations in `lib/bookings.ts`, `entitlements.ts`,
`attendance.ts`, `waitlist.ts`, `waitlist-recovery.ts`, `reservation-accounting.ts`,
`operation-receipts.ts`, `operation-intent.ts`, `operation-retry.ts`,
`fixed-allocation.ts`, `studio-closures.ts`, `booking-notices.ts`, `schedule.ts` and
`fixed-booking-links.ts` are **byte-identical** to the initial Preview snapshot.
The `fixed-setup.ts` additions are read models; existing approval/state/receipt
transaction logic is unchanged.

### Verification actually executed

New `tests/fixed-setup-interactions.test.tsx`: six mounted React DOM cases cover
out-of-order customer responses, refreshed options preserving checked selections,
initial choices/current revision/date guidance, retry/ineligible membership,
off-page approved selections and successful multi-selection submission/refresh.
New `fixed-setup-actions.test.ts`: nine validation/context/status-feedback cases.
Expanded `fixed-setup-ui.test.tsx`: nine rendering/navigation/overview/empty-state
cases. `fixed-setup.emulator.test.ts` adds three real scoped read/revision/display
regressions to the existing 17 cases.

`happy-dom` 21.0.4 is a **dev-only** test environment, restricted to the interaction
file by its Vitest environment directive. Package/lock changes add seven package
entries; comparison with the prior snapshot confirms **no existing dependency
version changed**. See [Vitest environment guidance](https://vitest.dev/guide/environment.html).
The install succeeded; no broad dependency upgrade/audit-fix was performed.

One planned combined emulator/DOM/action/render/regression run: **199 passed,
0 failed, 0 skipped; 15 canonical files; exit 0**, 297.86 seconds. The local
Firestore emulator uses `demo-studioflow`; Auth/provider responses in relevant
fixtures are mocks. `.vercel` copies are excluded. No passing suite was repeated.

```powershell
$env:FIREBASE_EMULATORS_PATH = Join-Path $env:TEMP 'codex-fixed-slice2-emulator-cache'
firebase emulators:exec --only firestore --project demo-studioflow "npm test -- tests/fixed-setup-ui.test.tsx tests/fixed-setup-interactions.test.tsx tests/fixed-setup-actions.test.ts tests/fixed-setup-route.test.tsx tests/fixed-setup.emulator.test.ts tests/fixed-foundation.emulator.test.ts tests/fixed-allocation.emulator.test.ts tests/reservation-accounting.emulator.test.ts tests/subscription-renewal.emulator.test.ts tests/booking.test.ts tests/fixed-alternatives-ui.test.tsx tests/fixed-alternative-actions.test.ts tests/studio-closure-ui.test.tsx tests/auth-server.test.ts tests/access.test.ts --exclude .vercel/** --maxWorkers=1 --reporter=default --reporter=json --outputFile=C:/Users/Admin/AppData/Local/Temp/codex-fixed-ui-results.json"
```

Report SHA256: `5d804bf4553cafab9c406477f8607a504a2f62c0a47a26a63bee4f7249f1d17f`.
Targeted lint passed. An unused date prop warning was corrected by wiring the
template date guide, followed only by the affected two-file lint check. One
standalone typecheck passed; the final one local build also passed TypeScript and
all route generation after that correction. Exact commands:

```powershell
npx eslint app/components/fixed-setup-panel.tsx app/components/weekly-pattern-overview.tsx app/components/customer-booking-shell.tsx app/components/customer-schedule.tsx app/components/fixed-alternatives-panel.tsx app/customer/fixed-schedule/page.tsx app/customer/bookings/page.tsx app/customer/page.tsx app/fixed-actions.ts lib/fixed-setup.ts tests/fixed-setup-ui.test.tsx tests/fixed-setup-interactions.test.tsx tests/fixed-setup-actions.test.ts tests/fixed-setup.emulator.test.ts
npx eslint app/components/fixed-setup-panel.tsx lib/fixed-setup.ts
npm run typecheck
npm run build
```

DOM/render checks verify behavior and structure, **not physical mobile pixel
geometry**. Native browser verification was unavailable in the interrupted draft;
this completion uses deterministic DOM tests instead of claiming a screenshot pass.
Authenticated real-account/mobile staging acceptance remains a release gate.

### Deployment and limits

Protected UI Preview **`dpl_9n67CnnvZndZDAZrKjzhRTjet4PZ`** reached Ready:
[UI Preview](https://studioflow-615s-4mfrplpnr-ruchitagodses-projects.vercel.app),
[inspection](https://vercel.com/ruchitagodses-projects/studioflow-615s/9n67CnnvZndZDAZrKjzhRTjet4PZ).
An isolated 444-file source snapshot supplies testing Firebase overrides, preserves
Preview protection and omits cron registration. Its 299 runtime/config file hashes
match the workspace; the remote deployment build succeeded. Existing credentials
and shared production variables were not edited for this update.

```powershell
node .vercel/deploy-fixed-preview.cjs
node .vercel/verify-fixed-preview.cjs https://studioflow-615s-4mfrplpnr-ruchitagodses-projects.vercel.app
node .vercel/fixed-preflight.cjs
```

HTTP smoke checks, exit 0: public request receives a protection redirect (302),
authorized Vercel access shows login (200), inspected browser chunks identify
testing Firebase and no production Firebase ID, four protected app pages redirect
without an app session, and both workers return 401/no-store without a worker
credential. No authenticated worker, Booking, ledger effect or email was invoked.
Production deployment remains `dpl_4cPM4TPF5CXbWPTHtrG5JwXRiuMm`; native cron count
remains zero. Hosting is not upgraded and no generation flag is written.
Final read-only testing inventory confirms **2 Studios, 0 generation-enabled**;
Preview secrets/protection remain configured and the hosting plan remains Hobby.

Ignored local evidence: `fixed-ui-source-verification.json`, new Preview manifest,
HTTP result and deploy result. Initial sanitized Preview evidence was preserved in
`.vercel/archives/fixed-initial-preview-20261126/` before replacing current reports.
New manifest SHA256: `829e105122613580832469acf8418dd6df269b50177493926fff1f05f1a79464`;
HTTP result SHA256: `6487be8700771da7524bdb2d17597863f13d7527d3bc7d62c463a852928897a0`.

UI correction complete within the verified scope. Automatic generation, live
provider acceptance, hosted timer/recovery/rollback, representative load and
production activation gates remain unchanged. No business decisions are reopened.
