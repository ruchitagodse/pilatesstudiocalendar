# Fixed Weekly Schedule specification

Status: APPROVED BUSINESS SPECIFICATION — D-FWS-01–22, product owner, 2026-11-23.
This approval record originally authorized documentation only. Subsequent local
implementation and verification are tracked in `IMPLEMENTATION_PLAN.md` and
audit §7j–7o. Deployment and production activation remain separately gated.

## 1. Authority, product meaning and boundaries

The four Fixed Schedule documents form the approved extension package. The decision
register records approvals; `FIXED_SCHEDULE_BUSINESS_RULES.md` owns FWS-01–20;
this specification realizes them and defines acceptance criteria. Existing
`BUSINESS_RULES.md` remains the shared BR baseline. No business decision in the
register remains awaiting approval. Technical design/readiness is a separate concern.

Weekly schedules are preferences, not permanent seat guarantees. Flexible booking
coexists unchanged. Architecture: Weekly Series → Dated Slot → Occurrence → ordinary
Booking. UI says sessions; existing credit fields/ledger meanings stay compatible.
No parallel wallet, capacity counter, attendance/Incident system, multi-studio
membership, automatic alternative, automatic waitlist enrollment or new payment scope.
Older one-off-only and booked-closure exclusions are superseded for this extension
by D-FWS-01/16/22; canonical baseline-document alignment is future technical work.
It does not alter current source behavior or authorize implementation now.

## 2. Verified existing services and justified future reuse

- `lib/bookings.ts`: customer availability, create/cancel/reschedule/history.
  Creation atomically writes ordinary Booking, Slot count, subscription available/
  reserved balance, reservation ledger and audits. The public action validates a
  UUID operation ID; internal deterministic worker identities must not loosen it.
- `lib/booking-logic.ts`: eligibility, capacity/duplicate, reservation and cancellation
  calculations. Reuse in a shared transactional kernel with separately authorized
  customer, staff, system and alternative-confirmation entry points; do not fabricate
  customer Principals. Reschedule is a reservation move, not another creation charge.
- `lib/entitlements.ts` and lifecycle helpers: Plans, original allocation, expiry,
  pause/resume, renewal and immediate subscription cancellation. Due transitions
  partly run through trusted reads; workers need explicit fresh reconciliation.
- `lib/schedule.ts`: placement/current trainer authority, trainer overlap and
  Membership `scheduleRevision` coordination. Reuse its transaction protocol for
  Series/system placement. Current update guards prevent booked-experience changes;
  current cancellation rejects ANY Booking history. Add the approved explicit
  dated-change/closure workflow, not a raw worker bypass of those guards.
- `lib/waitlist.ts`: ordinary Booking/ledger creation through FIFO promotion.
  Share reservation mechanics but retain queue selection/eligibility and its normal
  start cutoff. Integrate unresolved original fulfillment and consented withdrawal.
- `lib/waitlist-recovery*.ts` and `/api/internal/waitlist-recovery`: durable source
  task, token/generation lease, bounded work and recoverable settlement pattern.
  Recurring/closure/notification work needs distinct typed tasks, not the wrong
  queue reused with different semantics. Fence inside each effect transaction.
- `lib/attendance.ts` and `lib/incidents.ts`: reuse unchanged normal consumption,
  no-show, correction and factual Incident policy. Generation failure/closure is
  not attendance or a customer penalty. Block competing normal mutations during
  studio closure and retain already-terminal history.
- `lib/auth/server.ts`, `access.ts`, validation and action boundaries: verified
  tenant/role scope. Browser Firestore rules deny all direct access. Admin SDK
  bypasses rules, so every system/normal entry point independently validates scope.

Current runtime is Next.js Server Actions/route workers with Admin SDK transactions,
not an implemented booking Cloud Functions/TanStack layer. UI uses server reads,
local React state and explicit invalidation/refresh. No browser polling is needed.
Current relevant UI: customer schedule, Slot detail/confirmation, Bookings/history,
membership/pause; studio Schedule/Classes, Customers, Plans/Subscriptions/Sessions,
waitlist and attendance rosters. Keep old records without recurrence metadata usable.

