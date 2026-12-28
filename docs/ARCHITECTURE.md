# Architecture

BR-22 access is stored on each Studio and changed by a transaction that rechecks
active platform authority, revision and request identity. Owner switch changes
read that Studio inside their authority transaction. Dispatch checks current
access in both claim and pre-submit transactions; expiry/reminder sweeps also
check access. Browser Firestore access remains denied.

The BR-22 action/daily WhatsApp extension stages jobs inside trusted source
transactions, dispatches committed event work through Next.js `after`, and exposes
a secret-protected daily expiry/recovery endpoint. A separate daily Vercel proxy
can call the protected testing Preview without changing the main production app.
Detailed source checks, budgets and deployment evidence are in `WHATSAPP.md`.

## Commercial capacity foundation

BR-26 infrastructure uses platformPlans for commercial templates, a versioned
commercial snapshot on each Studio, and existing platform audit/receipt records.
This is separate from tenant customer credit Plans. Phase 1 adds no metering
writers or client Firestore access; schema, dry-run limitations and later online
migration are in COMMERCIAL_CAPACITY_PLAN.md. Trusted existing server actions and
Admin SDK transactions remain the operation boundary.

Phase 2 adds tenant usage/current and per-Membership contribution metadata under
BR-26. Legacy initialization uses exact transactional aggregation; existing
Membership operations stage deltas/audit atomically with their domain changes.
Membership readiness is independent of pending booking migration. Enforcement
remains disabled. The read service verifies current Owner authority and never
initializes data as a side effect. See COMMERCIAL_CAPACITY_PLAN.md.

Phase 3 meters ordinary reservation roots through the shared reservation layer
under BR-26, with tenant bookingUsage monthly documents, immutable attribution
on MOVE successors and one root contribution marker. Explicit per-callback batch
contexts accumulate multi-reservation releases without surviving SDK retries.
Historical coverage/exception state prevents partial totals being presented as
complete usage. Existing transaction authority, receipts, credits, attendance,
waitlist and worker leases remain their current boundaries. Enforcement is off.

Phase 4 adds protected Super Admin template and selected-studio pages. The
commercial-views service independently rechecks platform authority in its read
transaction, reuses membership accounting reads, and bounds history by month keys.
No normal studio role gains platform reads/writes; no aggregate dashboard/query
or enforcement switch is introduced. Form issuance/commit use the existing
versioned receipts and audited commercial services.

Phase 6 adds a shared transactional usage revision guard and separate privileged,
emulator-only migration CLI under BR-26. Resumable root adoption reuses live
contribution markers; guarded source verification precedes absolute month repairs.
Membership repair uses complete role aggregates and existing counter revisions.
Run checkpoints, verification generations, exceptions and audit remain tenant-owned.
There is no public migration endpoint, production apply path or coverage/enforcement
publication. See COMMERCIAL_CAPACITY_RELEASE_RUNBOOK.md for writer deployment and
approval boundaries.

## Fixed Weekly Schedules extension

Approved policies: `FIXED_SCHEDULE_BUSINESS_RULES.md`, FWS-01–20. Local delivery
and release evidence: audit §7j–7o and `FIXED_SCHEDULE_RELEASE_RUNBOOK.md`.
`slotSeries` and `fixedSchedules` own embedded leased work; `fixedOccurrences`
separates generation, offer and fulfillment history. Generated Slots and Bookings
use existing trusted placement, receipts, R-03 accounting and customer coordination.
`bookingNotices` holds consolidated notice/delivery work; Slot closure metadata
owns recoverable reconciliation. No duplicate ledger, external queue or client
Firestore authority is added. Secret-authenticated generation/recovery handlers
and scoped post-commit acceleration are local Slice 6 wiring, not deployed timers.
New generation is default-off; release gates and preservation rollback are in the
runbook. Historical sprint descriptions below do not limit the approved extension.

## Festival Creative extension

BR-25 is implemented by `/studio/festivals`, its protected same-origin API and
the secret-authenticated `/api/internal/festivals` worker. Tenant data lives under
the verified studio; worker routing uses trusted per-studio WhatsApp configuration.
An immutable send snapshot and transactional per-recipient claims separate
operator intent from provider delivery. See `FESTIVALS.md` for scheduling,
storage, queries, limits and deployment. Browser Firestore remains denied.

## Meta enquiry capture extension

BR-24 adds `/studio/enquiries` and `/api/webhooks/meta-leads`. Server configuration
owns Page-to-Studio and form routing; the signed external callback and normal
membership-authorized UI have separate authority boundaries. The service commits
tenant Enquiry/audit records atomically. See `META_LEADS.md` for schema, setup
and retry limits. Automatic sales messaging is outside this extension.

## Manual WhatsApp extension

