# Commercial capacity implementation plan

Authority: BR-26 and D-COM-01–04. Operational rules live in BUSINESS_RULES.md.

## Phase 1 — infrastructure (completed)

- Configurable Starter/Growth/Pro schemas in `lib/commercial-logic.ts`. Drafts
  may have null defaults; active templates require three complete numeric limits.
- `lib/commercial.ts`: save templates and explicitly assign snapshots/overrides,
  with expected versions, platform authorization, operation receipts and audit.
- Extend existing receipt platform scope for the two commercial operation kinds.
- Optional template selection in existing provisioning. Unassigned onboarding is
  valid while templates are absent. No automatic template seeding or fabricated
  defaults. Every new commercial configuration has enforcement disabled.
- `lib/commercial-history.mjs` and `scripts/migrate-commercial-usage.mjs`: per-studio,
  read-only dry-run reconstruction with exception reporting. No apply mode.
- At the Phase 1 boundary no counters were initialized: it had no live writers, so initial
  zero counters could immediately become misleading. All configurations remain
  pending migration until later validated tracking/cutover.
- Full plan-management UI remains Phase 4; authenticated server action endpoints
  are provided now using the existing operation-issuance mechanism.

## Exact Phase 1 persisted shape

`platformPlans/{starter|growth|pro}` stores schemaVersion, planId, canonical name,
status (draft/active), version, defaults (null or maxCustomers/maxTrainers/
maxMonthlyBookings), createdAt/By and updatedAt/By. Limits are nonnegative safe
integers. Zero is explicit configured capacity, never a stand-in for unknown.

`studios/{id}.commercial` stores schemaVersion, revision, planId/planName,
templateVersion, templateLimits, overrides (three nullable fields), effective
limits, migrationState, enforcementEnabled, assignedAt/By, updatedAt/By.
Unassigned fields and unknown limits are null. Assignment snapshots defaults;
it never dynamically dereferences a newer template. Explicit reassignment must
supply the complete override set, expected studio revision/template version and
a reason. Phase 1 always writes pending_migration and false enforcement, and
refuses to overwrite an already enforced configuration.

Mutations use existing platformOperationReceipts and platformAuditEvents; no
duplicate history collection or expanded browser rules. The new services recheck
platformAdmins inside transactions, including committed receipt replays.

## Migration dry run

Run only when operator-authorized against an explicit target:

```powershell
node --env-file=.env.local scripts/migrate-commercial-usage.mjs --dry-run --project=YOUR_PROJECT --studio=YOUR_STUDIO
```

The project must match FIREBASE_PROJECT_ID. The command reads one studio, pages
members/bookings by document ID (200 per page), reads referenced reservations in
batches (100), and prints a JSON report to stdout. It has no write or apply mode.
Historical dates must come from root confirmedAt and recorded timezone, with
matching reservation evidence and reciprocal MOVE links. Exceptions suppress
all monthly totals/attributions; pending_migration is a report result only and
is not written to an existing studio by this read-only command.

Reports are observational scans, not atomic cutover snapshots. Revalidate during
later online migration. Final numbers/headroom are supplied by an approved
manifest later; this command does not propose or assign commercial limits.

## Phase 2 — membership usage (implemented locally; enforcement disabled)

- `lib/membership-usage-logic.ts` computes role contributions and validated deltas.
- `lib/membership-usage.ts` prepares all reads before staging counter, contribution
  marker and usage-audit writes in the caller's membership transaction.
- `acceptTeamInvitation` and `updateTeamMembership` cover the existing lifecycle
  and role/profile operations. Existing authority, index, invitation and fixed
  configuration wake behavior is retained. No email verification is introduced.
- No capacity checks run in this phase, regardless of configured numeric limits.
  No operation enables enforcement or changes the commercial migration state.
- Newly provisioned studios initialize exact zero counts alongside their first
  owner membership. Legacy studios initialize from two transactional aggregate
  queries on the first membership mutation, then apply that mutation's delta.
  Competing first mutations contend on the shared counter document and retry.
