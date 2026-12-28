# Commercial capacity Phase 6 verification and rollout

Authority: BR-26 and D-COM-01–04. This runbook records verification and release
gates; operational rules remain in BUSINESS_RULES.md.

## Current execution boundary — 8 December 2026

The product owner authorized Phase 6 verification and subsequently authorized
migration/reconciliation tooling with local emulator application. Enforcement
stays disabled until the required approvals. No production studio/project was
selected, and no production application, deployment, limit assignment or
enforcement change is authorized. The new tooling hard-rejects production writes;
the existing read-only dry run remains separate.

## Migration and reconciliation tooling

`scripts/reconcile-commercial-usage.mjs` provides start, step, status, restart
and cancel commands. `scripts/lib/commercial-migration.mjs` implements their
transactions. Every command requires an explicit demo project, studio, run and
active platform-operator fixture UID. Start also requires a reason and explicit
confirmation that all relevant writers use protocol version 1. A CLI batch is
bounded to 1–200 atomic steps (25 by default). Status is read-only and returns
bounded exception evidence, progress and whether the result is still current.

All commands require `--emulator-only`, a local Firestore emulator address and
matching `FIREBASE_PROJECT_ID=demo-...`. Validation occurs before SDK initialization;
the engine also verifies the actual SDK project and local process environment on
every call. There is no production-approval flag, coverage-publication command or
enforcement toggle. Real application will require a separately reviewed/approved
release change, not a forged or loosely scoped approval argument.

Use disposable local fixtures with an active `platformAdmins/{actorUid}` record.
The CLI never creates platform authority or changes normal-user Membership roles.
Do not load real credentials or `.env.local` for emulator tests.

```powershell
$env:FIREBASE_PROJECT_ID = 'demo-studioflow'
$env:FIRESTORE_EMULATOR_HOST = '127.0.0.1:8096'
$migrationTarget = @(
  '--emulator-only', '--project=demo-studioflow',
  '--studio=YOUR_FIXTURE_STUDIO', '--run=YOUR_RUN_ID',
  '--actor=YOUR_ACTIVE_PLATFORM_FIXTURE_UID'
)
node scripts/reconcile-commercial-usage.mjs @migrationTarget --command=start --confirm-writers '--reason=Reviewed local writer protocol deployment'
node scripts/reconcile-commercial-usage.mjs @migrationTarget --command=step --steps=25
node scripts/reconcile-commercial-usage.mjs @migrationTarget --command=status
```

Repeat step to resume a persisted checkpoint. Reissuing start with the same run
and reason does not reset work. Reusing a run with changed intent is rejected;
only one run per studio can be active. Concurrent resume calls serialize through
the run document. Restart starts another verification cycle while retaining
contribution markers, earlier pass evidence and exceptions. Cancel releases the
active-run slot, retains all counters/metadata/history and leaves coverage pending.
Cancellation replay is idempotent. Current platform authority is rechecked in
each transaction, including resume, cancellation and status calls.

### Online accounting and reconciliation

Live metering now uses `studios/{studioId}/usage/migrationGuard` through the shared
`lib/commercial-usage-guard.mjs` primitive. It stores schemaVersion 1, independent
bookingRevision/membershipRevision and optional activeRunId. Booking creation,
MOVE/terminal settlement and membership initialization/count changes advance the
corresponding revision in the original domain transaction. Callback-local guard
contexts prevent abandoned SDK attempts or bulk settlements from reusing staged
state. Guard corruption aborts rather than silently assuming a fresh baseline.

Before any real migration, deploy this protocol to **all** writers and retire older
versions. The protocol does not fence direct Admin SDK imports or console edits
that bypass it. The operator's writer confirmation is an operational prerequisite,
not evidence that an uninspected deployed environment is already compatible.

Each backfill transaction advances one document-ID checkpoint and validates the
complete reservation funding group before adopting its root. Funding/ownership,
reciprocal MOVE links, original time/timezone, source outcomes and existing shared
markers are checked using the original dry-run analyzer. One funding group is
bounded to 128 records; larger or contradictory groups become review exceptions.
An untracked legacy root gets attribution/contribution metadata and its retained
unit atomically with its monthly delta, progress and audit. Existing live markers
are reused rather than counted again. Cancelled roots contribute no positive unit.
No slot capacity, Booking status, credit balance, ledger or Incident is rewritten.

