# Business rules

### BR-26 — Studio commercial capacity

Starter, Growth and Pro are platform commercial templates, separate from the
customer credit Plans under BR-09. Super Admin explicitly assigns a versioned
template snapshot and per-studio overrides. Editing a template never changes an
assigned studio. Commercial mutations are trusted, idempotent and audited under
BR-17–20; Owners have read-only access to their studio's commercial information.

Owner usage indicators are normal below 80%, approaching capacity from exactly
80% to below 100%, and limit reached at or above exactly 100%. Compare exact
usage before rounding. Unknown limits and pending booking migration never imply
zero capacity or a complete booking total. At a reached customer, trainer or
monthly booking limit, use the same message: "You've reached your studio's
current plan capacity. Please contact PROSPERA to request additional capacity."
An optional configured contact destination may be shown; it grants no payment,
automatic upgrade or self-service upgrade capability.

Count active customer/trainer Memberships independently by role; pending
invitations and inactive Memberships do not contribute. A dual-role Membership
uses one slot in each resource. Later enforcement checks positive usage deltas
transactionally; existing over-limit Memberships are preserved.

For usage visibility, below 80% is Normal, 80% to below 100% is Approaching limit,
and 100% or above is Limit reached. Explicit zero capacity is reached even at zero
usage; missing limits and pending historical usage are shown as unconfigured or
unavailable, never interpreted as zero or unlimited. Indicators are informational
while commercial enforcement is disabled.

Monthly booking usage counts each reservation lineage once in its original
confirmation month and recorded Studio timezone, using trusted server time.
Attendance and no-show remain counted. Both free and late cancellation release
that original month's unit exactly once. MOVE preserves attribution without an
additional unit; a subsequent independent booking is a new unit. Commercial
accounting never changes BR-03 credit effects or BR-08 Incident behavior.

Ambiguous historical attribution leaves the Studio `pending_migration`; do not
estimate or publish partial monthly totals. Existing behavior continues until
accurate migration and explicit enforcement approval. Phase 1 may store draft
templates and assignments with unknown (`null`) limits. Onboarding remains
available with enforcement disabled until the actual commercial numbers are
approved. No implicit zero/unlimited defaults, billing, module gates or
self-service upgrades are introduced. Initial rollout is per-studio; platform
aggregation is deferred.

This is the authoritative home for Studio Calendar operational rules. `FLOWS.md`,
`UI.md`, and implementation tickets must reference rule IDs here rather than
restate or alter them. A rule marked **approval required** has no implementation
behaviour until it is decided in `DECISIONS.md`.

## Shared definitions

### BR-24 — Studio enquiry capture from Meta forms

Owner and Staff may view Meta lead-form enquiries only in their verified active
Studio. Customer, Trainer and platform authority alone grant no access. The
platform operator maps each Meta Page to exactly one Studio and explicitly
allowlists its forms. A signed, authorized Meta notification may create an
Enquiry only for that mapped active Studio. Repeated delivery of the same
Page/lead identity creates at most one Enquiry and one matching audit event,
committed together under BR-17 and BR-20. Initial status is `new`; missing contact
details remain explicitly unavailable. Submitted form answers and source identity
are preserved without creating a User, Membership, Booking or Subscription.
A form submission alone does not establish WhatsApp consent and triggers no
message. Automatic messaging and sales-stage transitions are deferred to their
own approved slices. Normal reads follow BR-18 and BR-21; webhook ownership is
derived from app signature and trusted Page/form configuration, never browser
studio context. Failed retrieval/persistence must remain retryable.

- **Studio time** is the studio's stored IANA timezone. Slot start, cutoffs,
  daily schedule, and policy periods are evaluated in studio time; stored
  timestamps remain unambiguous instants.
- A **class** is the reusable offering/template. A **slot** is a dated,
  scheduled occurrence that customers can book.
- A **credit** is one eligible entitlement to attend a slot. In V1, a fixed
  credit from an active Subscription is eligible for every published, bookable
  Slot in that verified studio; class-specific eligibility is out of scope.