- This replaces the proposed member-by-member baseline backfill with an exact
  transactional snapshot: existing unmarked members are already included. A
  missing marker must not be interpreted as a zero prior contribution.
- `getStudioMembershipUsage` is an Owner-only server DTO for later UI work. It
  returns tracked counts or exact transactional aggregates for untouched legacy
  studios. Reads never persist counters or start migration.
- Invalid counters/contradictory contribution markers abort atomically rather
  than clamping counts or silently hiding drift. Later reconciliation remains
  separately audited work. Existing studios are not batch-migrated by a script.

### Phase 2 persisted additions

`studios/{id}/usage/current`: schemaVersion (1), activeCustomers, activeTrainers,
revision (positive safe integer), membershipState (ready), initializedAt,
initializationSource (provisioning/transactional_membership_snapshot), updatedAt.
Counts are nonnegative safe integers. No booking counter is stored here.

`studios/{id}/members/{uid}.commercialContribution`: schemaVersion (1), customer
and trainer booleans. Existing members acquire markers as they are mutated;
aggregate initialization covers all memberships, not just marked members.

Usage changes reuse tenant auditEvents (`commercial.membership_usage_initialized`
and `commercial.membership_usage_changed`) with actor, target member, before/after,
delta and trusted timestamp. Neutral retries/profile changes do not change the
counter revision or add usage-change events. Existing domain audits remain intact.

All membership writers must be upgraded before treating counters as operationally
authoritative. Direct Admin SDK imports/older deployments can bypass application
tracking and require a source-count reconciliation. Browser Firestore stays denied.

### Phase 2 verification — 4 December 2026

- Full local demo-emulator regression run: 736 tests passed in 78 files.
- New coverage: 4 unit tests and 12 emulator integration tests covering membership
  lifecycle/roles, invitation acceptance/reactivation, exact legacy initialization
  beyond directory-page limits, concurrent first activations, lost responses,
  rollback, read-only access, invalid data and tenant isolation.
- Provisioning regression now verifies exact initial membership counters while
  retaining unset commercial limits and disabled enforcement.
- TypeScript, lint and production build passed. A readable team/invitation error
  message handles usage-verification failures without exposing an internal code.
- No live Firebase data changes, deployment or Phase 3 implementation. Stop at
  Phase 2 for product-owner review; commercial enforcement remains disabled.

## Phase 3 — booking usage (implemented locally; enforcement disabled)

- Shared reservation-accounting integration, immutable original attribution and
  one root contribution per reservation lineage.
- Monthly documents, cancellation adjustments, MOVE propagation and bulk deltas.
- Cover booking, waitlist promotion, fixed allocation, alternatives, attendance,
  immediate subscription cancellation and studio closure.
- Keep blocked promotion/allocation recoverable, without new waitlist entry gates.

### Phase 3 implementation and exact persisted shape

`lib/booking-usage-logic.ts` validates attribution and calculates studio-local
months/deltas. `lib/booking-usage.ts` prepares metering reads and stages writes
inside the existing authorized reservation transactions; no new public mutation
endpoint, credit ledger or operation receipt family is introduced.

`studios/{id}/bookingUsage/{YYYY-MM}` stores schemaVersion (1), activeBookings,
revision, countingBasis (tracked_reservation_roots) and updatedAt. Values count
tracked root contributions, not Slot capacity or remaining reserved credits.

Every metered Booking has `commercialAttribution`: schemaVersion (1),
rootBookingId, originalConfirmedAt (Timestamp), confirmationMonth and timezone.
Only the root has `commercialContribution`: schemaVersion (1), counted, and on
release releasedAt/releasedByOperationId. The release identity refers to the
existing settlement ledger operation. Existing Booking, receipt, audit and credit
history remain authoritative and retained.