Existing complete baselines with missing contribution evidence are not treated as
zero. Invalid original attribution, foreign funding, broken/orphan lineage, malformed
markers and unresolved contribution contradictions stay review exceptions. A
corrupt month counter cannot be used as an assumed zero for an untracked root.
An already marked, provable baseline can be reconciled from exact source totals.

Membership reconciliation uses full active-role aggregation inside guarded
transactions, repairs the current snapshot and stale/missing contribution metadata,
and retains previous snapshots/markers in audit evidence. Missing markers are never
interpreted as missing source Memberships. Role/status changes racing reconciliation
contend on both the existing counter/member and the shared revision guard.

A verification cycle records both guard revisions, revalidates source lineages one
checkpoint at a time and stages expected monthly totals in its own namespace.
Counter reconciliation begins only if all source exceptions are clear. Every
absolute month repair rechecks the captured revisions and the current month
document in its transaction. Expected months and extra stored months are both
visited; proved extra counts become explicit zero with audit. Invalid month keys
are retained as review exceptions rather than deleted or renamed silently.

Live activity during verification invalidates the cycle before a stale repair can
commit. A new backfill/verification cycle retains old evidence. This conservative
verification pass needs an interval without relevant usage changes; use bounded
batches and a quieter verification window for busy studios. It does not pause
normal studio operations or claim that an interrupted scan is a complete baseline.

`ready_for_review` means the internal reconciliation passed at the recorded
revisions. It does **not** mark booking coverage complete, approve a migration,
assign headroom/plan limits, or enable enforcement. Later activity makes readiness
stale until another pass succeeds. Monthly totals stay hidden on ordinary usage
pages while migration is pending. An owner-approved publication operation remains
separate future work.

### Persisted operator evidence

Runs live at `studios/{studioId}/commercialMigrations/run-{runId}` with scope,
reason, creator/timestamps, writer protocol, state, cursor, cycle, captured guard
revisions and cumulative progress. Expected totals are under
`verificationPasses/{cycle}/months/{YYYY-MM}`. Run-local exceptions and existing
`commercialMigrations/v1/exceptions` retain open/resolved evidence. Replacing an
exception's current explanation and resolving validated evidence append immutable
audit records rather than deleting earlier evidence. Bounded status pages show
twenty exceptions plus continuation availability; complete evidence remains stored.
Root adoption, membership/month repair, exception/resolution, start/restart,
invalidation, cancellation and successful reconciliation append tenant audit events.

## Local verification

### Migration tooling verification — 8 December 2026

The final isolated `demo-studioflow` emulator regression run passed 878 tests in
98 files. One opt-in live-email file (3 tests) was intentionally skipped, not counted
as passing or run against an external testing app. All 21 new migration checks
passed: three CLI/production-isolation tests and eighteen integration tests.

Coverage includes no duplicate root contributions after restart/concurrent resume,
unchanged financial records, correct terminal outcomes and MOVE lineage, real
cancellation/role-change races, an actual SDK callback retry after a committed live
booking, pre-commit rollback and post-commit response loss, complete role aggregation
beyond 200 members, stale-proof invalidation, historical counter repair, corrupt
guard and marker refusal, orphan/foreign funding, bounded long-lineage review,
scope/actor revocation, preserved cancellation state and the real CLI command runner.
Lint, production build/TypeScript and tracked diff whitespace checks passed.
No live migration, production read/write, final limit assignment or deployment ran.

This evidence supersedes the earlier missing-tool status for emulator application
only. Deployed-writer confirmation, production approval, coverage publication,
approved limits/headroom and enforcement release gates remain open.

Use an isolated `demo-studioflow` emulator with the checked-in Firestore rules and
indexes. The current local verification uses Firestore 8096, Auth 9096, hub 4416
and logging 4516. These are test ports, not deployment settings. Tests must not
load `.env.local` or real Firebase credentials. Preserve separate phase/test
processes; do not stop an emulator that belongs to another task.