- A **business event** is a state-changing action; it has a matching immutable
  audit event (BR-17).

## Class, slot, and capacity

### BR-01 — Slot lifecycle and capacity

A slot is draft, published, cancelled, or completed. Only a published slot in
the future may be booked or joined for its waitlist. Every slot has a positive
integer capacity. Confirmed bookings consume capacity; cancelled, late-cancelled
and no-show bookings do not. Capacity cannot be lowered below the number of
confirmed bookings. A cancelled slot cannot be restored silently; staff must
create a new published slot or use a separately audited recovery action.
Sprint 2's one-off-only boundary is historical. The approved Fixed Schedule
extension is governed by FWS-01–20 in `FIXED_SCHEDULE_BUSINESS_RULES.md` and
D-FWS-01–22 in `FIXED_SCHEDULE_DECISIONS.md`; shared BR accounting remains here.
Overlapping slots assigned to the same trainer are rejected. Studio cancellation
and materialized changes use FWS-13/19 and D-FWS-16/22, superseding the historical
approval-required restriction for that workflow. Automatic past-Slot completion
remains a separate `DECISIONS.md` item; it is not approved by this extension.

A retired Class cannot be used for new Slots. Its existing Slots remain unchanged
and continue through their own lifecycle; cancellation is an explicit Slot action.

### BR-02 — Booking eligibility

At booking time, the customer must hold an active customer Membership to the studio, the slot
must be published and future, capacity must remain, and the customer must not
already hold a non-terminal booking for that slot. The customer must have an
eligible, unexpired credit available to reserve, unless the studio later enables
an explicitly defined alternative eligibility path. All checks and the resulting
state change are atomic and trusted. In V1, that eligible credit may be used for
any published, bookable Slot in the verified studio. New booking is allowed only
while trusted server time is strictly earlier than `slot.startsAt`; at the start
instant and afterward it is unavailable. There is no additional lead-time
cutoff. Studio time remains authoritative for entering and displaying that
deadline under BR-16.

## Credits and bookings

### BR-03 — Credit reservation, consumption, and return

Creating a confirmed booking reserves exactly one eligible credit. The credit is
consumed when the customer attends or is recorded as a no-show under BR-07; it
remains reserved until then. A free cancellation returns the same credit to its
usable balance. A late cancellation consumes the reserved credit; it does not
return that credit to usable balance. Its qualifying source also creates the
policy record required by BR-08, without another credit movement. Every reservation,
consumption, release, expiry, and adjustment
is an immutable credit-ledger entry. Balances are derived or safely maintained
from this history, never edited without an adjustment reason and audit event.
Conceptually, a credit is available, reserved, consumed, or expired; “returned”
is the ledger action that restores an available credit, not a competing balance.

### BR-04 — Booking lifecycle

A booking is confirmed, cancelled-free, cancelled-late, attended, no-show, or
voided. Only confirmed bookings reserve slot capacity. Terminal states are not
overwritten; corrections use an authorized, audited adjustment/reversal. A
booking always retains the slot, customer, and credit context needed to explain
its history, even if future display data changes.

## Cancellation and rescheduling

### BR-05 — Cancellation classification

Free cancellation applies when `cancelledAt <= slot.startsAt - 2 hours`; the
instant exactly two hours before starts is free. A later cancellation is a late
cancellation. Classification uses trusted server time and studio time, not a
browser clock. A customer cancellation is not allowed at or after the slot
start instant, nor after attendance is finalized or a slot is completed or
cancelled. The confirmed Booking remains authoritative until the trusted
cancellation operation succeeds.

### BR-06 — Rescheduling

Rescheduling is one atomic intent: validate the original confirmed booking and
the target under BR-02, then perform the required booking and credit changes as
one result. It is available to a customer only when trusted server time is at
or before the free-cancellation cutoff (`now <= slot.startsAt - 2 hours`); the
instant exactly two hours before the original slot starts is allowed. It is not
available after that cutoff or at/after the original slot start instant. Target
full, unavailable, or otherwise invalid cases leave the original Booking and
its reservation unchanged. Rescheduling must never first cancel the original
Booking and then attempt a separate target booking.

