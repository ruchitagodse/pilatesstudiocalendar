# Conceptual data model

BR-22 adds platform-managed `whatsappAutomationAccess` metadata to the Studio,
with independent revision, grant timestamp and updater. Platform operation
receipts and platform/tenant audit evidence retain access-change history.

BR-22 adds Studio-owned WhatsApp Automation Settings and setting-change operation
identities, independent of delivery state. See `WHATSAPP.md` for storage.
Its delivery slice adds a studio-owned Customer WhatsApp Contact/Permission,
permission-change operations and deterministic Automation Jobs. Existing booking,
credit, incident and cancellation notice entities remain authoritative.
The action/daily extension adds membership-source jobs and a Studio-local daily
expiry sweep checkpoint, under the same BR-22 ownership boundary.

Commercial capacity under BR-26 adds a platform Commercial Template and a
Studio-owned assigned Commercial Configuration snapshot. These are independent
of the customer credit Plan/Subscription entities below. Exact Phase 1 fields
and later metering ownership are in COMMERCIAL_CAPACITY_PLAN.md.

Phase 2 adds a Studio-owned current Membership Usage snapshot and contribution
metadata on existing Memberships under BR-26. This introduces no new identity,
Subscription or Booking entity. Exact fields are in COMMERCIAL_CAPACITY_PLAN.md.

Phase 3 adds monthly Booking Usage documents and attribution/contribution metadata
on existing Booking roots/lineages under BR-26. Historical coverage is recorded
independently of commercial limits and Membership Usage readiness. Exact fields
and pending-migration read behavior are in COMMERCIAL_CAPACITY_PLAN.md.

Phase 6 tooling adds a Studio-owned usage revision guard, Migration Run,
checkpointed Verification Pass/month expectations and retained exception evidence
under BR-26. These are commercial-accounting metadata, separate from credit
ledger or Booking lifecycle state. Exact paths and review-only terminal states
are in COMMERCIAL_CAPACITY_RELEASE_RUNBOOK.md.

Fixed Weekly Schedule extension entities and independent state contracts are
defined in `FIXED_SCHEDULE_SPECIFICATION.md` and FWS-08/14/15/18/19. Runtime paths:
`studios/{studioId}/slotSeries`, `fixedSchedules`, `fixedOccurrences` and
`bookingNotices`; existing Slots, Bookings, Subscriptions and immutable ledgers
remain authoritative. Work is embedded on its owner; Studio sweep markers provide
bounded fanout. See `FIXED_SCHEDULE_RELEASE_RUNBOOK.md` for query/index evidence.

Festival Creative under BR-25 adds studio-owned Recipient, Recipient List,
Creative, Import Checkpoint, Campaign, Send Run and Recipient Job. A campaign
starts as a draft; approval precedes non-test queueing, which locks its content.
A Send Run preserves its audience and template snapshot independently of later
contact edits. Recipient Jobs distinguish pending/retry/sending from accepted,
failed, uncertain and skipped outcomes. Delivery Evidence remains the existing
WhatsApp entity. Exact layout and limits are in `FESTIVALS.md`.

BR-24 introduces a studio-owned Enquiry identified by its Meta Page and lead
identity, with submitted answers, source identifiers, receipt history and initial
New state. It is independent of Membership and Booking. Implementation layout
and source/consent limitations are in `META_LEADS.md`.

Manual WhatsApp under BR-23 adds studio-owned Conversation, Message, Send Intent
and Delivery Evidence entities. Conversation owns its message timeline; Send
Intent binds one actor and immutable intent to one operation identity. Delivery
Evidence references the provider identity independently of finalization order.
See `WHATSAPP.md` for the implementation layout. Existing booking/credit entities
do not depend on messaging delivery.

This is a relationship and lifecycle model, not a Firestore schema. Field names,
document placement, indexes, denormalization, and rules belong to the sprint
that implements the relevant vertical slice. All entities are studio-scoped
except User and platform Super Admin authority; see BR-18 and BR-19 in
`BUSINESS_RULES.md`.