## 3. Customer and staff workflows

### Customer preferences and normal operation (FWS-02/03/08–12)

1. Keep Flexible booking available. Fixed weekly preferences show actual Series
   weekday/Class/time/trainer/duration and Studio timezone.
2. Select weekly lines and inclusive effective dates. Preview the next reservation
   window, available sessions, existing Bookings, conflicts and potential partial
   fulfillment. Explain approval, 24-hour unattended notice and no seat guarantee.
3. Submit own request; Owner/Staff approves. No preapproval financial/capacity effect.
4. Show approved pattern separately from confirmed dates, alternative offers,
   exceptions and unresolved outcomes. Do not say every weekly place is secured.
5. Own change requests retain the current pattern until approved for a Staff-selected
   future date. Existing confirmed Bookings remain visible and unchanged.
6. Own pause/cancel stops new generation; existing Bookings use normal management.
   Subscription pause and fixed pause are independent. Renewal needs explicit rebind.

### Full original Slot and alternatives (FWS-04/14/17/20)

1. Recognize an already-confirmed own original Booking first. Otherwise, on a full
   original, atomically stop original automation and open an unfulfilled offer.
2. Discover eligible published available Slots within 14 Studio-calendar days.
   Same local day AND same Class ID at another time is the first tier; then other
   suitable eligible sessions. Deterministic within-tier sorting is a technical
   presentation choice, not capacity priority. Exclude original full Slot and
   OTHER planned-occurrence Slots in the same effective approved schedule, even
   without Bookings/occurrence documents. Recompute exclusions at confirmation.
3. Show date, Class, trainer, start/end, timezone and current advisory availability.
   Show already-booked/attributed targets truthfully; never create a second Booking.
4. Viewing/refreshing/initial selection holds nothing. Require review and explicit
   customer confirmation of the actual target and normal cancellation consequences.
5. If the original has an active explicit waitlist entry, offer UNCHECKED optional
   withdrawal. Persist consent and entry/cycle identity. With consent, withdrawal
   and target fulfillment commit atomically. Without consent retain the entry and
   warn that later normal promotion may reserve another session independently.
6. Confirmation creates/links one ordinary Booking and the occurrence's fulfillment
   in one transaction. It is not a reschedule of a nonexistent original Booking.
7. If target capacity/eligibility changes, no financial effect; show reason and
   require another explicit choice. No fallback selection or original auto retry.
8. No selection means no alternative Booking. No results shows in-app feedback and
   Refresh while valid; lookup error is distinct. Expired/closed offers point to
   flexible booking. No outbound no-results message and no automatic queue join.

Original automatic block survives seat reopening, offer expiry, revisions, balance
changes and retries. The next week's pattern and other confirmed Bookings remain
unchanged. Balance is shared: an offer holds no entitlement for its weekday.
Explicit customer confirmation uses normal Booking eligibility/cutoffs, NOT the
24-hour rule for unattended generation.

### Original manual booking and waitlist promotion (FWS-08/20)

A manual original-Slot Booking or normal original waitlist promotion can satisfy an
UNRESOLVED occurrence and close any open offer, without another reservation or source
rewrite. Preserve historical expired/closed-offer data and the automatic block.
Use the shared occurrence guard: original fulfillment winning first prevents stale
alternative acceptance; a resolved alternative cannot be overwritten by later work.

If alternative wins with withdrawal consent, the exact active entry is withdrawn
in the same transaction and cannot promote afterward. If promotion wins first,
withdrawal consent cannot cancel its Booking; re-read and return the true original
fulfillment instead of creating a stale alternative. If alternative wins WITHOUT
consent, later valid promotion remains an independent ordinary Booking, not another
fulfillment of the same occurrence. Existing normal waitlist cutoff/accounting
is retained; the recurring 24-hour generation cutoff is not applied to promotion.
A later explicit flexible original booking is not rejected merely because an
alternative already fulfilled the occurrence; keep it independent and show truthfully.

### Staff Series, allocation and materialized changes (FWS-01/02/11/19)