## Attendance, incidents, and penalties

### BR-07 — Attendance and no-show

Attendance is available from the exact scheduled Slot start instant through the
instant exactly 1 hour after its scheduled end; trusted server time and the
stored Slot instants are authoritative. After that window it is locked. Only a
current eligible confirmed Booking may receive one of two factual outcomes:
`attended` or `no-show`. Either outcome consumes that Booking's already-reserved
credit through the existing immutable credit ledger and ceases to consume
confirmed capacity under BR-01. Cancelled, late-cancelled, and rescheduled-
original Bookings are never attendance candidates.

The assigned trainer may mark an outcome only for their assigned Slot. Owner and
Staff/Admin may view and mark outcomes for any Slot in their verified studio,
and may correct an existing outcome with a reason. After the normal window,
only Owner or Staff/Admin may make that correction; trainers cannot override a
locked outcome. A correction preserves the prior historical outcome and creates
the required audit event. Attendance is never deleted. Attendance actions record
actor, recorded time, and correction basis where applicable. The Slot-completion
lifecycle must not silently block an action still within this attendance window.
When Staff/Admin corrects `no-show` to `attended`, that factual correction does
not itself change the linked Incident; a separate Owner-only factual reversal
under BR-08 is required. Neither operation moves credits again.

### BR-08 — Incidents and Owner review policy

An Incident is a tenant-scoped historical policy record that references its
factual Booking or Attendance source. It does not duplicate a Booking,
Attendance, or credit-ledger record. In V1, only a `late-cancellation` and a
`no-show` are Incident sources. Free cancellation, attended,
rescheduled-original, ordinary confirmed, and failed-booking states never create
an Incident. A qualifying source transition creates exactly one deterministic,
idempotent Incident.

An Incident is `active`, `waived`, or `reversed`. Only active Incidents that
are neither waived nor reversed count. The active studio policy flags a customer
for Owner review at three active Incidents in the rolling 30-day window ending
at trusted server time; the triggering Incident counts. Historical Incidents
retain the policy version/snapshot effective when recorded, while the current
active policy determines current threshold evaluation. Policy edits never
rewrite or delete history.

The V1 threshold action is Owner review only. It does not restrict booking,
change existing Bookings, consume or return credits, create debt, charge a fee,
send a notification, or otherwise apply an automatic penalty. The existing
late-cancellation and no-show credit consumption remains exactly BR-03 and
BR-07; Incident creation, waiver, and reversal never create another credit
movement.

An Owner may configure the policy, view Incidents and threshold-review state,
waive an Incident with a reason, and reverse it only when the factual source is
corrected. Staff/Admin has read-only Incident visibility and cannot configure,
waive, reverse, or change threshold state. Customers see no Incident history in
V1. A no-show corrected to attended retains its Incident as `reversed`; an
attended outcome corrected to no-show creates the one idempotent no-show
Incident, without repeating credit consumption. Incidents are never physically
deleted. An Owner may acknowledge review of an Incident without changing its
state, credits, or threshold evaluation. Incident creation, policy
creation/update/activation/deactivation,
threshold reached, Owner review/action, waiver, and reversal are trusted,
tenant-scoped, bounded, idempotent, and audited under BR-17 through BR-20.

## Subscriptions and credits

### BR-09 — Plan and subscription lifecycle

A plan is a studio-defined sellable credit entitlement. A subscription is a
customer's instance of a plan. It is active, inactive, or paused under BR-10;
later billing support may add pending-activation, payment-past-due, or other
provider-supported states. Only active subscriptions make their eligible credits
available. Sprint 10 has no billing provider: Owner or Staff/Admin manually
confirms activation. Payment-failure behavior is not applicable while payment
processing is absent. Owner/Staff manual renewal creates a new Subscription
with a new approved fixed-credit allocation; it never extends, rewrites, or
merges the prior Subscription or its ledger. The one-active-Subscription rule
continues to apply.