The BR-22 automation settings extension uses a separate protected same-origin
endpoint and trusted transactional authority/persistence service. Its delivery
extension stages a tenant outbox from existing business transactions and uses a
separate secret-authenticated worker with two-phase eligibility checks. Customer
permission has its own protected self-service endpoint. See `WHATSAPP.md`.

The studio module and server-only per-studio Meta connection implement BR-23.
Tenant-rooted storage, webhook routing, idempotency, configuration and limits
are documented in `WHATSAPP.md`. Automatic business-event notifications remain
deferred under BR-22; earlier sprint descriptions below retain their original scope.

## Current foundation

The application uses Next.js App Router and TypeScript. Route components are
Server Components unless interaction requires a Client Component. CSS Modules
provide local component styling with global design tokens in `app/globals.css`.
Sprint 1 implements Firebase email/password authentication, Firebase password
recovery, server-issued HTTP-only session cookies, trusted Admin SDK
provisioning, and protected route shells. Sprint 2 adds trusted class/one-off-
slot operations; Team & Membership Provisioning adds trusted invitation and
membership operations. Sprint 3 adds plans, subscriptions, credits, and their
ledger; Sprints 4 and 5 add customer booking and booking management; Sprint 6
adds trusted attendance. Sprint 7 implements trusted Incident policy and Sprint
8 implements waitlist/promotion. Notifications and payments remain outside the
implemented scope.

```text
app/
  page.tsx                 login-only entry
  super-admin/             protected platform provisioning workspace
  customer/, trainer/, studio/ protected workspace shells
  components/              reusable presentational and interactive UI
  api/auth/session/        session-cookie endpoint
  globals.css              design tokens, resets, shared primitives
lib/                       Firebase, authorization, validation, provisioning
firestore.rules            deny-by-default client Firestore policy for trusted operations
docs/                      product and engineering source of truth
```

## Intended production shape

```text
Next.js App Router UI
  ├─ Firebase Authentication (identity)
  ├─ Firestore (tenant-scoped operational data)
  ├─ Cloud Functions (trusted booking, cancellation, waitlist, penalty work)
  └─ notification provider (only after channels are chosen)
```

Use Firebase development project configuration for ordinary development. Emulators are optional for targeted integration tests, not a daily prerequisite.

Team provisioning uses trusted server actions. Invitation links contain a
high-entropy bearer token, while Firestore persists only its hash. The owner
triggers a server-only SMTP email on creation/reissue under BR-21, with
copy/share fallback. Delivery status and audit omit the token and SMTP credentials.
No Firebase password-reset call participates in this slice. A server-only
invitation lookup index resolves the opaque link identifier; it is not exposed
to the browser or used as a tenant authorization boundary.

Sprint 1 uses an Admin SDK-only Firestore access model: browser Firestore reads
and writes are denied by `firestore.rules`; trusted server operations provision
the only Sprint 1 records. This makes client-provided studio context incapable
of granting data access. Future client data access requires an explicit
role-scoped rules expansion in its owning vertical slice.

### Tenant boundary and entry

Firestore documents will be rooted at `studios/{studioId}`. After login, the
application first resolves verified platform authority: a Super Admin routes to
protected `/super-admin`. Otherwise, a Membership authorizes a user for their
one assigned studio and role set; the application resolves that verified active
Membership and effective role, then routes to the appropriate workspace. If no
active valid Membership exists, the only result is access denied/account
configuration required. There is no Create Studio login action, studio selector,
or V1 studio switching.

Security rules must prove both the authenticated user and their verified
Membership before allowing data access. Client-provided studio context is never
an authorization boundary. Cross-document booking changes run in a callable
Cloud Function or transaction after the same membership check. Super Admin
provisioning is a separate platform-authorized boundary under BR-19, exposed by
the protected `/super-admin` workspace, not normal studio application
authorization. Super Admin bootstrap is controlled and has no public
registration path. The operator-only
`npm run bootstrap:super-admin -- --uid=<Firebase Auth UID>` utility loads the
local Firebase environment and grants the
initial authority only after validating an existing enabled Firebase Auth user;
it is never exposed in application UI.

For every normal tenant-scoped operation, enforce this order:

```text
authenticated user → verified active Membership → verified active Studio
→ authorized role → operation scoped to that Membership's studio
```

Super Admin operations use a separately verified platform authority and are
limited to BR-19; that authority must not bypass normal studio authorization by
accepting an arbitrary client-provided studio ID.

### Conceptual data ownership

