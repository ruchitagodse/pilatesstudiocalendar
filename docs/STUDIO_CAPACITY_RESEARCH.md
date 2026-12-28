# StudioFlow capacity and reliability research

Review date: 4 November 2026. Target: Pilates studios with 100–200 members each, with several studios sharing the application.

Follow-up implementation: the membership/credit/pause record-window correction,
independent history pagination and test-discovery exclusion are now implemented
locally. See `STATUS.md`. Index deployment and browser verification remain
pending. Trainer period filtering, pagination and independent current/next
session selection are also implemented locally. The findings below retain the
reviewed baseline. Durable waitlist recovery is now implemented locally too;
see `WAITLIST_RECOVERY.md` for pending worker/index/scheduler deployment. Trainer
overlap validation now uses exact indexed intervals and a transactional
per-trainer scheduling revision, with concurrent placement regression coverage.
Its new index and application rollout remain pending. Staff waitlist pagination,
customer positions beyond 100 and viewed-entry closure are now corrected locally
using existing indexes. Remaining history bounds and load-testing work remain
open. Attendance rosters now filter statuses before pagination, with
full-class totals and continuation beyond cancellation history; see `STATUS.md`.

**Assessment: the current Next.js and Firestore architecture is a reasonable fit for this target, but the application is not yet demonstrated ready for an unrestricted commercial rollout.** Storage is manageable with appropriate billing and retention. The most immediate problems are incomplete operational views, queries that grow with history, and recovery across separate transactions. Fix these and validate the deployed application under realistic traffic before promising smooth operation.

This is an engineering assessment of the current local source, existing regression coverage, and official provider documentation. It does not certify a production deployment or benchmark other booking products. Existing rules remain authoritative in `BUSINESS_RULES.md`; recommendations here do not introduce new business rules or decide approval-required items.

## Capacity means more than member count

Two hundred registered members are different from two hundred people booking the same class at once. Capacity depends on daily active users, page loads, available slots, competing requests, accumulated history, and the number of studios sharing project resources.

| Area | Current assessment | Practical implication |
| --- | --- | --- |
| 100–200 member records | Suitable data model | Each member is a separate tenant-owned document; members are not packed into one studio document. |
| Booking and credit integrity | Strong foundation | Capacity, reservation, booking, ledger and audit writes share a transaction. |
| Several studios | Suitable logical separation | Project quota, database availability and deployment resources are still shared. |
| Staff membership operations | Launch blocker | Several views/selectors load only 50 customers or subscriptions without further pages. |
| Long-running studio history | Needs correction | Trainer reads and overlap validation have history-dependent behavior. |
| Peak traffic | Not established | Existing contention coverage uses two customers, not a 200-user deployed workload. |
| Media and messaging | Separate operating budget | Creative storage, provider sends and background work add costs beyond booking data. |

The implemented trusted operations run through Next.js server actions and API handlers with the Firebase Admin SDK. The architecture document also describes Cloud Functions as an intended shape; do not assume that a separate booking worker is deployed today.

## Storage estimates

Assume each member makes eight bookings per month. For illustration, assume each booking lifecycle creates eight retained documents on average across booking, ledger and audit records, averaging 1.5 KiB per document. Actual cancellations, incidents, renewals and messaging change these inputs.

| Per studio | 100 members | 200 members |
| --- | ---: | ---: |
| Bookings per month | 800 | 1,600 |
| Bookings per year | 9,600 | 19,200 |
| Retained lifecycle documents per year under this model | 76,800 | 153,600 |
| Document storage at the assumed average | 112.5 MiB | 225 MiB |
| Planning sensitivity at 2–4 times this document estimate | 225–450 MiB | 450–900 MiB |

The sensitivity range allows for indexes and additional records; it is an assumed planning multiplier, not a measured index ratio. Member records, class slots, subscriptions, imported contacts, messages, media, backups and existing history must be added. Ten 200-member studios would add approximately 4.4–8.8 GiB annually under that sensitivity model before those additions.