Owner/Staff creates/manages Series and approves customer preferences; invitations
remain Owner-only. Preview capacity, eligibility, session use, existing Bookings,
exceptions and overlap before approval. Report actual partial results, not a seat
promise. Existing roster shows source/occurrence links without a second count.

Series template edits and materialized dated changes are DIFFERENT operations.
Template edits do not modify existing Slots. Owner/Staff explicitly selects dated
changes/effective dates with impact assessment for Bookings, queues, offers,
capacity/trainer/time and historical consequences. Do not silently move Bookings
or patch their snapshots. Booked-experience changes use explicit cancellation/
replacement reconciliation, ordinary accounting and audit. Do not use this workflow
to bypass required customer alternative confirmation. Protect capacity and stable
dated identities; no duplicate/recreated cancelled Slot from a revision bump.

### Studio-caused booked cancellation (FWS-13/16/18)

1. Owner/Staff explicitly confirms affected dated Slot(s) and impact.
2. Transactionally establish a booking/promotion/normal-mutation barrier before
   reconciliation. Use an internal closure marker/read protocol; exact fields are
   technical design. Do not advertise an ordinary bookable Slot while closing.
3. Persist recoverable work and resolve affected still-confirmed Bookings per
   bounded transaction. Release each valid reservation exactly once; void/cancel
   without customer penalty; update count, occurrence history and audits together.
4. Restore only to the original currently valid subscription. Paused balance is
   restored but remains unavailable until resume. After effective expiry retain
   expiry treatment without usable restoration or automatic compensation. Existing
   immediate-subscription-cancellation treatment still applies; no reactivation.
5. Close the cancelled Slot's waitlist without promotion. Do not reverse earlier
   terminal attendance/cancellation history through this normal closure flow.
6. Persist one required customer email intent and in-app intent per affected
   cancellation outcome. Reconcile financial closure separately from delivery.
   Email failure never reverses cancellation or causes another session movement.

Concurrent customer cancellation/attendance/subscription closure and this flow must
serialize on the Booking/reservation/Slot/closure guards. The winner's valid result
is respected; later work does not resolve the same reservation again. Block normal
customer penalty-producing mutation after the studio closure barrier wins.

### Communication and recovery (FWS-16)

Routine booking and alternative messages are in-app only. Booked studio cancellation
requires customer email PLUS in-app notification. Retry a FAILED email at most
three times after the initial attempt, with increasing delays (maximum four send
attempts). Staff sees failures and receives a visible alert; exhaustion remains
visible. Do not add unapproved outbound staff channels or a new delivery SLA.

Persist/dedupe source event, recipient, channel and attempt identity. Deliver outside
financial transactions. Lease/counter/fencing prevents concurrent workers from
spending retry budget twice. Provider timeout can be uncertain acceptance, not
proven delivery or proven failure; surface and reconcile uncertainty technically.
Do not promise exactly-once SMTP or inbox receipt. Exact increasing delays and
monitoring/provider reconciliation are engineering settings to verify, not open
product decisions. Cancellation is durable regardless of email outcome.

## 4. Technical document model and identities

This is a technical schema proposal, not created collections or indexes. All
operational paths start at verified `studios/{studioId}`. Business policy is
approved; field layout/query/index choices remain technical design work.

- `slotSeries/{seriesId}`: Class/trainer, weekday/local start/end, capacity,
  scheduling timezone, effective dates, lifecycle and revision. Activated Series
  authorizes bounded published Slot generation, with ordinary placement checks.
- Existing `slots/{slotId}`: ordinary fields plus optional trusted Series/date
  identity, generation version and closure/placement coordination metadata.
- `fixedSchedules/{customerUid}`: one multi-line approved pattern with effective
  versions, bound subscription, approval actors, independent lifecycle and due work.
- `fixedOccurrences/{occurrenceId}`: stable customer/Series/date identity, original
  Slot, generation disposition/block, independent offer status/deadline/relevant
  dependencies/lookup result, current fulfillment and immutable intent/Booking
  lineage. Avoid unbounded history arrays; use bounded reads/subcollections.
