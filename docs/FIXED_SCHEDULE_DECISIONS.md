# Fixed Weekly Schedule decision register

Status: ALL BUSINESS DECISIONS APPROVED — D-FWS-01 through D-FWS-22.
Approved by: product owner, explicit instructions in this chat, 2026-11-23.
This approval record originally authorized documentation only. Subsequent
separate local implementation authorizations and evidence are recorded in
`IMPLEMENTATION_PLAN.md` and audit §7j–7o. This register does not authorize
deployment or production generation; no D-FWS policy is changed by that work.

## Authority and approval history

These four documents are the authoritative Fixed Weekly Schedule package:
`FIXED_SCHEDULE_DECISIONS.md` records approvals; `FIXED_SCHEDULE_BUSINESS_RULES.md`
owns extension rules; `FIXED_SCHEDULE_SPECIFICATION.md` describes realization and
acceptance criteria; `IMPLEMENTATION_PLAN.md` sequences delivery and technical gates.
Existing `BUSINESS_RULES.md` remains the baseline for shared Booking, accounting,
attendance, cancellation, waitlist and tenant rules. Cite its BR IDs instead of
creating a second accounting policy. For this approved extension, the older
one-off-only exclusion and unresolved booked-closure restriction are superseded
by D-FWS-01/16/22. Their documentation alignment is a later implementation task,
not an unresolved product approval or a change to current runtime behavior.

Earlier approvals remain intact: customer-confirmed alternatives, immutable
original-generation suppression, no suggestion-time holds, 24-hour offer lifetime
capped at original start, exclusive fulfillment, relevant-only invalidation and
unchanged flexible booking. This final approval supersedes all earlier pending
statuses and unselected alternatives in this package. No additional business
policy is inferred from a technical design choice.

Reviewed source baseline: `lib/bookings.ts`, `booking-logic.ts`, `schedule.ts`,
`schedule-time.ts`, `entitlements.ts`, `subscription-lifecycle-logic.ts`,
`attendance.ts`, `incidents.ts`, `waitlist.ts`, `waitlist-recovery.ts`,
`waitlist-recovery-tasks.ts`, authorization/validation/action/page boundaries,
Firestore rules/index declarations, worker route and existing product documents.
This is source/document review, not live database/deployment validation or a test run.

## Approved decisions

### D-FWS-01 — Weekly Series and recurring allocations

Status: APPROVED. References: FWS-01.
Introduce Weekly Series and recurring allocations alongside flexible booking.
Use Weekly Series → Dated Slot → Occurrence → ordinary Booking, within the existing
application and centralized accounting. Supersedes the prior one-off-only scope
exclusion for this feature, without migrating or changing existing one-off Slots.

### D-FWS-02 — Authority

Status: APPROVED. References: FWS-02/10.
Owner/Staff manage and approve schedules. Customers request changes and manage
their own pause/cancellation. Account invitations remain Owner-only. Existing
Trainer and platform authority do not independently grant studio allocation rights.

### D-FWS-03 — Horizons and processing

Status: APPROVED. References: FWS-03/15.
Generate Slots 28 studio-calendar days ahead and recurring reservations 14 days
ahead. Worker runs every 15 minutes, with durable immediate processing after
relevant changes. Preserve the documented exclusive upper horizon endpoint.
This approves cadence and bounds, not a hosting capability or a delivery-time SLA.

### D-FWS-04 — Unattended automatic booking notice

Status: APPROVED. References: FWS-03.
Allow exactly 24 hours: `slot.startsAt - trustedCheckNow >= 24 elapsed hours`.
Recheck each transaction attempt. Applies to unattended recurring generation,
including resume, balance-change and outage catch-up. Does not add a cutoff to
flexible booking, explicit alternative confirmation or existing waitlist promotion.
The normal two-hour cancellation policy remains unchanged.

### D-FWS-05 — Preference meaning and equal priority

Status: APPROVED. References: FWS-04.
Weekly preferences are not guaranteed permanent seats. Fixed and flexible bookings
have equal allocation priority, with no fixed priority or separate quota. Only
ordinary confirmed Bookings hold capacity; existing Bookings are never displaced.
D-FWS-06's existing-waitlist recovery is a specific coordination rule, not a
fixed-booking priority lane or a universal FIFO guarantee across manual writers.

### D-FWS-06 — Full Slots, waitlists and alternatives

Status: APPROVED. References: FWS-04/14/17/20.
Existing waitlist recovery operates first on otherwise non-full Slots before
new automatic fixed allocation. A full original occurrence offers alternatives;
do not automatically retry that original allocation, book an alternative, join
a waitlist or change future weekly selections. No suggestion-time session/seat hold.