A Plan may define either a positive fixed-day validity duration or a positive
whole-number `durationMonths`, never an inferred conversion between them. A
month-based Subscription calculates its historical expiry by calendar-month
semantics in the Studio timezone; a fixed-day Subscription keeps the existing
day-based expiry behavior. The assigned Subscription snapshots whichever
duration form applied. Only a `durationMonths` Subscription is pause-eligible.

For Sprint 3, a Plan is fixed-credit only: it has a required informational INR
price, positive credit allocation, and validity duration measured from
Subscription activation. V1 has no in-app payment gateway, checkout, webhook,
payment reconciliation, refund, billing notification, or tax/invoice handling.
Owner or Staff/Admin manually provisions and confirms activation of an active
Plan for an active customer Membership. The resulting Subscription is active
immediately, retains the assigned Plan's historical terms, and issues its fixed
allocation once. Renewal is an Owner/Staff manual operation and a retired Plan
cannot be assigned or renewed; the customer must select a currently active Plan.
Plan-template edits apply only to future Subscriptions. A customer may request
end-of-term cancellation. Owner or Staff/Admin may perform immediate or
end-of-term cancellation with a required reason. At the configured effective end date, a
Subscription becomes inactive and its remaining available credits expire; an
existing valid reservation follows BR-11. An immediate Owner/Staff cancellation
is a trusted, tenant-scoped, reason-required, idempotent operation: it cancels
every future confirmed Booking under that Subscription, releases each linked
reservation, and reconciles capacity exactly once with the linked booking,
ledger, and audit history. The normal reservation-release ledger event is
followed by expiry of that released credit because its owning Subscription is
inactive; it cannot fund a new Booking or transfer to another Subscription.
No refund, monetary value, Incident, or penalty is created. End-of-term
cancellation does not cancel existing future Bookings; they follow their
ordinary Booking lifecycle. V1 has no unlimited Plans,
carry-forward, customer self-purchase, payment-provider state, or
Subscription `revoked` state. Pause is governed by BR-10 and remains
implementation-pending. A customer may have
only one active Subscription in the studio. A new assignment is rejected until
the previous active Subscription is inactive; historical Subscription and ledger
records remain unchanged.

### BR-10 — Subscription pause

A pause is an immediate bounded interval on an active subscription: it starts
at trusted server time when an authorized operation succeeds. Customer may
request only their own pause; Owner and Staff/Admin may assist only through a
trusted, verified-studio operation. Super Admin has no customer-subscription
pause authority. Future scheduled pauses are out of scope.

Pause allowance is independent of the fixed-credit entitlement and is a
cumulative subscription budget: `durationMonths × 5 calendar days` (one month
→ 5 days, two months → 10 days, three months → 15 days, six months → 30 days,
and twelve months → 60 days). Only a positive whole-number `durationMonths`
snapshot is eligible for this formula. A fixed-day Plan must not silently round
up or down and is not pause-eligible. The allowance may be split across multiple historical
pause periods, but their actual calendar-day durations may never exceed the
calculated total. Unused allowance is neither refunded nor converted to credit.

During pause, its credits are unavailable for new booking and the subscription
is shown as paused. The subscription's allocated, available, and reserved
credits and immutable ledger history do not change merely because it is paused.
Pause never allocates, consumes, refunds, releases, expires, or otherwise
creates a credit-ledger entry. Existing confirmed Bookings remain valid and are
not silently modified; their cancellation continues under BR-05. Rescheduling
cannot create a target Booking while paused because BR-02 eligibility fails.
No waitlist, attendance, or Incident behavior changes.

Each pause extends effective validity by its actual calendar-day duration. The
original historical start/end dates remain unchanged; effective expiry is derived
from those dates plus recorded pause periods. A pause crossing original expiry
keeps the Subscription valid through its extended effective expiry. On pause end,
remaining credits continue under ordinary rules and the Subscription is active
unless it has been cancelled or has another approved blocking state. If
Membership or Studio becomes inactive while paused, preserve pause and
subscription history without automatic cancellation or rewriting; new customer
booking operations remain blocked and existing Bookings retain their normal
lifecycle. Calendar days and effective dates use the authoritative studio
timezone under BR-16. Recurring billing remains out of scope.