Run the complete Vitest suite with `FIRESTORE_EMULATOR_HOST` pointing to that local
Firestore instance, then lint, TypeScript and the production build. Do not count
skipped emulator suites as verification. Record failed full runs separately from
subsequent isolated reruns. Existing concurrency tests cover retries and competing
booking, membership, promotion, fixed-allocation, alternative and closure writers.

`tests/commercial-rollout.emulator.test.ts` compares dry-run reconstruction against
live metering after MOVE, cancellation and independent rebooking. It checks that
repeated scans leave the entire tenant subtree unchanged and that ambiguous
history suppresses partial totals. REST checks exercise the deployed-equivalent
deny-by-default rules against direct reads and enforcement writes.

## Authenticated production-build browser checks

After automated tests finish, keep the local Auth/Firestore emulators running.
The browser harness seeds only disposable local records; its template fixtures
must not overlap a concurrent commercial test run in the same emulator.

```powershell
$env:FIREBASE_PROJECT_ID = 'demo-studioflow'
$env:FIRESTORE_EMULATOR_HOST = '127.0.0.1:8096'
$env:FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9096'
node scripts/verify-commercial-browser.mjs --emulator-only
```

The harness uses an ephemeral generated signing key and emulated Auth identities.
It starts the built application on `127.0.0.1:3106` and a loopback-only fixture
helper on `127.0.0.1:4176`. `/as/owner`, `/as/staff`, `/as/trainer`, `/as/customer`
and `/as/platform` install real emulated session cookies; application authorization
is unchanged. Add `?view=dashboard`, `?view=platform` or `?view=plans` for the
corresponding application route. Do not click a contact destination or trigger
email/provider actions during this check. Fixture capacity values are synthetic,
not approved plan defaults.

Check Owner card/detail, exact threshold text, approved message, optional contact,
recorded-month continuation, the platform template/selected-studio views, role
denials and unauthenticated access. Inspect 320px/390px mobile and desktop widths,
keyboard focus, labelled progress indicators, horizontal overflow and touch sizes.
The helper `/evidence` compares a complete fixture-subtree hash with its baseline;
reads must leave it unchanged and enforcement false. Evidence hashes contain no
session cookies or credentials. POST `/stop` records final evidence and stops the
temporary application/helper. Stop the owned emulators after verification.

These checks use the production build with emulators. They do not prove a deployed
environment's configuration, Firebase indexes, credential permissions or old-writer
retirement. A separate authenticated staging acceptance remains before release.

## Verification evidence — 8 December 2026

### Regression and reconstruction

- Initial full local demo-emulator run: 834 tests passed in 92 files, with no
  emulator suites skipped. It includes the three new dry-run/rules regressions.
- Harness isolation: four new guard tests passed separately. An intermediate
  focused run timed out during SDK startup; the guard now rejects invalid
  environments before dynamic SDK imports. Final targeted commercial run: 23/23
  passed across six files. This includes all seven new Phase 6 verification tests.
- A later public-cache race fix passed its three new regression tests alongside
  five PWA tests and four harness tests: 12/12 across three files. These run counts
  overlap and must not be summed as unique coverage. The complete 834-test suite
  preceded the final small CSS and public-cache changes.
- Read inventory reports no polling and no browser Firestore SDK reads. Production
  commercial source has no enforcement-enablement writer or browser toggle.
- Final lint, TypeScript, production build and tracked diff whitespace checks
  passed after the mobile/public-cache fixes. Temporary verification services
  were stopped after collecting matching fixture hashes and disabled-state evidence.

### Authorization and read-only browser behavior

- Owner dashboard/detail rendered correct studio snapshot and usage; Staff had no
  Owner card or usage navigation link. Staff, Trainer, Customer and platform-only
  accounts were denied the Owner detail route. Unauthenticated detail was denied.
- Owner history traversed 25 recorded months as 12/12/1 rows, without duplicates.
  Platform history traversed the same fixture as 20/5 rows. No current plan limit
  was assigned retrospectively to historical rows.
