# Fixed Weekly Schedule business rules

Status: APPROVED BUSINESS POLICY — product owner, 2026-11-23.
This policy approval did not itself authorize implementation. Separately authorized
local implementation is tracked in `IMPLEMENTATION_PLAN.md` and audit §7j–7o;
release gates remain in `FIXED_SCHEDULE_RELEASE_RUNBOOK.md`.

## Authority and boundaries

This file owns the Fixed Schedule extension rules. `FIXED_SCHEDULE_DECISIONS.md`
records all D-FWS-01–22 approvals; the specification and plan cite the FWS rules
instead of introducing competing policy. Existing `BUSINESS_RULES.md` owns shared
BR rules. The approved extension supersedes its historical one-off-only scope and
booked-closure restriction for the approved extension. Canonical-document alignment
and implementation evidence are technical work, not a request to reapprove policy.

All customer-facing language says sessions. Persisted credit identifiers/ledger
semantics remain compatible. Existing flexible booking remains available and keeps
its eligibility, cutoff, cancellation, rescheduling and accounting behavior.

## FWS-01 — One scheduling and accounting architecture

Decisions: D-FWS-01/05. Baseline: BR-01–04/07–11/17–21.
Weekly Series → Dated Slot → Occurrence → ordinary Booking. There is no recurring
wallet, second capacity counter or separate attendance/Incident lifecycle. Only
confirmed dated Bookings reserve actual capacity and sessions. Weekly preferences
are not guaranteed permanent seats. Existing confirmed Bookings are never displaced.
Series draft/active/paused/retired states govern NEW materialization; pausing or
retiring a template does not silently alter existing dated Slots/Bookings.

## FWS-02 — Authorization

Decision: D-FWS-02. Baseline: BR-18–21 and ROLES_PERMISSIONS.
Owner/Staff manage and approve schedules in their verified Studio. Customers request
changes and manage their own fixed pause/cancellation. Account invitations remain
Owner-only. Trainer/platform authority alone does not authorize studio allocations.
System workers have a distinct trusted boundary and recheck current tenant,
Membership/customer role, ownership and eligibility; never fabricate a Principal.
No browser-provided Studio ID establishes authority.

## FWS-03 — Horizons, dates and automatic notice

Decisions: D-FWS-03/04/18. Baseline: BR-02/05/16.
Materialize Slots through 28 Studio-calendar days ahead; recurring reservation and
alternative discovery horizon is 14 Studio-calendar days. Upper endpoints are
exclusive: `start < addCalendarDays(runNow, horizonDays, studioTimezone)`.
Selected schedule/Series start date is inclusive at Studio midnight; selected end
date is inclusive via the next Studio midnight as an exclusive bound.

Unattended new reservations require `slot.startsAt - trustedCheckNow >= 24 hours`.
Equality is allowed. Recheck on each transaction attempt, including catch-up after
balance/resume/outage. Explicit alternative confirmation, flexible booking and
ordinary waitlist promotion retain normal rules, not this new automatic cutoff.
No past bookings or automatic makeup. Existing two-hour cancellation stays BR-05.
Same-day sessions only, no overnight recurring sessions in MVP. Staff reviews
ambiguous/nonexistent wall times; never guess/shift a date. Preserve stored instants.

## FWS-04 — Capacity and waitlist precedence

Decisions: D-FWS-05/06. Baseline: BR-01–03/12–14.
Equal fixed/flexible allocation priority, no fixed quota or privileged lane.
All writers use the same Slot confirmed count and transactionally checked balance.
Existing waitlist recovery is processed first on otherwise non-full Slots before
NEW automatic fixed allocation. Automatic work defers while relevant queue recovery
is outstanding; do not simply call recovery and ignore its failure/budget limit.
This scoped coordination does not introduce a new flexible-booking queue check or
promise universal FIFO across manual writers.

For a genuinely full, unfulfilled original Slot, atomically block automatic original
generation and open an alternative offer (FWS-17). Recognize an existing own
confirmed original Booking first: a full count does not invalidate it. Never
retry a recorded-full original merely because a seat opens. No automatic waitlist
join, alternative choice or displacement. Technical retries before a full-result
commit must re-read authoritative state rather than invent a completed result.

## FWS-05 — Subscription eligibility and expiry