### BR-11 — Credit expiry

Credits may expire only according to the owning plan's published expiry policy.
Expired credits cannot be reserved or returned to availability. A reservation
made while its Subscription is active remains reserved when that Subscription
expires before attendance: its Booking remains confirmed and ordinary expiry
does not void the Booking or return the credit to usable balance. Pause effects
are governed by BR-10.

For Sprint 3, credits are allocated exactly once when their active Subscription
is assigned. They have no individual expiry independent of that Subscription:
all remaining available credits expire when it reaches its configured end date, and no
credit carries forward to another Subscription. For a paused Subscription, that
boundary is its BR-10-derived effective expiry rather than its unchanged
historical end date. Owner and Staff/Admin may make
a trusted, tenant-scoped, validated, idempotent, transactional manual
adjustment with a reason and append-only ledger/audit history. An adjustment
must never reduce usable balance below zero. On Subscription expiry, remaining
available credits expire; an existing valid reservation instead remains reserved
and follows its Booking lifecycle under BR-03 and BR-04.

An immediate Owner/Staff cancellation under BR-09 is distinct from ordinary
expiry: every affected future confirmed Booking is cancelled, its reservation
is recorded as released, and the released credit then expires with the inactive
Subscription in the same trusted, idempotent reconciliation. It never becomes
usable for a new Booking and is never transferred to another Subscription.

## Waitlist

### BR-12 — Waitlist entry

Only a member with an active customer Membership, active Studio, and active
Subscription with at least one usable credit may join the waitlist for a
published, full Slot strictly before its start instant. Joining remains available
after the free-cancellation cutoff but never reserves or consumes a credit. A
customer may hold one deterministic active entry per Slot; retries never create
duplicates. Entries are FIFO by trusted creation time with deterministic identity
as tie-breaker, and position is calculated dynamically. Customers may withdraw
an active entry before Slot start; Staff/Admin and Owner may remove one with a
reason. Neither may reorder entries. Withdrawal/removal has no credit effect.

### BR-13 — Waitlist promotion

V1 uses automatic promotion only. When capacity opens through a free/late
cancellation, successful reschedule away from the original Slot, or capacity
increase, the trusted operation atomically evaluates the FIFO queue. It rechecks
active Studio, customer Membership/role, published future Slot, capacity, active
entry, no duplicate Booking, active Subscription, and usable credit. Success
creates the normal confirmed Booking and reserves exactly one existing credit;
there is no second credit system. An ineligible entry becomes terminal
`ineligible`, is audited, and does not block the next entry. Failed reschedules,
attendance, corrections, booking failures, and unresolved Slot cancellation with
Bookings do not create opportunities. There is no offer, manual promotion,
override, or notification workflow in V1.

### BR-14 — Waitlist closure and terminal history

At the exact Slot start instant, the queue is closed. Remaining active entries
become `expired-at-class-start` through a trusted idempotent closure/read/mutation
path; V1 needs no dedicated scheduler. Inactive members retain historical entries
but cannot be promoted. `withdrawn`, `ineligible`, `expired-at-class-start`, and
historical declined entries may be recreated. Entries never become attendance
records directly: only a promoted confirmed Booking is eligible under BR-07.
All waitlist transitions are tenant-scoped, idempotent, and audited under
BR-17 through BR-20.

## Governance

### BR-15 — Trainer assignment

A published slot requires exactly one active trainer with an active Membership
in that studio. That Membership is the trainer identity in V1; Studio Calendar does
not create a separate trainer entity. A trainer may only view customer roster
information for their assigned slots. An inactive trainer cannot receive a new
assignment, while existing assignments and their historical context remain
unchanged. Assignment or reassignment after bookings exist is visible in the
operational history and notifies affected parties when notification rules
require it.

### BR-16 — Studio timezone

Every studio has one required IANA timezone, established during Super Admin
provisioning. It is authoritative for studio-local scheduling and time-based
business rules. Changing it is owner-only, must be explicitly confirmed, and
affects future display and policy evaluation only; it must not reinterpret
already-recorded instants. Timezone-change migration behaviour remains **approval
required** before implementation.