- `fixedScheduleChangeRequests/{requestId}`: owned request, base revision, proposed
  pattern/effective date and pending/approved/rejected/withdrawn review history.
- `scheduleExceptions/{id}`: explicit Studio/Series/trainer scope, dates/interval,
  reason/review and trusted revision coordinating placement AND reservation.
- Typed recurring/closure/notification tasks: owner reference, due time, state,
  lease/generation, attempts/checkpoint and redacted errors. No secrets in payloads.
- Ordinary Bookings keep accurate flexible/fixed/waitlist provenance and optional
  occurrence attribution, including historical alternative/reschedule lineage.

Logical Slot identity: `(studioId, seriesId, localDate)`.
Logical occurrence identity: `(studioId, customerUid, seriesId, localDate)`.
Use canonical versioned encoding/hash, independent of worker attempt, subscription,
revision, display name or UTC conversion. Verify stored tuple on conflict. Namespaces
separate Slot/occurrence/operation identities. Do not relax public UUID validation
for internal deterministic operations. Preserve suppression/receipts across renewal
and revisions. No fuzzy conversion of legacy manual Slots from names/times.

Three independent axes are mandatory: current generation eligibility/disposition,
offer lifecycle and Booking fulfillment/history. `alternative_required` is a UI
projection, not a new Booking state. Offer expiry or generation stop cannot erase
a valid Booking. Reschedule retains target/reservation lineage while generation
suppression remains. One Booking fulfills at most one occurrence; current/historical
links must remain explainable without relabeling the original source.

## 5. Generation, transactions and recovery

1. Authenticate system invocation and derive scoped owner identity from trusted task
   paths. Discover bounded due work and claim a lease/token/generation.
2. Reconcile due expiry/pause state through internal lifecycle services; re-read
   current owned subscription and Member/Studio inside each reservation transaction.
   Firebase Auth and Firestore are not one atomic datastore: verify current account
   eligibility with the existing bounded identity boundary, not an old approval.
3. Materialize future Series Slots within 28 Studio-calendar days using current
   Class/trainer/Series/exception checks and trainer revision/overlap protocol.
   Do not modify materialized Slots or infer a DST offset from a revision.
4. Serialize a customer's ordered candidates within 14 days. Earliest affordable
   eligible dates first; re-sort unresolved work on relevant balance changes.
   Skip original-blocked, suppressed, passed, exception or <24-hour automatic work.
5. In a reservation transaction, read live task fencing, approved pattern/relevant
   dependencies, occurrence, Member/Studio/owned subscription, Slot, existing own
   Bookings, applicable queue state and customer conflict marker/overlap context.
6. Recognize existing normal fulfillment first. For otherwise non-full Slots, let
   existing waitlist recovery complete before new fixed allocation; defer safely
   if recovery still has work or fails. A full original creates the durable offer
   and automatic block instead of indefinite original retry.
7. For a new Booking, commit reservation, balance/count, Booking, fulfillment,
   source audit and task progress atomically as appropriate. For linking, move no
   balance/count. Record explicit business outcomes and durable reconsideration.
8. Persist checkpoint/next due time only if lease/generation still matches. Sweep
   every 15 minutes; immediate relevant-change tasks accelerate work without being
   the only recovery mechanism. Do not depend on browsers being open.

Read before write. The shared Slot and subscription read/write protocol protects
capacity and last-session races. Per-customer conflict coordination, including
manual creation/reschedule and waitlist writers, prevents automatic overlap races
without adding a flexible rejection policy. Trainer protocol is per trainer, not
a Studio-wide booking lock. All mandatory writers must be upgraded before enabling.

Per-effect transaction fencing is required, not just token checks on settlement.
A stale worker cannot act after task replacement, schedule stop or relevant change.
A schedule pause after a prior valid Booking commit preserves that Booking.
Watermarks do not hide deferred occurrences; business outcomes are distinct from
bounded infrastructure retries. No external message inside transaction callbacks.

## 6. Alternative acceptance and source-race contract