Decision: D-FWS-07. Baseline: BR-02/09/11/21.
Recheck active Studio/Membership/customer role, owned subscription, effective
expiry and usable sessions for every NEW reservation. Eligibility is at reservation
time: a valid reservation may cover a session after subscription expiry. Stop new
reservations after effective expiry; confirmed reservations remain valid under
BR-11. An optional schedule end date is independent of subscription expiry.
Linking an existing valid confirmed Booking is not another reservation and retains
its actual funding subscription; never transfer it to a renewal ledger.

## FWS-06 — Subscription pause, resume and renewal

Decision: D-FWS-08. Baseline: BR-09–11.
Subscription pause blocks new generation and preserves existing Bookings. Its
allowance, validity extension and balance treatment remain BR-10. Subscription
resumption permits generation only when the fixed schedule is independently active
and otherwise eligible. Reconcile due lifecycle state without requiring a page visit.
Renewal creates a new subscription; Owner/Staff must approve rebinding. Preserve
preferences/history but do not automatically restart cancelled enrollment, transfer
sessions or generate makeup dates. Fixed pause neither uses subscription pause
allowance nor extends its expiry.

## FWS-07 — Earliest affordable occurrences

Decision: D-FWS-09. Baseline: BR-03/09/11/20.
Process eligible candidates by Slot start, then stable Series ID and occurrence ID.
Reserve earliest affordable occurrences; report partial results. Missing/full/
suppressed/skipped candidates spend nothing and do not stop other eligible dates.
Reconsider unresolved eligible work after balance changes and bounded sweeps, but
never cancel confirmed Bookings to fund an earlier unresolved occurrence.
No negative balance, future-renewal spending or offer-time earmark. Friday's pattern
and confirmed Booking stay unchanged; unreserved balance is shared and cannot be
promised independently to Tuesday and Friday. Preserve confirmed allocations when
other work becomes affordable later.

## FWS-08 — One schedule and existing/manual fulfillment

Decisions: D-FWS-10/21. Baseline: BR-02/04/20.
One fixed schedule per customer, with multiple weekly selections; no duplicate
lines. A confirmed exact-Slot Booking can fulfill an unresolved occurrence with
no extra ledger/capacity effect, retaining provenance and actual subscription.
Manual original-Slot booking satisfies unresolved fulfillment and closes its open
offer in the SAME source transaction. If already fulfilled, never overwrite that
fulfillment or add a new flexible-booking rejection. Preserve historical offer
expiry/closure without reopening generation. Stable identities span revisions,
renewal and retries; display-name/time resemblance is not identity.

## FWS-09 — Individual cancellation, skip and reschedule

Decision: D-FWS-11. Baseline: BR-03–08/11/13.
Successful cancellation, explicit skip or reschedule-away permanently blocks
automatic rebooking for that occurrence. Failed source operations create no
suppression. A booked occurrence uses normal cancellation, not a free skip bypass.
An unbooked skip moves no sessions. Preserve explicit flexible manual rebooking.
Rescheduling uses the existing reservation MOVE; retain the current target and
history separately from the generation block. No second reservation/deduction.
Suppression survives revisions/renewal/recovery; no automatic unsuppress.

## FWS-10 — Independent enrollment lifecycle

Decisions: D-FWS-02/08/12. Baseline: BR-10/11/21.
Enrollment states: pending → active on Owner/Staff approval; pending → cancelled
on rejection/withdrawal; active ↔ paused through own/Owner/Staff actions and fresh
eligibility; active/paused → cancelled on explicit cancellation; active/paused →
expired at schedule end or bound subscription inactivity. Record distinct reasons.
Expired/cancelled-term restart requires a new request/revision and approval; renewal
binding is explicit. Preserve occurrence/Booking/ledger history.

Fixed pause/cancel stops future generation, not existing Bookings. Users may manage
those normally. Fixed and subscription pauses remain independent. Studio/Membership
inactivity blocks new work without deleting history. A Booking committed before a
pause wins remains valid; stale-generation transactions must recheck state.

## FWS-11 — Approved pattern changes

Decision: D-FWS-13.
Customer requests require Owner/Staff approval. Pending requests reserve nothing
and leave the current pattern operating unless separately paused. Staff selects a
future Studio-local effective date. Approval records a revision and audit; stale
base revisions cannot overwrite newer approved changes. Already-confirmed Bookings
remain unchanged. Only affected offers invalidate; unrelated revisions do not.
Series edits cannot silently propagate to materialized Slots (FWS-19).