### BR-17 — History and auditability

Booking, credit, subscription, attendance, incident, slot, plan, membership,
and policy changes must retain business history. An audit event is append-only
and contains actor/system actor, studio, action, target, timestamp, result, and
the minimal before/after or reason needed to explain the change. Sensitive data
must not be copied unnecessarily. Historical records remain visible according
to role permissions and cannot be deleted through the normal product UI.

### BR-18 — Tenant isolation

All operational records belong to exactly one studio. A verified studio
membership is required for every normal-product read or action, and every server
operation derives authorization from it rather than client-provided studio
context. In V1, a normal user has zero or one studio membership; there is no
studio selector, switching, or multi-studio membership. Queries are constrained
to the verified membership's studio. Cross-studio links, aggregation, staff
access, and data export are prohibited unless a future explicitly authorized
feature changes this rule.

### BR-19 — Platform provisioning and configuration authority

Studio creation is independent of normal login/registration and is performed
only by a Super Admin in the protected `/super-admin` workspace. There is no
public Super Admin registration; the initial authority is provisioned through a
controlled administrative/bootstrap process. Provisioning creates the Studio,
configures its required platform-controlled information (including timezone),
assigns or creates its initial Studio Owner, and activates the Studio before
that owner can access its workspace. Super Admin is not a studio Membership role
and has no implicit customer, trainer, staff, or owner capability.

Configuration authority is deliberately split:

- **Super Admin controlled:** studio creation; activation, deactivation, and
  archive; initial-owner assignment; ownership/provisioning authority; tenant
  identity; and platform-level studio configuration. Platform controls must be
  recorded in platform audit history.
- **Studio Owner/Admin operational:** schedule/class/slot operations, trainer
  assignment, capacity, customer operations, and the studio-level plans/rules
  for which their role has permission in `ROLES_PERMISSIONS.md`. Owner retains
  owner-only policy, role, and timezone authority; staff/admin may manage plans
  and subscriptions but does not gain those owner-only powers.

Owner/Staff operational settings remain governed by `ROLES_PERMISSIONS.md`.
The detailed Owner/Admin split remains approval-required in `DECISIONS.md`.

### BR-20 — Trusted mutation integrity

Every state-changing request uses a trusted operation with an operation identity
that prevents duplicate processing. Retrying the same intent must return the
already-recorded outcome rather than reserve a second credit, create a second
booking/incident, or apply another penalty. Atomic operations either persist
their complete related state and audit events or leave the previous state intact.
The exact technical idempotency mechanism belongs to the implementing sprint.

### BR-21 — Membership and role lifecycle

A disabled/inactive user cannot access the application. A Membership is active
or inactive; only an active Membership to an active Studio grants normal-product
access. A deactivated Studio blocks both studio operations and customer access.
No client action may reactivate a user, Membership, or Studio. Deactivation or
revocation blocks subsequent authorized operations but does not delete history.
An inactive customer Membership or Studio blocks new customer booking operations;
existing confirmed Bookings and their reservations remain historically intact
and retain their state. They must not silently disappear, be deleted, or be
rewritten solely because the Membership or Studio becomes inactive.
Role changes are prospective, must be authorized under
`ROLES_PERMISSIONS.md`, and create audit events. Authorized administrators
provision or invite normal users and Memberships; normal users cannot
self-provision arbitrary studio memberships. Trusted operations always check
current active state. Owner-only provisioning is invitation-based: one active
invitation per email/studio expires after seven days and grants no access until
Firebase account/password setup succeeds. Existing Firebase accounts are
associated rather than duplicated. Owners can reactivate or revoke memberships
without deleting history. Inactive trainers cannot receive new slots; existing
future slots, bookings, and subscriptions remain unchanged in this slice.
Owner-triggered invitation creation and reissue attempt a branded SMTP email
to the intended recipient, with a secure acceptance link. Delivery is best-effort;
SMTP acceptance is not inbox delivery or Membership activation. On an unconfirmed
send, the Owner may copy/share the link or explicitly reissue and email it again;
reissue invalidates the earlier token. Delivery attempts retain audit history
without credentials or raw tokens. No background email retries are introduced. Firebase password
recovery is not an invitation mechanism and is never triggered for an existing
Firebase account.

