# Fixed Weekly Schedules — Slice 6 release evidence

2026-11-26. D-FWS-01–22 remain authoritative in the approved Fixed Schedule
documents. This runbook adds technical verification, not business approvals.
**Local construction is distinct from release authorization. No deployment,
production flag change or provider send was performed for Slice 6.**

## Execution and bounded recovery

- `/api/internal/fixed-generation`: GET, Node runtime, 60-second declared maximum;
  CRON_SECRET Bearer authentication, constant-time comparison, minimum 32 characters.
  Browser tenant parameters are ignored. Materialization starts at most five owners
  with a 20-second cooperative budget; allocation starts at most ten owners within
  the shared 45-second budget. Every effect transaction rechecks Studio gate and
  the owner generation/token/lease. No synthetic Staff Principal is used.
- `/api/internal/fixed-recovery`: same authentication, declared 120-second maximum;
  up to five closure owners within 35 seconds, then up to three notice owners
  within 70 seconds from invocation. Existing approved closure reconciliation and
  notices remain runnable with generation disabled. Email remains outside money
  transactions. Sending uncertainty is still Staff review, not a blind resend.
- `vercel.json` declares both routes every 15 minutes. Existing minute-based
  festival/waitlist routes are preserved. A declaration is not an installed timer.
- Successful relevant Server Actions schedule scoped generation via Next `after()`.
  Booking, entitlement, weekly setup/alternative, relevant queue/schedule/team and
  Studio lifecycle changes use authenticated authority before dispatch. Work is
  durably staged in the source transaction; an aborted `after()` does not lose it.
  These callbacks do not send mail. Known direct service callers and external
  Firebase Auth console changes rely on periodic discovery unless their caller
  also schedules this accelerator.
- Relevant Studio configuration coalesces two embedded sweep markers. Each sweep
  transaction reads at most 21 owners, wakes at most 20 and checkpoints the last
  processed ID. A newer change resets that cursor/generation atomically. Allocation
  effects do not wake Series scans, avoiding self-triggered materialization loops.
- Each materialization transaction processes one studio-local date, uses the
  existing reviewed placement/trainer protocol and deterministic Slot ID, and
  advances its cursor atomically. At most 29 calendar-date attempts per claim;
  exclusive 28-calendar-day instant horizon is retained. Current-time checks skip
  dates that elapsed during recovery. Timezone drift resets the cursor for review.
  Future-effective revisions do not edit already-materialized Slots.
- Checkpoints store `[windowStartMs, dateOffset, timezone]` in existing owner work
  cursor. Recovery reclaims only expired leases. A completed pass clears the cursor
  and schedules another pass in 15 minutes; a paused/ended current Series can settle
  complete until relevant configuration enqueues it. Interrupted passes remain due.
- Deadlines are cooperative limits on starting work, **not hard SDK or SMTP
  timeouts**. Hosting termination is handled through durable leases/checkpoints;
  its actual behaviour must be verified in the target environment.

## Query and cost evidence

Local `firestore.indexes.json` contains prospective composite indexes for:

- Global AND Studio-scoped Series/allocation due-state scanners.
- Active generation-enabled Studio allocation/Series sweep discovery.
- Global/scoped Slot closure due-state scans and completed closure history.
- Global/scoped email due-state scans and customer/Staff notice lists.
- Customer occurrence lists/open-offer reconciliation, preferred same-day Class
  alternatives, exact confirmed Booking lookup and automatic overlap checks.

Existing Slot/trainer/time, waitlist, subscription and flexible-booking indexes
remain. Single-field date/revision/name queries use normal indexes. No field
exemptions, rules, firebase.json, deployed indexes or production data were changed.

Emulator tests check declaration presence and execute query shapes. The emulator
does **not** prove a deployed composite is Ready or that index scanning is cheap.
Use production-like staging Query Explain for each actual shape (including equality
ordering and multiple ranges); compare with deployed indexes before activation.
Keep the explain output, billing/read metrics, fixtures and target identifiers.

Allocation revision reads now cache immutable pages only inside one transaction
attempt. Fourteen dates with one applicable version use one revision query rather
than fourteen. New SDK attempts get a new cache. Existing 20-row pages/100-revision
review guard remain; excessive history fails for review, never guesses a pattern.
Candidates remain capped at 128 with the existing per-pattern selection guard.
Per-effect Slot/Booking/funding/offer/queue reads remain fresh and transactional.
These are finite safety budgets, not measured multi-Studio throughput promises.