Require authenticated owner/customer scope, original occurrence/offer/dependencies,
current target, ordinary eligibility, authoritative planned-occurrence exclusions,
exact-target own Bookings and attribution. Browser snapshots are not authority.
The original full Slot is not an alternative; ordinary explicit flexible remains.

Offer deadline is min(fullOutcomeAt + 24 elapsed hours, original Slot start).
A trusted acceptance check on EACH transaction attempt must be strictly before it;
equality fails. Record actual commit time but do not claim future physical-commit
predicate enforcement. The 24-hour AUTOMATIC notice does not apply to customer
acceptance. Refresh never changes the immutable deadline.

Pause/cancel closes unresolved offers. Relevant original-line/dated-session/lifecycle
changes invalidate affected offers; unrelated Saturday/profile edits cannot close
Tuesday's offer through a global revision alone. Still recompute target exclusion
from the effective approved pattern: another line can invalidate one suggestion
without closing an unrelated entire offer. Global revision can force fresh reads.

Use distinct guards for (1) customer/Slot duplicate Booking, (2) occurrence's accepted
fulfillment choice and (3) target Booking attribution. Bind operation ID to chosen
target, explicit consent and entry/cycle when applicable. Same receipt replays
historical outcome/current Booking state, including after cancellation; a changed
target/consent under the same operation is an intent conflict. New intent requires
another explicit confirmation, never a worker choosing another target.

Read and write the occurrence with manual original booking and original promotion.
Already-valid fulfillment wins against stale alternative selection. Consent-based
withdrawal, target Booking/linkage and accepted occurrence share ONE transaction;
never create then link, or withdraw then attempt a separate reservation. Guard the
waitlist entry's cycle so a recreated entry is not blindly withdrawn. If an already
confirmed eligible target is unassigned and not another planned occurrence, attach
it without new accounting. D-FWS-21 forbids double fulfillment even with new IDs.

Cancellation/reschedule/closure read the trusted reverse linkage for generated AND
linked flexible/promoted/alternative Bookings, including targets on another Series.
Source accounting and suppression/history update atomically. Reschedule carries
existing reservation lineage; do not run the generic NEW reservation helper twice.

## 7. Technical implementation barriers — not policy approvals

T-01: Verify/fix the source-level renewal stale-snapshot issue before reuse:
`provisionSubscription` stages expiry then checks the original snapshot's active
status; the lifecycle helper boolean also conflates pause-ended with expired.
No fix or runtime reproduction is claimed here.

T-02: Extract shared transaction-level reservation/placement mechanics with separate
authorization entry points, explicit subscription ownership, closure barriers and
the three guards. Preserve normal accounting/eligibility; no fabricated Principals.

T-03: Implement independent state/relevant dependencies, deterministic identities,
source cancellation/reschedule/manual/promotion integration and upgraded writer
conflict protocols. Prove races via focused emulator/service tests.

T-04: Engineer bounded Series generation, queue-first recovery, per-customer ordering,
closure reconciliation, task fencing/backoff/checkpoints and actual scheduler
execution. `STATUS.md` records Preview lacking unattended cron; a declaration is
not evidence of a working 15-minute/immediate-processing service.

T-05: Design measured bounded query shapes, indexes and history/read budgets, then
validate/deploy only in a separately authorized implementation/release slice. No
index/database/configuration changes are part of documentation.

T-06: Implement durable notification attempts and staff alerts. Verify increasing
delay configuration, initial + three retry cap, provider uncertainty and SMTP
limitations without financial replay. No inbox/exactly-once delivery guarantee.

T-07: Align canonical baseline rules/permissions/flows/roadmap with the approved
extension; the remaining one-off-only/closure prose is a documentation migration,
not an outstanding business decision. Protect existing records and flexible paths.

T-08: Run authenticated mobile/accessibility/tenant/concurrency/recovery/load and
flexible regression validation; verify feature flag/rollback and scheduler/provider
readiness. Old baseline tests/source review are not evidence that new code passed.
A separate instruction to implement and a separate release authorization remain
execution gates, not new product-policy decisions.

## 8. Acceptance criteria