### BR-22 — Notification intent and delivery

The studio WhatsApp automation control slice is approved. Owner may change its
master switch and separate booking-reminder, waitlist-confirmation and
class-cancellation-alert switches; Owner/Staff may view them. Every switch is
Off unless explicitly saved On. Effective enablement requires both master and
event switches On. Master Off preserves individual preferences. Changes are
trusted, studio-scoped, version-checked, idempotent and audited under BR-17–21.
These preferences do not control manual BR-23 sends or BR-25 campaigns.

Super Admin grants or revokes WhatsApp automation access independently for each
Studio. Missing access is denied by default. Only an active platform authority
may change this grant through a version-checked, idempotent, audited operation.
Studio Owners may change automation switches only while their Studio has access;
Staff remain read-only. Effective delivery also requires current platform access,
rechecked before provider submission. Revocation stops unsent automation for all
trigger kinds and preserves the Studio's switch preferences. Granting access
does not enable any switch or replay jobs created before the latest grant.
This automation grant does not govern manual BR-23 messages or BR-25 campaigns.

The approved action extension adds separate default-Off controls for ordinary
booking confirmation, reschedule confirmation, customer cancellation confirmation,
membership activation, renewal, pause and resume confirmation, and membership
expiry reminders. Existing master and event controls remain in force. Successful
source transactions stage deterministic jobs. Post-response processing attempts
the event messages after commit; failed or rolled-back actions never enqueue or
send them. Replayed operations never create duplicate jobs or repeat an accepted
or uncertain send. Waitlist promotion uses its dedicated confirmation rather than
also sending an ordinary booking confirmation; MOVE uses its reschedule message.
Membership renewal describes the new Subscription, never payment receipt.
Pause/resume confirmations describe completed explicit lifecycle operations and
the effective validity recorded by those operations. All notification work is
independent of booking/credit success. A daily pass may recover still-eligible
undispatched events; it does not resend accepted or Unknown outcomes.

Expiry reminders are one message at each of exactly 15, 7 and 1 Studio-local
calendar days before the current effective Subscription expiry. A trusted daily
check reads current active customer Memberships and their owned active Subscription
pointers; paused, inactive, expired, foreign-owned and missing subscriptions are
excluded. Only the current date's thresholds are eligible; never backfill missed
thresholds. Identity includes Subscription, effective expiry instant and threshold,
so repeated/concurrent checks do not duplicate a reminder. A changed expiry is
rechecked before submission and invalidates stale work; a later effective expiry
has its own reminder identities. Due reminder work expires at the next Studio
midnight. The daily pass does not change subscription state, balances or ledgers.
Checks are paged and checkpointed; partial runs must be reported as incomplete.
All new sends require explicit expanded booking/membership permission (v2);
previous narrower permission is not silently expanded. No Run now control or
minute scheduler is part of this extension. The existing timed class-reminder
feature still needs a suitable frequent scheduler and is not supplied by the
daily expiry pass.

The three automatic WhatsApp events are approved. A confirmed future Booking
receives at most one reminder four hours before Slot start. If that instant is
at/after 21:00 or before 08:00 in Studio time, use 20:00 before that quiet period.
Bookings created after their adjusted reminder instant receive no reminder.
Rescheduling uses the successor Booking; cancelled/terminal sources are skipped.
A successful waitlist promotion receives a confirmation without requiring an
acceptance reply. It may later receive its normal reminder if booked before
that reminder instant. A studio cancellation alert is derived only after its
Booking settlement/notice exists, and describes the recorded credit outcome.
Only affected confirmed Bookings are covered; waitlisted-only customers are not.
Waitlist and cancellation alerts dispatch at the next background-worker pass,
including overnight. They never perform or change booking/credit operations.