- `studios/{studioId}`: studio profile, timezone, rules, plan catalog.
- `studios/{studioId}/members/{uid}`: role membership and customer profile.
- `studios/{studioId}/slots/{slotId}`: concrete dated class availability.
- `studios/{studioId}/bookings/{bookingId}`: booking lifecycle and credit link.
- `studios/{studioId}/plans/{planId}`: mutable prospective fixed-credit Plan templates.
- `studios/{studioId}/subscriptions/{subscriptionId}`: one active customer Subscription at most, immutable assigned terms, lifecycle state, and trusted balance snapshot.
- `studios/{studioId}/subscriptions/{subscriptionId}/ledger/{entryId}`: append-only, bounded credit history for that Subscription.
- `studios/{studioId}/auditEvents/{eventId}`: append-only business history.

Sprint 6 extends the established tenant-rooted Booking and ledger model without
a duplicate trainer or customer identity. Sprint 7 adds Incident/policy ownership
required by BR-08. Sprint 8 adds a tenant-rooted Waitlist Entry with deterministic
customer/Slot identity and bounded FIFO queries.
Promotion extends the existing trusted booking transaction: it verifies current
eligibility, creates the normal confirmed Booking, reserves one existing credit,
updates capacity, and records audit history atomically. Exact schema and indexes
are implemented in its tenant-scoped operations.

This describes tenant ownership, not final document layout. The conceptual entity
model is in `DATA_MODEL.md`; exact Firestore schema, indexes, and security rules
are added only by their owning authenticated vertical slice—not guessed ahead of
it.

### Trusted operations

Waitlist staff reads verify current actor roles and studio before requesting
25 active entries plus a continuation sentinel. Related slots and members are
deduplicated within that page. Tenant-bound cursors preserve the join timestamp
and identity; removal/closure retains continuation, while a recreated cursor
entry resets to the first page rather than skipping unseen customers.
FIFO rank uses an aggregation over active predecessors by `createdAt` and
document identity, not a truncated list. Staff use one aggregation per distinct
session on the page and advance its visible ranks; customers receive only their
own status/rank/booking link. Aggregations can scan many index entries, so this
bounds returned records, not production latency or total index work.

Trusted reads close the viewed entries of a started published slot in bounded
transactions, rechecking actor/studio authority and writing the existing
join-specific expiry audit. This handles customer entries beyond the promotion
worker's initial batch without draining the full queue during a page request.
Staff may encounter closed-only sections and continue to later entries. Existing
promotion and recovery budgets remain unchanged. The existing waitlist indexes
on `status`/`createdAt` and `slotId`/`status`/`createdAt` are reused, including their
implicit document identity ordering. No new index definition is required.

Slot creation and edits validate current studio, actor and trainer authority
inside their transaction. Trainer conflicts use the tenant-owned `slots` index
on `trainerUid`, `status`, `endsAt`, `startsAt`: draft/published intervals match
when existing end is strictly after the proposed start and existing start is
strictly before the proposed end. Adjacent sessions remain valid; there is no
assumed maximum duration. Creation requests one match; edits request two because
at most one match can be the edited slot. End-first ordering excludes ended
history. Returned documents are bounded; index-entry scanning and deployed
latency still require measurement with realistic future schedules.

Every placement transaction also reads and increments `scheduleRevision` on the
target trainer's existing Membership. Competing empty-range checks therefore
share a document conflict and retry before committing overlapping slots. This
is per trainer, not a studio-wide lock. The marker, slot and existing audit (and
any capacity-opening recovery task) commit atomically. No backfill is required.
Deploy the new composite index and wait for readiness before application rollout;
all placement writers, including older deployed versions, must adopt this
protocol for its concurrency guarantee to hold.

Capacity-opening cancellation, reschedule, slot-capacity and immediate
subscription-cancellation transactions now write tenant-owned recovery tasks.
An immediate bounded attempt and a secret-authenticated system worker apply the
existing promotion transactions. Lease expiry and generation-checked completion
make process interruption and concurrent/newer work recoverable without replaying
source credit movements. See `WAITLIST_RECOVERY.md` for its trust boundary,
collection-group index, soft budgets and deployment requirements. This separates
a durable source result from retryable automatic follow-up; it does not claim a
single transaction across the source action and every subsequent promotion.

The browser may request a booking action but cannot decide capacity, credit deduction, cancellation classification, waitlist promotion, penalty application, or audit entries. These execute atomically in trusted server logic using the studio timezone and server time. Sprint 4 accepts a new booking only before the Slot start instant and allows a fixed credit for any published, bookable Slot in the verified studio; a valid reservation is retained across Subscription expiry. Sprint 5 rescheduling must likewise be one trusted atomic operation: target validation failure leaves the original Booking and reservation unchanged. Validate all action inputs with Zod at the trusted boundary.