These acceptance requirements cite approved FWS rules and the existing BR baseline.
Current local coverage and actual executed evidence are tracked in audit §7j–7o
and the release runbook; this list does not claim end-to-end production acceptance.

- AC-01: pending enrollment reserves nothing; own/Staff permissions and tenant
  ownership follow FWS-02. Account invitations remain Owner-only.
- AC-02: Tuesday/Friday approved preferences produce only ordinary eligible dated
  Bookings; retries/revisions retain stable identities (FWS-01/08/15).
- AC-03: Slot horizon is 28 days; reservation/discovery horizon 14 days; upper
  endpoints excluded. Automatic booking at exactly 24 elapsed hours is allowed;
  just below is rejected on every attempt (FWS-03).
- AC-04: final-seat and last-session races among workers, flexible booking and
  waitlist promotion never overbook or make balance negative (FWS-04/15).
- AC-05: existing own exact-Slot Booking links with no second balance/count/ledger
  effect and unchanged provenance/funding subscription (FWS-08/18).
- AC-06: two affordable sessions across four eligible dates fund the earliest two;
  deferred dates recover after balance change without unbooking confirmed dates
  (FWS-07). No offer budget or fixed quota.
- AC-07: free/late cancellation preserves BR-05/08/11 accounting and suppresses
  automatic same-occurrence rebooking. Failure creates no suppression (FWS-09).
- AC-08: reschedule is one atomic reservation move; preserve target/history and
  original suppression. Failed target leaves all source effects intact (FWS-09/18).
- AC-09: independent fixed pause/cancel stops new generation and preserves confirmed
  Bookings. Stale worker revision cannot create post-stop effects (FWS-10/15).
- AC-10: subscription pause stops generation; resume requires active enrollment.
  Lifecycle processing needs no customer page visit (FWS-05/06).
- AC-11: valid reservations can target post-expiry sessions; after effective expiry
  no NEW reservation is allowed. Existing reservations survive (FWS-05).
- AC-12: renewal requires Owner/Staff rebind; no old-ledger transfer or suppression
  reset. Existing post-expiry Bookings retain actual funding context (FWS-06/18).
- AC-13: otherwise non-full Slot lets existing waitlist recovery run first; recovery
  failure/budget does not let automatic allocation bypass it (FWS-04).
- AC-14: recorded holiday/trainer exception skips unbooked work without session use
  or automatic makeup. Concurrent exception is detected transactionally (FWS-13).
- AC-15: inactive/foreign Member, Studio, trainer, subscription or retired Class
  cannot authorize new work; preserve historical records (FWS-01/02/05).
- AC-16: current pattern continues while request pending; Owner/Staff approval
  selects future effective date and preserves confirmed Bookings (FWS-11).
- AC-17: automatic overlap rejected, adjacency allowed; a later flexible overlap
  retains current behavior rather than a new hidden rejection (FWS-12).
- AC-18: crash before/after financial commit or lease replacement causes at most one
  financial effect; stale worker cannot settle a newer generation (FWS-15).
- AC-19: no backfill of past/<24-hour automatic work or fabricated no-shows;
  enumeration watermark cannot hide deferred work (FWS-03/15).
- AC-20: inclusive dates, month/year/DST boundaries, same-day sessions and Staff
  review of nonexistent/ambiguous times; no guessed/overnight occurrence (FWS-03).
- AC-21: browser/worker requests cannot use foreign Studio/customer/Slot/task/cursor
  context; no new browser Firestore access (FWS-02/15).
- AC-22: UI distinguishes preferences, confirmed Bookings, offers and exceptions;
  touch/focus/loading/error/partial-result behavior meets UI standards (FWS-16).
- AC-23: same-day same-Class other times rank first; all alternatives show date,
  Class, trainer, time and advisory capacity without altering Friday (FWS-17).
- AC-24: list/refresh/select/abandon creates no hold, Booking or ledger movement;
  only explicit confirmation creates an alternative (FWS-17).
- AC-25: target Booking and original fulfillment link commit together using normal
  accounting; original full Slot is not financially changed (FWS-17/18).