| Entity | Purpose and relationship | Lifecycle / important states |
| --- | --- | --- |
| User | Authenticated human identity. In V1, has zero or one studio Membership; may separately hold bootstrap-provisioned platform Super Admin authority. | Provider account lifecycle is provisioned, enabled, disabled, or recovery-pending; disabled users cannot access the application (BR-21). |
| Studio | Tenant and policy boundary. Created/activated by Super Admin; owns operational entities and an IANA timezone established during provisioning. | Provisioning, active, deactivated, archived (BR-19); a deactivated studio blocks studio and customer access (BR-21). |
| Membership | Joins one User to their one assigned Studio with role set and role-scoped profile. Customer, trainer, staff/admin, and owner are studio roles; Super Admin is not. A trainer is this existing Membership, not a separate entity; V1 needs only its display name. | Active or inactive (BR-21); invitation state belongs to Invitation, not Membership. |
| Invitation | Owner-created request for a non-owner Membership. Stores intended email, requested roles, expiry, and a secure token hash; it never stores a password or raw token. | Pending, accepted, expired, or revoked (BR-21). Pending grants no studio access. |
| Class | Reusable Pilates offering, such as Foundations; provides defaults for future slots. | Draft, active, retired; retiring does not erase historical slot identity. |
| Slot | Dated occurrence of one Class, capacity, one assigned trainer Membership, and local start/end. Has many bookings and waitlist entries. | Draft, published, cancelled, completed (BR-01, BR-15). |
| Booking | Customer's claim on a Slot, linked to one credit reservation when credit-backed. | Confirmed, cancelled-free, cancelled-late, attended, no-show, voided (BR-04). |
| Plan | Studio fixed-credit entitlement template with informational INR price, credit allocation, and either fixed-day validity or a positive whole-number `durationMonths`. Month duration is explicit; fixed days are never inferred as months. Assigned terms are retained by each Subscription. | Draft, active, retired; retirement preserves subscriptions/history and prevents new assignment (BR-09). |
| Subscription | Customer's historical instance of a Plan, with its assigned entitlement terms and end date. It governs whether linked credits are usable. A customer has at most one active Subscription in its studio. Each manual renewal creates a new instance and allocation; the prior instance remains historical. A month-based Subscription snapshots `durationMonths` and has calendar-month expiry; fixed-day Subscriptions retain day-based expiry and cannot pause. | Active, paused, or inactive; pause periods are auditable and derive effective expiry under BR-10. Inactive results from cancellation or natural expiry. Payment-provider and revoked states remain deferred. |
| Credit / ledger entry | A fixed credit issued once from a Subscription and its immutable changes: allocation, reservation, consumption, release, expiry, or adjustment. Ties back to Plan/Subscription and Booking where applicable. | Credit is available, reserved, consumed, or expired; returned is a release ledger action that restores available state. A valid reservation remains reserved across Subscription expiry (BR-03, BR-11). |
| Waitlist entry | Customer's deterministic FIFO intent to book a full Slot; it references existing Slot, Membership, Subscription, Booking, and ledger context without duplicating them. | Active, promoted, withdrawn, ineligible, or expired-at-class-start. A successful automatic promotion creates the linked Booking (BR-12–14). |
| Attendance | Factual Trainer/Staff/Admin-recorded outcome for one eligible confirmed Booking in a Slot. It retains its actor, timing, and correction history; no separate customer or trainer identity is duplicated. | Attended or no-show; corrections preserve history and require the BR-07 authority/reason. |
| Incident | A policy record referencing one qualifying Booking source: late cancellation or no-show. It retains studio/customer/Booking context, source identity/timestamp, type, state, policy snapshot, review state, and administrative actor/reason context without duplicating booking, attendance, or credit data. | Active, waived, or reversed. One deterministic record exists per qualifying source; waived/reversed records do not count under BR-08. |
| Audit event | Immutable explanation of a state-changing business event, including actor and target. | Append-only (BR-17). |

## Relationship summary

```text
User ──0..1 Membership── Studio ──< Class ──< Slot
                                  ├──< Booking >── Membership (customer)
                                  │      ├── Credit ledger entry
                                  │      ├── Attendance
                                  │      └── Incident
                                  ├──< Waitlist entry >── Membership (customer)
                                  ├──< Plan ──< Subscription >── Membership (customer)
                                  └──< Audit event
```

Super Admin authority is platform-scoped and conceptually administers Studios;
it is not a second Studio membership or a normal product role.

A Slot has one assigned trainer Membership under BR-15. Classes, plans, and
memberships may change prospectively; linked bookings, subscriptions, ledger
entries, attendance, and audit events preserve the historical business meaning.

## Lifecycle consistency

Lifecycle state names above are the conceptual authority. Operational transition
rules remain in the cited business rules, and flow sequencing remains in
`FLOWS.md`. Terminal history is preserved: no entity's normal lifecycle removes
the records needed to explain a booking, credit, attendance, incident, or audit
event.