## FWS-12 — Automatic customer overlap protection

Decision: D-FWS-14. Baseline: BR-01/15.
Automatic fixed reservations cannot overlap existing confirmed customer Bookings
on other Slots. Exact adjacency is allowed. Use the shared transactional conflict
protocol, not an outside-transaction preview. Flexible behavior remains unchanged:
a later manual Booking may still overlap; do not advertise universal rejection.
Existing trainer overlap protections also apply to all new Slot placements.

## FWS-13 — Exceptions and booked studio closure

Decisions: D-FWS-15/16/18. Baseline: BR-01/03/07–11/15–17.
Staff explicitly records holidays/trainer exceptions. Unbooked occurrences are
skipped without deductions, automatic substitution or makeup. Ambiguous/nonexistent
local times are flagged for Staff review instead of silently materialized.

Owner/Staff may cancel booked Slots with recoverable reconciliation. First block
NEW bookings/promotions and competing normal mutations of affected still-confirmed
Bookings. Then resolve each affected reservation exactly once, cancel/void its
Booking without customer late/no-show penalty, and reconcile capacity/history.
Close the cancelled Slot's waitlist without promotion. Preserve earlier terminal
history; previously completed attendance/cancellation is not silently reversed.

Restore to the ORIGINAL valid subscription. For a paused subscription restore its
balance but keep it unbookable until resumption. When effective expiry has passed,
retain expiry treatment: no usable restoration, transfer, reactivation, extension
or automatic compensation. Recheck current authoritative lifecycle at financial
resolution, not stale preview data. No normal closure replay repeats a release.
Required email plus in-app notice follows FWS-16; message failure never reverses
cancellation. Never implement booked closure as an unbounded loop of unsafe writes.

## FWS-14 — Three independent state axes

Decisions: D-FWS-06/11/12/19/21.
Persist independent generation disposition/reason plus original-generation block;
offer status/deadline/dependencies; and current Booking fulfillment/history.
Booking retains the only attendance/accounting lifecycle. An expired offer is not
an expired Booking. `alternative_required` is a derived presentation label.

Full original result stops automatic retry and opens an unfulfilled offer. Explicit
alternative confirmation accepts that offer and attaches ordinary fulfillment.
Manual original booking OR normal original waitlist promotion can fulfill an
unresolved occurrence, close an open offer, and preserve Booking provenance.
If fulfillment already exists, neither replaces it or counts it twice. Retained
original waitlist promotion after alternative fulfillment remains an independent
ordinary Booking under the customer's retained entry; explain that possibility.

Offer deadline is min(immutable full-result time + 24 elapsed hours, original Slot
start). Trusted transactional acceptance must be BEFORE it; equality fails. Recheck
on every attempt, without claiming exact physical-commit-time enforcement. Fixed
pause/cancel closes unresolved offers; relevant changes close affected offers.
Unrelated revisions do not. Refresh/resume never extends/reopens closed offers.
Cancellation/rescheduling preserves accepted receipts/history and original blocks.

## FWS-15 — Atomicity, authorization and durable processing

Decisions: D-FWS-01/03/06/09/14/16. Baseline: BR-17–21.
Booking, reservation, capacity/balance, occurrence fulfillment and source audit
commit together. Per-customer/Slot duplicate, occurrence-choice and Booking-
attribution guards address distinct races. Idempotency binds operation to its
intent/target; retries after cancellation return history instead of resurrection.
All affected writers participate in the required conflict protocol.

Use durable tasks with lease tokens/generations, per-attempt fencing, bounded
work, checkpoints and backoff. Recurring cadence is 15 minutes plus immediate
relevant-change work. Business outcomes are not tight-loop infrastructure retries.
Watermarks cannot hide deferred work. External calls never run in transaction
callbacks. Derive worker scope from trusted task paths, not browser IDs. Financial
source success is durable even when follow-up recovery/delivery fails.

## FWS-16 — Notifications

The later approved WhatsApp extension is governed separately by BR-22. Its
purpose-specific controls and permission extend the historical MVP channel
boundary below without changing these required in-app/email effects.