- AC-26: same confirmation replay has one effect; changed target/consent conflicts;
  two tabs cannot resolve one occurrence to two alternatives (FWS-15/17/20).
- AC-27: concurrent existing/flexible/promoted target Booking never gets another
  reservation; preserve one-Booking/one-occurrence attribution (FWS-08/17).
- AC-28: target fills/starts or eligibility/balance changes before acceptance:
  no new financial effect, truthful failure and fresh explicit choice (FWS-17).
- AC-29: original seat reopening, revision, balance change, offer expiry or recovery
  cannot clear the full-result automatic block (FWS-14/17).
- AC-30: no results and lookup error differ; in-app-only Refresh while valid, no
  queue join/Booking/outbound no-results message (FWS-16/17).
- AC-31: acceptance at/after min(fullAt+24h, originalStart) fails; refresh cannot
  extend it. Relevant changes close affected offers; unrelated ones preserve them.
  No exact physical-commit-time claim (FWS-14/17).
- AC-32: cross-Studio target/foreign occurrence rejected; client availability and
  candidate identity cannot authorize a reservation (FWS-02/17).
- AC-33: two occurrences racing to adopt one existing Booking cannot both fulfill
  from it; same-occurrence replay is idempotent (FWS-08/17).
- AC-34: Friday planned Slot is excluded from Tuesday alternatives before Friday
  Booking/occurrence materialization; recheck approved pattern at acceptance.
  No flexible restriction or seat hold is introduced (FWS-17).
- AC-35: manual original Booking fulfills unresolved occurrence/closes offer once;
  already-resolved fulfillment is not overwritten and normal flexible eligibility
  is preserved (FWS-08/18).
- AC-36: consented withdrawal + alternative are atomic; no consent retains entry.
  Original promotion winning first fulfills unresolved occurrence/closes its open
  offer; stale alternative cannot book. Promotion after a retained-entry alternative
  is independent, never a second fulfillment. No silent promoted cancellation
  or recurring 24-hour cutoff imposed on queue promotion (FWS-20).
- AC-37: closed offer/stopped generation cannot erase valid fulfillment. Reschedule
  keeps reservation/target history; replay cannot resurrect cancellation (FWS-18).
- AC-38: Series edit leaves materialized Slots untouched. Explicit Owner/Staff
  change preview enforces effective dates/capacity, no silent Booking movement,
  explicit reconciliation and audit; no duplicate dated Slot (FWS-19).
- AC-39: routine messages are in-app. Booked studio cancellation creates email PLUS
  in-app intent; failed email gets at most three retries after initial send with
  increasing delays, Staff failure visibility/alerts and no financial reversal.
  Provider uncertainty is not reported as proven inbox delivery (FWS-16).
- AC-40: studio closure blocks booking/promotion, resolves each reservation once,
  voids without penalties, restores to original valid subscription, keeps paused
  balance unbookable and preserves expiry without compensation. Crash/replay and
  concurrent customer/subscription actions cannot double-release (FWS-13/18).

## 9. Documentation audit and execution gate

Consistency audit completed 2026-11-23: 22 unique approved decisions, 20 unique
extension rules and 40 unique acceptance criteria; decision/rule references and
Markdown fence structure checked. Cross-document review reconciled the inclusive
24-hour automatic boundary, unchanged ordinary promotion cutoff, full-result
suppression versus explicit/manual promotion fulfillment, consent races, original
subscription restoration, independent state axes, offer expiry/relevant changes
and the initial-send-plus-three-retries limit. No remaining policy contradiction
was identified within these four documents. Baseline-document alignment remains
T-07; source correctness and runtime readiness remain T-01–08, not proven results.

All D-FWS-01–22 policies are approved. There are NO unresolved business approvals
in this package. Schema/queries/delay values/monitoring and T-01–08 remain technical
work, not policy uncertainty. The documentation update does not prove any future
transaction, scheduler or email integration works. No application tests/lint/build
are run for these Markdown-only edits. Stop here and await an implementation
instruction; database/configuration/index/deployment work needs its own execution
scope and release validation.