Firestore bills stored documents and indexes. Its 1 MiB document limit applies to each document, not the entire studio or its subcollections. Keep ledger and audit history in separate documents, as the booking model currently does. Measure actual document and index growth during the pilot. [Storage calculations](https://firebase.google.com/docs/firestore/storage-size), [Firestore limits](https://firebase.google.com/docs/firestore/quotas).

Festival creatives already use Cloud Storage rather than embedding image bytes in booking records. At an assumed 2 MiB per image, 100 creatives add 200 MiB per studio before downloads or object versions. The upload function permits up to 5 MiB and saves the object before saving its database metadata, so a later metadata failure can leave an orphaned object. Add reconciliation and a retention policy for unused files. Cloud Storage for Firebase requires the Blaze plan under the provider's current requirements. [Storage billing requirements](https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024).

**Conclusion: buying more disk space is not the first engineering fix.** Establish a storage budget, keep large assets outside Firestore, and preserve required business history when deciding retention.

## Daily database usage and cost

Firestore's free allowance includes 50,000 document reads and 20,000 writes per day, plus 1 GiB stored data. The free allowance belongs to the project/database arrangement, not to each studio. Production studios sharing the database also share its consumption. [Firestore quotas](https://firebase.google.com/docs/firestore/quotas).

Illustrative normal-day assumptions: 60% of members active, three data-loading navigations per active member, 70 reads per navigation, and another 1,500 reads per studio for staff activity and mutations. These are arithmetic scenarios, not measured page costs.

| Scenario | Estimated document reads per day |
| --- | ---: |
| One studio with 100 members | 14,100 |
| One studio with 200 members | 26,700 |
| Five studios with 200 members each | 133,500 |
| Ten studios with 200 members each | 267,000 |
| One busy 200-member studio: all active, five loads each, 100 reads per load, plus 2,000 operational reads | 102,000 |

The customer schedule can return 60 slot documents before authorization, subscription, customer booking flags and trainer lookups. Some staff pages can exceed the illustrative average. A successful fresh booking currently writes six documents: slot, subscription, booking, reservation ledger and two audit events. At 1,600 bookings per month this is 9,600 writes per month for creation alone; attendance and other lifecycle events add writes.

Billing must include document operations, eligible index-entry reads, transaction retries, storage and bandwidth. Do not equate a button click to one database read. Add hosting, object storage/downloads, backups, messaging and tax separately; a reliable rupee quote requires the actual database region, plans, traffic and provider rates. Budget alerts should be configured as notifications, not assumed to impose a hard spending cap. [Firestore billing](https://firebase.google.com/docs/firestore/pricing).

The code has useful protections: no workspace polling or browser Firestore listeners, request-local document reuse, cursor pagination in several directories, and a shared quota error boundary. The quota cooldown is process-local and shared by that process's tenants; it neither increases quota nor provides distributed rate limiting.

## Booking conflicts and recovery

### Last seat and duplicate requests

`lib/bookings.ts:createBooking` reads current capacity, customer context, existing bookings and subscription inside a transaction. It commits the booking and credit movement together. Operation IDs support retries, and slot/subscription updates provide shared records on which competing operations contend. The emulator test for two customers competing for one seat passes with exactly one successful booking.

This supports BR-01 through BR-04. It does not mean requests can never fail: Firestore retries conflicting transactions a finite number of times and can return a contention error. A busy class needs a clear full-class or retry response and accurate reconciliation of the final booking state. Never split the capacity check and credit write just to improve throughput. [Transaction contention](https://firebase.google.com/docs/firestore/transaction-data-contention).

### Cancellation followed by waitlist promotion

Cancellation/rescheduling commits first, then awaits `promoteOneWaitlistEntry` in a separate transaction. If promotion fails, the original action can already be committed while the caller receives an error. Retrying an idempotent cancellation can return early without re-triggering the promotion because no newly opened slot is recorded in that invocation.

Source evidence: `lib/bookings.ts:cancelCustomerBooking` and `rescheduleCustomerBooking`. This is a recovery risk, not evidence of an overbooked class. Add a durable, idempotent promotion task or equivalent recoverable reconciliation, and distinguish a completed cancellation from a pending follow-up. Test a failure immediately after the first transaction commits.

### Other scheduling conflicts

Same-trainer overlap validation exists in `lib/schedule.ts`. Concurrent schedule creation/editing needs a dedicated integration test; the current last-seat test does not establish schedule conflict safety. Customer overlap across two different slots and room/equipment conflicts are separate policy questions. Do not infer or implement a new prohibition without the relevant approved rule.

## Findings that matter at 100 to 200 members

| Priority | Finding and source | Consequence | Required outcome |
| --- | --- | --- | --- |
| P1 before rollout | `app/studio/entitlements/data.ts` limits customer choices and subscriptions to 50; it returns no next cursor. | Staff cannot rely on the membership/pause screens to represent all 100–200 customers. Renewals add more subscriptions even without more members. Unloaded customer names can appear as “Historical customer”. | Add bounded pagination and server-side selection/search; fetch referenced customer names by verified tenant path. Verify members 51, 100 and 200 and older subscriptions. |
| P1 before rollout | `lib/trainer-schedule.ts:getAssignedTrainerSlots` reads an unordered, all-date set of at most 100 slots, then filters/sorts it. | Historical records can occupy the result window and hide upcoming work. It also issues one roster count query per included slot. | Query a defined date/status window before limiting, provide continuation, and measure count-query cost. |
| P1 before rollout | Cancellation and promotion are separate commits. | A released seat may remain unfilled after a transient follow-up failure; UI can report failure after success. | Durable recovery and explicit action outcomes, with failure injection coverage. |
| P2 before broad rollout | `lib/schedule.ts:createSlot/updateSlot` fetches all draft/published slots for a trainer, then checks times in memory. | Validation read cost and latency grow with retained history, especially if old slots remain published. | Bound candidates by the relevant time interval with an approved duration assumption, or use a safe scheduling lock/index design; prove concurrent behavior. |
| P2 before broad rollout | `lib/bookings.ts:getCustomerSchedule` returns the nearest 60 future slots; existing booking/waitlist flags each use a 50-record bound. | A loaded calendar cannot represent arbitrary future periods; flags beyond their window can be incomplete even though mutation checks remain authoritative. | Align the query with the selected calendar period and expose continuation where needed. |
| P2 before broad rollout | `lib/waitlist.ts` reads at most 100 active entries and loads member/subscription/booking context for all candidates before choosing one. | One promotion can perform hundreds of reads; an active customer outside the first 100 gets position zero from the current lookup. | Incremental FIFO candidate processing, correct positions/continuation, and a regression with more than 100 entries. |
| P2 verification | Waitlist eligibility uses `endsAt`, while ordinary booking uses `effectiveEndsAt` when present. | A resumed, extended subscription could be treated differently during promotion. | Reproduce the pause/extension case and align behavior with the approved lifecycle rules. |
| P2 engineering | Default Vitest discovery includes `.worktrees/firestore-read-optimization`. | `npm test` reports failures from another checkout and inflated totals. | Exclude nested worktrees in the test configuration and CI scope. |

These are code-supported findings. Deployment-only protections may exist outside the repository and need operational verification rather than assumptions.

## Tenant safety and operational readiness

The normal request verifies its Firebase session, user, membership index, tenant member record and active studio. Direct client Firestore access is denied. Request memoization uses complete tenant paths. These are appropriate foundations for BR-18 through BR-21. The Admin SDK bypasses Firestore rules, so every trusted action/API remains responsible for its authorization checks; a deny-all rules file alone does not certify tenant safety.

Several studios still share infrastructure failure and quota exposure. Add per-tenant traffic attribution and admission/rate controls so one unusually busy studio or campaign does not dominate other studios. Verify revoked-role behavior across privileged mutations, not only read-only navigation. Confirm production credentials, authorized domains, secrets, deployed indexes, HTTPS and separation from testing; local checks cannot establish these settings.

The service worker caches public assets and uses network-only page navigation. Offline booking is not implemented. Verify friendly disconnect handling and safe reconciliation after an uncertain response. Live multi-browser freshness is also a product tradeoff: no polling reduces reads, but another user's screen can remain stale until refresh; authoritative booking validation must remain server-side.

Choose a hosting region close to the database and users after inspecting the existing database location. Network distance and index fanout affect latency. Moving an existing database is a migration decision. [Firestore best practices](https://firebase.google.com/docs/firestore/best-practices).

`vercel.json` schedules the festival route every minute. Vercel's current Hobby cron permits daily execution only, and Hobby is restricted to personal non-commercial use. A commercial deployment on Vercel therefore needs a suitable paid plan; the minute cron must match that plan. The festival route allows a 300-second execution and can overlap later minute ticks. Transactional claims reduce duplicate-processing risk, but worker overlap, backlog and provider limits need testing. [Cron limits](https://vercel.com/docs/cron-jobs/usage-and-pricing), [Hobby plan](https://vercel.com/docs/plans/hobby).

Before launch, verify automated backups and perform a restore drill; define recovery time and acceptable data loss. Set alerts for failed booking actions, unexpected ledger/capacity differences, request latency, contention, quota, cron failures and send backlog. Decide retention for contact imports, messages, creatives and audit history with the product owner. An `expiresAt` field by itself does not delete data: no TTL policy is declared in the repository index configuration. Infrastructure backup/alert/rate-limit configuration was not established by this source review.

## Verification completed

| Check on 4 November 2026 | Result |
| --- | --- |
| `npm run lint` | Passed. |
| `npm run typecheck` | Passed. |
| Default `npm test` | Failed: five auth test failures in nested historical worktree; root app auth tests passed. |
| `npm test -- --exclude '.worktrees/**'` | 183 passed, 15 emulator tests skipped. |
| `firebase emulators:exec --only firestore --project demo-studioflow "npm test -- --exclude .worktrees/**"` | All 198 tests passed across 29 files, including 15 emulator tests. |

Emulator fixtures used isolated demo data on localhost. Integration coverage includes last-seat competition, cancellation, atomic rescheduling, tenant isolation, revoked membership, history pagination and renewal balance regressions. No production records were changed. No new production build, deployed browser benchmark, restore drill or 200-user load test was performed. Only this report was added; application findings remain open.

The 2 November production-readiness report records an earlier build and deployment hold. Its historical deployed-index and environment observations should not be treated as current verification for the newer festival and messaging modules.

## Launch validation and delivery order

1. Correct the P1 record-window and recovery findings in small vertical slices, each with accessible loading/error states and targeted regressions. Stabilize test discovery.
2. Create an isolated staging dataset: 200 customers, realistic subscriptions/renewals, several trainers, a full weekly schedule, and at least one year of historical bookings per studio. Include two studios with identical local record IDs. Verify full directory, membership, pause, trainer and calendar coverage.
3. Run deployed browser smoke tests for customer, trainer, staff and owner: login/recovery, booking, attendance, cancellation, reschedule, credit adjustment, pause, renewal, revoked access and tenant isolation. Exercise real mobile devices and a slower mobile connection.
4. Measure 10, 25, 50, 100 and 200 concurrent authenticated sessions, first within one studio and then across studios. Use a realistic read-heavy mix. Run a separate burst of 50–200 requests for a low-capacity class. Sustained behavior, cold starts and contention must be recorded separately.
5. Inject retries, double taps, disconnects, quota errors, webhook duplicates and failure after cancellation commit. Include a long waitlist with ineligible leading candidates and concurrent staff schedule edits.
6. Proposed acceptance targets: no over-capacity booking, no duplicate reservation/ledger side effect, no negative credit balance, no cross-tenant disclosure; all seeded records reachable; p95 server data responses below 1.5 seconds and booking actions below 2.5 seconds under the agreed normal load. Treat these timing numbers as proposed targets, not measured performance or an SLA. Count expected business rejections separately from infrastructure errors; target fewer than 1% unexpected errors in normal-load runs.
7. Pilot one studio for 7–14 days with daily usage, latency, error and reconciliation review. Expand to a few studios only after the operational metrics and recovery drills pass. Repeat the capacity assessment before a substantially larger rollout.

No database replacement is justified solely by having 100–200 members per studio. The next investment should be complete staff views, bounded queries, recoverable follow-up work and measured production-like performance. A successful pilot and the validation above are the basis for a defensible smooth-operation claim.