An existing original-Slot waitlist promotion can fulfill an unresolved occurrence,
close its open alternative offer and retain the normal promoted Booking provenance.
This is normal promotion of an explicit entry, not recurring original retry.
If the occurrence already has fulfillment, do not replace it or count it twice.

Alternative confirmation offers optional original-entry withdrawal with explicit,
unchecked customer consent. Consent binds the entry/cycle and accepted intent;
withdrawal and alternative resolution are atomic. Without consent preserve the
entry and explain that later normal promotion may create another independent
Booking/session reservation. If promotion wins first, satisfy the unresolved
occurrence and reject stale alternative acceptance without cancelling promotion.
No global flexible-booking or waitlist eligibility change is authorized.

### D-FWS-07 — Subscription expiry

Status: APPROVED. References: FWS-05.
A reservation made during subscription eligibility may cover a session after
expiry. Stop NEW reservations after effective expiry and preserve existing valid
confirmed Bookings. No extra session-date-before-expiry restriction is introduced.

### D-FWS-08 — Subscription pause, resume and renewal

Status: APPROVED. References: FWS-06.
Subscription pause stops new recurring generation. Resume generation only when
the fixed schedule is independently active and otherwise eligible. Renewal needs
Owner/Staff approval to rebind the new subscription; retain old reservation/ledger
ownership and history. No automatic restart of cancelled schedules or makeup dates.

### D-FWS-09 — Insufficient balance

Status: APPROVED. References: FWS-07.
Reserve earliest affordable occurrences, reconsider unresolved eligible work after
balance changes and never cancel a confirmed Booking to fund another occurrence.
Offers hold no balance or priority. Other occurrences retain their pattern and
confirmed Bookings; available balance is still shared, not a budget per weekday.

### D-FWS-10 — One multi-line schedule and existing Bookings

Status: APPROVED. References: FWS-08/18.
One fixed schedule per customer, containing multiple weekly selections. A confirmed
exact-Slot Booking can fulfill an occurrence without another reservation or source
rewrite, subject to D-FWS-21. Manual booking of the original Slot fulfills its
unresolved occurrence and closes its offer atomically. Do not overwrite an already
resolved occurrence or add a rejection to ordinary flexible booking.

### D-FWS-11 — Permanent automatic suppression

Status: APPROVED. References: FWS-09/18.
Cancellation, skip or reschedule-away permanently suppresses automatic rebooking
for that occurrence. Preserve explicit flexible booking. Suppression survives
retry/revision/renewal and is independent of fulfillment history. Rescheduling
uses the normal reservation move and retains the target Booking/history.

### D-FWS-12 — Fixed-schedule pause and cancellation

Status: APPROVED. References: FWS-10.
Pause/cancel stops future generation, preserving confirmed Bookings under normal
Booking rules. Fixed-schedule pause and subscription pause are independent. No
implicit bulk cancellation, session movement or subscription-validity extension.

### D-FWS-13 — Customer changes

Status: APPROVED. References: FWS-11/19.
Owner/Staff approval is required. Existing approved pattern continues while a
request awaits decision. Staff selects a future studio-local effective date.
Confirmed Bookings remain unchanged. Only relevant configuration changes invalidate
affected offers; unrelated revisions do not. Materialized changes use D-FWS-22.

### D-FWS-14 — Customer overlap

Status: APPROVED. References: FWS-12/15.
Prevent overlaps introduced by automatic fixed bookings; allow back-to-back
sessions. Preserve flexible booking behavior. This is not a universal prohibition
of overlapping manual bookings, nor a new manual alternative-confirmation cutoff.

### D-FWS-15 — Holiday and trainer exceptions

Status: APPROVED. References: FWS-13.
Staff explicitly records holiday/trainer exceptions. Skip affected unbooked
occurrences without deductions, automatic substitutions or makeup sessions.
Already-booked closures follow D-FWS-16 instead of silently skipping attendance.

### D-FWS-16 — Studio cancellation of booked Slots

Status: APPROVED. References: FWS-13/15/18.
Owner/Staff may cancel booked Slots using recoverable reconciliation. Block new
bookings/promotions, cancel affected confirmed Bookings without customer penalties,
and restore reservations to the ORIGINAL valid subscription. A paused subscription
retains restored balance as unavailable until resumption. Preserve existing expiry
treatment after expiry; no automatic compensation, transfer or reactivation.
Close the cancelled Slot's waitlist without promotion. Preserve terminal history;
do not retroactively reverse earlier completed attendance/cancellation through
this normal future-session closure flow. Required notifications follow D-FWS-17.