Decisions: D-FWS-17/20.
Routine booking/alternative-offer/no-results messages are in-app for MVP. Booked
studio cancellation requires affected-customer email AND in-app notice. Persist
durable deduplicated notification intent with the closure source; submit externally
after commit. Email failure NEVER reverses cancellation or repeats accounting.
Retry failed email at most three times AFTER the initial send, with increasing
delays. Staff sees failure states and is alerted. Track uncertain provider results
honestly; SMTP acceptance does not prove inbox receipt or exactly-once delivery.
Exact delay values/provider reconciliation/monitoring wiring are technical work,
not unapproved business policy. No routine email, WhatsApp/push, extra recipients,
new compensation or guaranteed delivery SLA is authorized.

## FWS-17 — Customer-confirmed alternatives

Decisions: D-FWS-06/19/20/21.
A full original Slot never triggers an automatically selected alternative. Show
eligible available published future Slots in the same Studio, prioritizing same
Studio day AND same Class ID at another time, then other suitable sessions.
Exclude the original full Slot and Slots of OTHER planned occurrences in the same
effective approved schedule, even before materialization. Recheck exclusion at
confirmation. Exclusion holds no capacity and does not restrict flexible booking.

Show date, Class, trainer, time, timezone and advisory availability. Listing,
refreshing and initial selection create no Booking, seat hold or ledger movement.
Require explicit final customer confirmation. No selection means no alternative
Booking. Use normal subscription/capacity/start/cancellation/reschedule/attendance/
Incident/ledger rules, not unattended 24-hour notice. No automatic waitlist join.

Create or link the ordinary target Booking atomically with accepted occurrence
fulfillment. A previously confirmed eligible unassigned target Booking is linked
with no second reservation and unchanged source. Never let one Booking fulfill
two occurrences. Different-target confirmation races share the occurrence guard;
separate-occurrence adoption races share the target attribution guard. Failed
eligibility/capacity checks leave no financial effect and require another explicit
choice; never silently select a different target or retry the original.

Retain original occurrence/Slot/Series/date, target Slot/Booking, accepted intent,
actor/time and lineage. Friday's pattern/confirmed Booking stays unchanged. Offer
expiry, revisions, reopened seats and balance changes never clear the original
block. Lookup failures differ from no suitable results. No-results is in-app only,
with non-reserving Refresh while valid; otherwise show ordinary flexible booking.

## FWS-18 — Central accounting and fulfillment history

Decisions: D-FWS-01/07–12/21.
New reservation, reservation movement, release/expiry and consumption remain in
the existing accounting services. No occurrence-owned wallet or second paid unit.
An occurrence can have stopped generation, a closed offer and valid fulfillment
simultaneously. Maintain current Booking and immutable reschedule/cancellation
lineage. Never deduct again to link a manual/promoted/existing Booking. Preserve
its actual subscription even after schedule renewal rebinding.

## FWS-19 — Explicit materialized Slot change workflow

Decisions: D-FWS-13/22.
Owner/Staff performs an explicit dated operational workflow, separate from Series
editing. Assess affected Slots, Bookings, waitlists, offers, trainer/capacity and
effective dates; require explicit confirmation, reconciliation and audit history.
No silent Booking movement or historical rewrite. Changes affecting booked
experience use explicit cancellation/replacement reconciliation and normal
accounting rather than patching booked times. Protect capacity/trainer conflicts
and dated identities. A template revision alone never modifies existing Slots,
duplicates Series/date identity or recreates a cancelled occurrence.

## FWS-20 — Waitlist consent and promotion race

Decision: D-FWS-06. Baseline: BR-12–14.
Offer unchecked optional withdrawal of the customer's original active entry.
Bind explicit consent to that entry/cycle and confirmation intent. With consent,
withdrawal and accepted alternative Booking/linkage commit atomically. Without
consent retain it; warn that normal later promotion may reserve another session.
No display-time effects and no silent cancellation of a promoted Booking.

Normal original promotion participates in the occurrence guard. If it wins while
the occurrence is unresolved, attach its Booking and close any open offer;
subsequent stale alternative confirmation must not book another target. If the
alternative wins first with consent, the entry is withdrawn and cannot promote.
If it wins without consent, a later valid queue promotion is independent and must
not overwrite existing fulfillment. Preserve expired-offer history and the original
automatic-generation block. Do not impose recurring notice/overlap restrictions
on ordinary waitlist promotion or change existing flexible eligibility.