Customers explicitly save their WhatsApp number and purpose-specific permission
in their own Profile. Store the text/version, actor, source and time. No existing
Membership, imported contact, lead, inbound message or master switch implies
permission. The supplied `auto_temp` is classified Marketing; recorded permission
covers use of that template for these booking updates, not festival campaigns.
Withdrawal or STOP suppresses sends. Only explicit renewed permission allows
booking updates again; it never clears festival opt-out. Recheck current studio,
Membership/index, permission/suppression, switches and source before submission.
Already submitted/in-flight messages cannot be recalled.

Durable deterministic jobs are staged with source transactions and claimed
transactionally. Delivery is best-effort. Provider acceptance, delivery and read
evidence remain distinct. Never automatically retry accepted, rejected,
ambiguous, timed-out or interrupted external requests in this first slice.
Abandoned claims become Unknown for review. Skip reminder work more than fifteen
minutes overdue and waitlist confirmations at/after class start; cancellation
alerts expire after 24 hours. Enabling must not replay prior waitlist/cancellation
events. Eligible future reminders can resume; bounded discovery covers bookings
created before rollout. Missing configuration or permission skips due work and
does not change business state. All state changes are studio-scoped and audited.

Notifications are derived from durable business events; delivery never creates
or substitutes for state. The events that require notification, channel,
consent, retry/failure behaviour, and whether a delivery is mandatory or
best-effort are approval-required, except the approved events above and the
Owner-triggered invitation email approved under BR-21. The system must retain the relevant business
history even when no notification is sent or delivery fails.

### BR-23 — Manual studio WhatsApp

Each studio uses its own WhatsApp business number. Owner and Staff may read its
shared inbox and manually send replies or configured approved templates in the
studio module. Customer and Trainer roles alone grant no inbox access.
Connection credentials and number ownership are configured by the trusted
platform operator, never accepted as tenant authority from the browser.
Before sending, the operator explicitly confirms that the customer can be
contacted on WhatsApp for this message. Festival bulk sends are separately
governed by BR-25; this inbox does not infer marketing consent. Text replies require an inbound message in the preceding
24 hours; the exact boundary is closed and otherwise requires an approved
template. Delivery is best-effort: provider acceptance does not mean delivery.
Durable request identity prevents automatic duplicate sends; uncertain sends
are never automatically retried. Shared-team read status is local to the inbox,
not a provider read receipt. BR-17, BR-18, BR-20 and BR-21 apply. Automatic
booking and membership notifications are separately governed by BR-22.

### BR-25 — Studio Festival Creative campaigns

Owner and Staff may manage named recipient lists, import Excel contacts, prepare
festival creatives, approve campaigns, send tests, send now or schedule a campaign
for 06:00 in the verified Studio timezone. Customer, Trainer and platform
authority alone grant no access. Fixed Support/HR groups are not used. Import
does not grant Membership or establish messaging consent. Numbers are normalized
and unique within the Studio; overlapping lists produce one recipient per run.
An import may update names only when explicitly selected, preserves deactivation
and opt-outs, and may be resumed without duplicate contacts.

A non-test run requires an approved campaign, an eligible configured image
template, explicit operator confirmation of contact permission, and a reviewed
audience that has not changed. Its content, language, sender and audience are
snapshotted and immutable. The campaign is locked when queued; reuse requires a
new draft. Cloning advances the year but clears the date for review. Test sends
are independently audited and do not lock the campaign. No send is triggered by
a booking, enquiry or import.

Trusted background processing rechecks active Studio, requesting actor's current
Owner/Staff Membership, cancellation and recipient suppression. Claims and
checkpoints prevent duplicate work. Known rate-limit rejections may retry with
bounded backoff; explicit known failures may be manually retried. Accepted sends
and ambiguous/crashed sends are never automatically resent. Expired in-flight
claims become uncertain. Provider acceptance is distinct from delivery/read
evidence. Cancellation stops remaining work; a message already in flight may
still arrive. STOP, STOP ALL and UNSUBSCRIBE inbound replies suppress that phone
across lists; only explicit renewed permission may remove suppression. All
operations are bounded, tenant-scoped, idempotent and audited under BR-17–21.