Sprint 3 Plan, Subscription, expiry, and adjustment operations run only through
trusted server actions after verified studio-role resolution. Assignment,
expiry, and adjustment use Firestore transactions: each balance-changing action
writes its immutable ledger entry and audit event atomically, while a stable
operation identifier makes retried allocation/adjustment requests idempotent.
The browser never supplies a studio authorization boundary. Subscription expiry
is materialized idempotently when a trusted entitlement read or mutation finds
that the configured end instant has passed.

Sprint 10 manual renewal and immediate cancellation use the same verified
studio-role boundary and transactional/idempotent pattern. Renewal creates a
new Subscription and its allocation without rewriting the prior historical
Subscription or ledger. Immediate Owner/Staff cancellation requires a reason
and atomically reconciles each future confirmed Booking, linked reservation,
capacity update, ledger entry, and audit event; it does not create an Incident
or penalty. Each released credit then expires with its inactive owning
Subscription, cannot fund another Booking, and is not transferred. Exact schema
remains owned by that implementation slice.

Month-based Plan duration is explicit in the assigned historical terms rather
than inferred from a fixed day count. Trusted lifecycle operations compute those
Subscriptions' calendar-month expiry and pause periods in the verified Studio
timezone; fixed-day Subscriptions remain non-pause-eligible.

Sprint 6 attendance mutations use the same trusted server boundary: they derive
the studio and actor from the verified session, re-read the Slot, Booking,
Membership, and reservation in a transaction, enforce BR-07 role/window
eligibility, and atomically persist the factual outcome, credit consumption, and
required audit history. Client-supplied studio, trainer, customer, or booking
context is never an authorization boundary.

Sprint 7 extends only qualifying late-cancellation and no-show source
transitions under BR-08. Its trusted operations derive studio, actor, and
authority from the verified session; use deterministic source identity to make
Incident creation and threshold evaluation idempotent; preserve source history;
and write required audit events without another credit movement. Owner-only
policy/waiver/reversal actions and Staff read-only queries remain tenant-scoped
and bounded. Exact schema, indexes, and implementation details remain owned by
that slice.

### Query and UI state

Attendance roster queries constrain both the verified tenant's Slot and eligible
booking statuses before fifty-entry pagination. The declared `bookings`
`slotId`/`status` index supports this query. Cursor ownership is checked against
the selected Slot; booking-ID cursor order remains independent of per-page name
sorting. Customer profiles are loaded only for the displayed page. Complete
small classes derive their counts locally; larger/paged classes use status
aggregations for whole-class totals, without fetching cancelled history. Display
metadata does not authorize attendance changes, which retain fresh transactional
checks and the existing ledger/audit operations.

Firestore read-budget implementation is documented in `FIRESTORE_READ_AUDIT.md`.
Server Component reads share `lib/firebase/reads.ts`: document snapshots are
memoized only within one request, using full tenant-scoped paths. Authorization
is checked afresh for each protected request; successful roles are never cached
globally or trusted from browser storage. Transactions always read current data.
There is no workspace polling or focus/visibility-driven refresh. Opening pages,
explicit Refresh, and successful targeted Server Action invalidation load data.
History/directory pages use cursor pagination; schedule reads follow the selected
studio-local calendar period. No browser Firestore listeners are installed.

Trainer reads use indexed trainer/status/`startsAt` queries with studio-local
calendar bounds and 25-slot cursor pages. History has an exclusive today-start
upper bound; Upcoming begins at tomorrow's studio-local midnight. Cursors from
another trainer or period reset to the first page. The independent home feature
uses published live-session and nearest-future queries, so list pagination cannot
hide the current/next class. Only displayed schedule cards request roster counts;
Attendance loads the selected page's rosters without those duplicate aggregations.
This changes the read model only: BR-07/15/16 authority, attendance actions and
Slot lifecycle/audit behavior remain unchanged. Required indexes are declared
in `firestore.indexes.json` and must be deployed with the application rollout.

Staff membership boards paginate tenant-owned customer Memberships, then resolve
the owned active/latest Subscription pointer, with bounded indexed fallbacks
for legacy records. Name/email/plan search consumes at most 100 customers per
request and returns a continuation even when that section has no matches.
This preserves one current row per customer without scanning renewal history.
Customer subscription history orders by `startsAt` with document-ID tie-breaking;
its composite index is declared in `firestore.indexes.json`. A selected historical
Subscription is fetched independently, scoped to the verified studio and any
explicit customer context. Ledger pagination retains the board's search/cursor.
Read-time lifecycle transitions continue through the existing audited operations
under BR-09–11 and BR-17; the read-model correction introduces no new business
mutation or audit-event type.

TanStack Query will own remote client state when Firebase reads are introduced; local UI state remains in components. Keep optimistic updates limited to flows with clear reconciliation behavior. UI routes should include route-level loading and error boundaries when they begin fetching real data.