New root confirmedAt and originalConfirmedAt share one trusted server timestamp
sampled inside the transaction attempt. Its month uses the Studio document's
timezone, not the Slot's display timezone. Successor creation timestamps retain
their own meaning while attribution is copied unchanged through MOVE history.
The dry-run analyzer now respects validated explicit attribution when present.

Newly provisioned studios have `bookingUsageState`: schemaVersion (1), coverage
(complete), trackingStartedAt. Empty older studios can initialize that state
transactionally after a bounded Booking existence query. Nonempty older studios
start with coverage pending_migration; no historical baseline is guessed or
silently labelled complete. Commercial migration status and enforcement approval
remain separate and are never promoted by booking tracking.

Existing held reservations use the financially validated original root and
reciprocal lineage. Proven legacy attribution can be adopted on mutation: one
retained root becomes tracked once; cancelling an untracked root contributes
zero rather than subtracting from an unseeded counter. This is migration adoption,
not another reservation/credit unit. Full historical reconciliation stays in
Phase 6. Ambiguous attribution records a deterministic exception under
commercialMigrations/v1/exceptions and marks coverage/global commercial migration
pending, preserving the existing cancellation/MOVE/attendance operation. It does
not estimate a month or expose a partial total. A claimed complete baseline with
missing root contribution evidence also becomes pending rather than double counted.

`getStudioBookingUsage` is an Owner-only server DTO for later UI. It returns null
activeBookings for pending coverage and exact month counts (including zero for
an absent month) for complete coverage. It performs no writes. All pre-cutover
history must be reconciled before a nonempty historical studio is marked complete.

Bulk subscription cancellation supplies a shared per-attempt batch context to
readHeldReservation. Month deltas accumulate across all reservations before the
transaction commits; no last-write-loses-decrements behavior. The batch is created
inside the callback, never cached globally by SDK Transaction identity, because
the SDK can reuse a Transaction object across callback retries.

Corrupt tracked counters fail atomically with a readable error; receipts prevent
replays from repeating business effects. Usage changes commit with root metadata,
existing settlement/Booking changes and existing domain audit. Direct Admin SDK
imports/old writers remain a cutover/reconciliation concern as described in Phase 6.
No commercial capacity checks, module gates, billing or migration apply mode
are added. No Studio is automatically deactivated or given commercial headroom.

### Phase 3 verification — 4 December 2026

- 5 new unit tests passed for studio timezone/month boundaries, DST, attribution
  validation, unit deltas and reconciliation using explicit attribution.
- 19 new emulator tests passed for confirmation/replay, both cancellation types,
  cross-month MOVE/cancellation, independent rebooking, attendance/corrections,
  bulk releases and callback retries, waitlist promotion, concurrency, rollback,
  historical coverage/ambiguity, owner read access and corrupt tracked counters.
- Existing fixed-allocation, alternative-confirmation and studio-closure suites
  now directly assert root contributions and monthly counter effects.
- Focused booking usage/shared accounting run: 41/41 passed before additional
  edge tests. Final full regression: 759 passed / 1 failed out of 760 in 80 files.
  The failure was a Firestore ABORTED transaction lock timeout in the existing
  planned-alternative exclusion test, not a failed usage assertion.
- Fresh isolated rerun of the complete affected alternative-booking suite:
  32/32 passed, including the timed-out test, with no source/test changes:
  `firebase emulators:exec --only firestore --project demo-studioflow "npx vitest run tests/fixed-alternatives.emulator.test.ts --maxWorkers=1"`.
  This is separate rerun evidence; the full run is not reported as wholly passing.
- Lint, TypeScript, production build and diff whitespace checks passed.
- No real Firebase changes, production migration, deployment or Phase 4 work.
  Enforcement stays disabled. Stop at Phase 3 for product-owner review.

## Phase 4 — Super Admin per-studio UI (implemented locally)

- Template forms, assignment previews, overrides, selected-studio Plan & Usage,
  warnings and cursor-paginated monthly history.