- Exact fixture 4/5 usage exposed 80 / Approaching limit; 2/2 and 5/5 exposed
  100 / Limit reached. The approved BR-26 copy and configured email contact rendered.
- Super Admin template and selected-studio views rendered. A zero override preview
  stayed explicit, and editing another value cleared review. No save was submitted.
- Browser fixture baseline/final hashes matched over all 35 tenant documents;
  `commercial.enforcementEnabled` remained false. No read created counter/audit data.

### Mobile and keyboard behavior

- Initial authenticated 320px/390px and desktop checks found no horizontal overflow;
  narrow meters stacked, labels/counts remained readable and keyboard focus visible.
- Contact was 44px high and platform Save controls exceeded 44px. The small Owner
  return-link target was fixed with a 44px minimum and explicit focus outline.
- After rebuilding, the authenticated screen loaded in native Chrome. The in-app
  browser connection was unavailable for the final return-link DOM measurement;
  repeat that exact measurement during staging acceptance.
- Chrome exposed the public-cache Response cloning race described in STATUS.md.
  Its delayed-cache/privacy regression passes; confirm an updated worker has no
  clone error on a fresh deployed browser load. Private routes remain network-only.

### Release result

Local verification supports continued development with enforcement off. It does
not approve migration application, real commercial limits, live deployment or
enforcement enablement. Missing implementation and approval gates remain below.

## Writer inventory to revalidate at release

- `lib/team.ts`: invitation acceptance/reactivation and membership lifecycle/roles
  use `prepareMembershipUsage`; pending invitations grant no usage or authority.
- `lib/provisioning.ts`: initializes the first Owner, contribution metadata, exact
  membership zero snapshot and complete empty booking baseline together.
- `lib/reservation-accounting.ts`: shared new-root, MOVE and resolution integration
  is consumed by booking, attendance, waitlist promotion, subscription cancellation,
  fixed allocation, alternatives and studio closure services.
- `lib/bookings.ts`, `lib/waitlist.ts`, `lib/fixed-allocation.ts`,
  `lib/fixed-alternatives.ts`, `lib/attendance.ts`, `lib/entitlements.ts` and
  `lib/studio-closures.ts`: verify all active deployed versions use this accounting.
- Direct Admin SDK imports, old app deployments, cron/worker deployments and manual
  Firebase edits require separate operator inventory. Repository review cannot
  establish that no older deployed writer is active.

There is no normal UI/server-action enforcement toggle. Commercial snapshots
initialize disabled; assignment refuses to overwrite an enforced configuration.
This is verification of the current code, not permission to edit live flags.

## Migration and production release gates — pending

- Select the exact target Firebase project, studio, current deployment versions
  and responsible operator. Verify live configuration still has enforcement off.
- Obtain approved template limits, explicit per-studio overrides and migration
  headroom/manifest. Unknown numbers must remain unknown under BR-26.
- Deploy all metering-compatible writers and retire older versions before backfill.
  Confirm deployed Firestore indexes/rules and worker routing separately.
- Run the existing explicitly targeted `migrate-commercial-usage.mjs --dry-run`
  under operator authorization. Retain exception evidence; an observational scan
  is not an atomic online migration or approval to publish complete coverage.
- The emulator-only resumable backfill and reconciliation tools now exist. Verify
  their deployed writer protocol, source evidence, crash/retry/cancellation/MOVE
  behavior and staging envelope before proposing production application. Production
  apply and coverage publication remain hard-disabled in the current tooling.
- Obtain migration approval after source/counter reconciliation and retained
  exception review. Pending studios continue existing operations without estimates.
- Run authenticated staging acceptance and deployment-specific read-only checks.
  Approve a limited studio rollout before any production changes.
- Enforcement enablement remains a separate explicitly approved, audited operation
  after all prior gates. The trusted enable/disable operation and its rollback
  verification are not implemented. Do not substitute direct console edits.
- Rollback must preserve bookings, credits, attribution, counters, checkpoints and
  audit history. Disabling enforcement must never delete usage or revert writers
  to versions that no longer meter live changes.