### D-FWS-17 — Notifications and failed email

Status: APPROVED. References: FWS-16.
Routine booking/alternative-offer messages remain in-app. Studio cancellation of
an already-booked session requires affected-customer email AND in-app notice.
Retry a failed email up to THREE times with increasing delays: one initial send
plus at most three retries, not three additional financial operations. Staff can
see failures and is alerted to them. Email failure never reverses cancellation.

Persist durable intent, dedupe by event/Booking/recipient/channel, expose delivery
state and recover interrupted attempts. Exact increasing delay values, monitoring
wiring and provider uncertainty handling are technical design/verification work,
not pending business approval. No new delivery SLA, guaranteed inbox receipt,
routine booking email, WhatsApp/push or compensation policy is introduced.
D-FWS-20's no-results notification policy remains in-app only.

### D-FWS-18 — Studio calendar semantics

Status: APPROVED. References: FWS-03/13/19.
Inclusive selected start/end dates, same-day sessions and no overnight recurring
sessions in MVP. Use the Studio IANA timezone. Nonexistent/ambiguous local times
require Staff review; do not silently shift wall times or choose an arbitrary
offset. Automatic generation cannot create an invalid/guessed occurrence.
Stored instants retain their historical meaning under BR-16.

### D-FWS-19 — Alternative lifetime and acceptance

Status: APPROVED, earlier approval preserved with the expressly approved refinements.
References: FWS-14/17/18.
Deadline is `min(immutableFullOutcomeAt + 24 elapsed hours, originalSlotStartsAt)`.
A trusted transactional acceptance check must be strictly before it; equality
is expired. Recheck each attempt. Do not claim exact physical-commit-time
enforcement from a local clock. Record actual commit timestamps for audit.
Refresh never resets/extends the deadline. Use the 14-day rolling discovery
horizon approved in D-FWS-03. Fixed-schedule pause/cancel closes unresolved offers;
relevant configuration changes close affected offers, unrelated revisions do not.
Resume never reopens a legitimately closed/expired offer. Preserve committed
Bookings, original-generation blocks and ordinary flexible booking.

### D-FWS-20 — No suitable alternatives

Status: APPROVED, unchanged. References: FWS-16/17.
In-app no-results state and non-reserving Refresh while valid; no outbound
customer/staff message for this result. Distinguish lookup error from no results.
No automatic Booking, original retry or waitlist entry. After offer expiry/closure,
show status and the ordinary flexible booking path.

### D-FWS-21 — Exclusive fulfillment and planned-occurrence exclusion

Status: APPROVED, earlier approval and extension preserved. References: FWS-08/17/18.
Do not reuse a Booking already attributed to another occurrence. Exclude alternative
Slots belonging to other planned occurrences in the SAME effective approved weekly
schedule, even before Booking/occurrence materialization. Recheck on confirmation.
No many-to-one fulfillment, duplicate deduction or Friday-pattern mutation.
An existing unassigned confirmed target Booking can be linked without another
Booking/accounting effect, preserving provenance. Same-occurrence replay is
idempotent. Exclusion is a suitability rule, not a hold or a flexible restriction.

### D-FWS-22 — Materialized Slot changes

Status: APPROVED. References: FWS-11/19.
Owner/Staff use an explicit materialized Slot change workflow with impact
assessment, effective dates, capacity protection, cancellation/replacement
reconciliation where applicable and immutable audit history. No silent movement
of Bookings or template propagation to already-created Slots. A Series revision
cannot duplicate/recreate a dated Slot or rewrite historical reservations.
Normal Booking lifecycle/accounting and existing trainer/time protections remain.

## Approval and supersession record

All D-FWS-01–22 business policies are approved. No prior pending recommendation or
unselected alternative remains an approval gate. Earlier two-hour unattended
notice, exact physical-commit deadline wording, global-revision offer invalidation,
full-occurrence automatic retry and many-to-one fulfillment are superseded or
excluded. Centralized accounting, independent generation/offer/fulfillment state,
idempotency, tenant authorization and flexible compatibility remain mandatory.

Implementation remains stopped for this documentation-only task. Technical barriers
are listed separately in the specification/plan: shared service correctness,
concurrency/recovery verification, query/index design, functioning scheduler,
notification delivery integration and release validation. Do not describe those
as unapproved business policy or claim they have been implemented/tested here.