- Platform-wide aggregate dashboards explicitly deferred to a later separately
  implemented paginated design; never sum only a visible studio page.

### Phase 4 implementation

- `/super-admin/plans` displays Starter/Growth/Pro, including unconfigured draft
  slots without fabricated limits. Forms save complete defaults or null drafts,
  require review confirmation, and preserve assigned studio snapshots on edits.
- Existing paginated studio rows link to `/super-admin/studios/{studioId}` for
  Plan & Usage. The page shows current assigned snapshot/effective limits,
  independently verified usage and resource statuses under BR-26.
- Assignment previews explicitly use the selected current template version and
  overrides. A changed version is called out against the saved assignment. Every
  field change clears review; a reason and explicit review are required on save.
  Blank overrides use selected defaults; zero remains explicit zero. Below-usage
  proposals warn that existing records are preserved. No enforcement control exists.
- Existing receipt-backed services/canonical intents are retained. Flat form
  adapters in commercial-presentation.ts normalize fields for both issuance and
  commit. The original issued-operation hook is unchanged. Commercial forms use
  explicit transition dispatch to preserve reviewed values after handled transport
  errors instead of automatic native action resets. Retrying unchanged values
  reuses the receipt; optimistic revisions reject stale operator updates.
- `lib/commercial-views.ts` is a separate, transactionally reverified platform
  read boundary, never an Owner impersonation or browser tenant authorization.
  It reuses the internal membership snapshot reader without writing counters.
  Current booking month uses the selected studio timezone; pending coverage never
  exposes tracked partial counts as full totals. Read DTOs contain no SDK objects.
- Monthly history uses ascending document-key scans, 20 rows plus one lookahead,
  and a month cursor scoped to the selected studio. Oldest months appear first.
  This runtime rejects descending key scans; no new schema field/index, full-history
  read or guessed backfill is used to emulate descending pagination.
- Explicit refresh, accessible progress/status text, keyboard-scrollable history,
  touch-size controls, responsive columns, empty/pending/loading/error states and
  protected route redirects complete this phase. Resource errors do not display
  placeholder counts. Customer/trainer history is not inferred from booking months.
- Per-studio services read no platform aggregates. Owner dashboard/UI (Phase 5),
  production migration/enablement, billing and module controls remain out of scope.

### Phase 4 verification — 4 December 2026

- Full local demo-emulator regression run: 831/831 tests in 91 files passed,
  including all 26 new Phase 4 tests across presentation, actions, routes,
  accessible UI, interactive retry behavior and platform-authorized reads.
- Coverage includes exact membership counts beyond 200 records, stored snapshot
  isolation, pending-history suppression, 20-row monthly cursor continuation,
  tenant/revocation guards, blank versus zero limits, reviewed overrides and
  receipt reuse after an uncertain response. Existing cancellation/reschedule
  accounting and commercial concurrency tests also passed.
- Lint, production build/TypeScript and tracked diff whitespace checks passed.
  Local production-server requests to both new protected routes redirected to
  login without rendering private controls. Authenticated browser acceptance
  remains a rollout check; no live Firebase data or deployment was involved.
- Enforcement remains disabled, platform aggregates remain deferred, and this
  Phase 4 implementation is stopped for review. Independent existing work in
  the shared tree was preserved.

## Phase 5 — Owner visibility (implemented locally)

- Owner-only card/detail route, accessible progress indicators, history and
  configurable optional contact destination. Read-only service authorization.

`/studio` includes an Owner-only Plan & Usage card; `/studio/usage` provides
the detailed view and twelve-month cursor pages of recorded booking usage.
`lib/owner-usage.ts` rechecks current active Owner Membership and Studio inside
a read-only transaction before reading configuration or usage. It reuses exact
Membership Usage snapshot/aggregate reads. Pending booking coverage suppresses
both current totals and all monthly history under BR-26. No read writes counters,
audit events, migration state, configuration or enforcement.