R-13 volume evidence exercises the existing immediate cancellation transaction
with 128 held reservations, original ledgers, recovery intents and receipt replay.
It does not impose a new customer booking limit or prove unbounded volume safe.
Larger histories, MOVE chains and concurrent traffic still need staging measurement.
Use current [Firestore request/transaction limits](https://firebase.google.com/docs/firestore/quotas);
do not assume a generic old 500-write transaction limit or treat emulator success
as proof of request size, transform, contention or billed-index safety.

## Acceptance evidence map

Canonical tests only; `.vercel` generated copies are excluded. Exact executed
commands/counts/results belong in audit §7o, not inferred from this checklist.

- AC-01/02/03/14/15/16/20/21: `fixed-foundation`, `fixed-setup`,
  `fixed-allocation` emulator suites plus `fixed-schedule-contracts` and
  `fixed-setup-time`; authority, state, horizons, ordinary accounting and ID guards.
- AC-04–13, AC-17–19: allocation, reservation-accounting, subscription-renewal,
  booking/membership, attendance, waitlist/recovery and operation-intent/concurrency
  suites. These preserve ordinary lifecycle and R-01/02/03 invariants.
- AC-22: setup/alternative/closure render and action suites plus the outstanding
  authenticated touch/focus/browser verification gate below.
- AC-23–37: `fixed-alternatives.emulator`, related action/UI suites and allocation
  tests; explicit consent, transactional expiry, attribution and manual/promotion
  interaction. No automatic alternative or waitlist enrollment.
- AC-38–40: `studio-closures.emulator`, `booking-notice-email`, closure action/UI
  suites; explicit changes, original funding, barrier, recovery, notice retries and
  uncertainty. Mock provider evidence is not inbox delivery evidence.
- Slice 6 runtime emulator/routes/config tests: unattended trusted caller, paired
  generation phases, cursor/lease recovery, tenant-scoped acceleration, bounded
  fanout, default-off rollback and local declaration coverage.
- `fixed-cancellation-volume.emulator`: R-13 measured 128-reservation envelope.
- UI unit/render tests and build do not replace authenticated mobile/browser
  acceptance. No full AC end-to-end acceptance is claimed from this map alone.

## Release gates — still required, not executed here

The subsequent read-only preflight (audit §7p, 2026-11-26) checked live hosting
metadata and the testing index/Studio inventory only. It found Hobby/no registered
crons, 17 absent testing index declarations, and missing project-level Preview
CRON/SMTP variables. It did not deploy, send mail or enable generation. The
procedural gates below remain pending except for that explicitly scoped evidence.

Subsequent authorized protected Preview deployment is recorded in audit §7q:
39/39 testing indexes Ready, five Preview-only worker/SMTP secrets, deployment
`dpl_G4evXJckbrbU7TfYT6rFYU18xyAw` Ready, protection/environment/access smoke checks
passed, production deployment unchanged and testing generation off. Local SMTP
authentication succeeded without sending mail. These resolve the testing setup
barriers only. No native cron was installed, no hosting upgrade occurred, and
authenticated worker/browser/provider/load/rollback acceptance remains pending.

1. Name the authorized nonproduction Firebase project, hosting target and test
   Studio; inventory local source revision, credentials and data ownership. Historical
   Preview URLs/index evidence in STATUS.md do not prove this new release ready.
2. Confirm hosting supports both declared durations and 15-minute timers. Historical
   STATUS.md records Hobby cadence rejection and Preview-only manual recovery;
   never relabel those checks as unattended execution. Current Vercel guidance:
   [cadence limits](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing),
   [cron execution, failures and concurrency](https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs).
   Hosted cron does not automatically retry failed executions; durable work must
   remain discoverable on the next tick. No external queue is required by source.
3. With separate deployment approval, deploy the staged indexes/handlers to that
   target; wait for every required index to be Ready. Capture authenticated route
   invocations and rejected missing/wrong secrets, actual scheduled ticks across
   multiple intervals and a deliberately interrupted/resumed claim. A repository
   cron entry or a successful manual GET is insufficient timer evidence.
4. Measure production-like tenant/Series/customer/selection/revision cardinalities,
   cancellation volume, index entries read, oldest due age and processing latency.
   Verify backlog drains at the actual cadence within approved notice/horizon rules.
   If it does not, adjust bounded batching using evidence before enabling; never
   silently reduce business horizons or notice. Global due queues process finite
   batches and may need additional invocations at real load.
5. Run authenticated Staff/Customer/mobile acceptance across the evidence map,
   normal flexible booking, renewal rebind, pause, full offers, consent, cancellation,
   attendance and revoked/cross-tenant access. Use an explicitly authorized email
   test recipient/provider; capture inbox delivery, rejection, uncertainty review and
   failure alerts. A mocked SMTP result is not this evidence.
6. Inspect due work read-only, without exposing credentials or email bodies:
   `node --env-file=<approved-env> scripts/inspect-fixed-readiness.mjs --project=<explicit-project> --studio=<explicit-studio>`.
   It refuses an environment project mismatch, reports a bounded due sample/oldest
   age and gate/sweep state, and writes nothing. Run against a live project only
   with the authorized environment. This tool was not run against cloud data here.
7. Obtain explicit activation approval after the evidence is reviewed. Default
   missing/false/malformed `fixedScheduleGenerationEnabled` remains off. Set true
   only for the approved Studio using trusted administrative access; mark both
   Studio sweeps pending with new generations and cleared cursors atomically, so
   configuration saved while disabled is reconsidered immediately. No public/client
   toggle or guessed Principal is added by Slice 6.

## Rollback drill

In the authorized test environment, set that Studio's flag false with trusted
administrative access. Invoke generation during an in-flight and a subsequent
claim; prove fresh effect transactions cannot reserve/create Slots after observing
the disabled gate. Preserve existing Bookings, ledger/receipt history, occurrences,
offers, work and configuration. Do not bulk-delete or automatically cancel them.
Confirm normal customer management/attendance and already-approved studio closure,
in-app notices, email retries/review remain usable. Re-enable only with approval,
fresh sweeps and renewed eligibility checks. Local emulator evidence covers the
gate and preservation; real hosting interruption/rollback remains a release gate.

No scheduler, gate, flag, audit tool or runbook authorizes a deployment or a live
generation rollout. Stop after local Slice 6 evidence and report remaining gates.