Thresholds and the approved shared capacity message follow BR-26. Progress bars
include accessible resource labels, bounded numeric values and exact count/status
text; unknown totals/limits use explanatory text instead of invented progress.
Historical rows do not compare past usage against current plan limits. History
uses the existing ascending document-key index with a bounded thirteen-record
query (twelve visible and one lookahead), in explicitly labelled oldest-first order.

Optional deployment setting: `PROSPERA_CAPACITY_CONTACT_URL` accepts an HTTPS URL
or a plain `mailto:address@example.com`. Missing/invalid settings omit the contact
link while retaining the required message. Credentials, insecure protocols and
email query parameters are rejected. This setting is server-only; there are no
payment links, automatic upgrades or self-service commercial mutations.

Phase 4 continues independently; Phase 5 adds no platform configuration UI.
Authenticated staging checks and production rollout remain in Phase 6.

Local verification on 4 December 2026: all ten focused UI/unit and emulator tests
passed in an isolated demo emulator. They cover exact status boundaries, accessible
counts, shared copy/contact validation, denied/revoked/inactive authority, tenant
scope, read-only tracked/legacy usage, pending history and cursor continuation.
The existing membership/booking usage suites also passed 31 tests. Responsive
component fixtures passed browser layout inspection at 320px, 390px and 1024px.
Lint, TypeScript, the final production build and diff whitespace checks passed.

## Phase 6 — local verification completed; rollout pending

The subsequent tooling slice implements the emulator-only CLI at
`scripts/reconcile-commercial-usage.mjs`, checkpointed root adoption, guarded
membership/month reconciliation and retained exception/audit evidence under BR-26.
The shared live writers now advance the revision protocol documented in
COMMERCIAL_CAPACITY_RELEASE_RUNBOOK.md. Production apply, migration publication
and enforcement remain disabled pending separate approval and release work.

Tooling verification: all 21 new tests passed in the full local emulator regression
(878 passed, 3 opt-in live-email tests skipped). Lint and production build/TypeScript
passed. See the release runbook for exact coverage and operational prerequisites.

Phase 6 verification is authorized on 8 December 2026 with enforcement disabled.
Local regression and authenticated emulator browser checks are recorded in
COMMERCIAL_CAPACITY_RELEASE_RUNBOOK.md. Production apply, coverage publication and
enforcement enable/disable remain unimplemented. Production deployment,
actual commercial numbers/headroom and migration approval are still pending;
local verification is not approval to enable enforcement or publish migrated totals.

- Deploy metering-compatible writers before online backfill; retire old writers.
- Booking backfill uses resumable per-contribution transactions and shared markers
  with live writers. Membership counts use the Phase 2 aggregate baseline and
  revision-checked reconciliation; never overwrite totals from a stale scan.
- Preserve exceptions and checkpoints; pending studios retain existing behavior.
- Reconcile with revision checks, approved manifest/headroom, emulator races,
  regression/security review and production-build browser acceptance.
- Only after approved numbers and accurate migration, enable enforcement through
  an explicit audited operation. Rollback disables enforcement, retaining history.

## Phase 1 verification

Unit tests cover configuration validation, null limits, overrides, historical
attribution/cancellations and dry-run target guards. Local emulator tests cover
template assignment/isolation, receipts, stale/concurrent changes, authority and
provisioning before commercial numbers are available. Existing regression tests,
lint, typecheck and build remain required. No production migration is authorized.

Final local verification on 4 December 2026: lint, TypeScript and production
build passed. The final frozen-source emulator run passed 720/720 tests in 76
files, including 9 commercial unit tests and 7 commercial emulator tests.
Template propagation isolation, concurrent revision protection, role/revocation
guards, receipt replay/conflicts, unset-limit provisioning and a 205-member
paginated dry run all passed. Firebase data was accessed only in local demo
fixtures; production/browser rollout validation remains in Phase 6.
