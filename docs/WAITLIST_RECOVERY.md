# Waitlist recovery

Implemented locally on 4 November 2026. This is delivery and retry infrastructure
for the existing operations governed by BR-09 and BR-12–14; it does not introduce
manual promotion, priority overrides, notifications, or a new credit system.

## Durable source operations

Customer free/late cancellation, successful rescheduling away from a slot,
published capacity increases, and immediate subscription cancellation persist a
recovery task in the same Firestore transaction as their capacity change and
existing ledger/audit writes. Failed operations and end-of-term cancellation do
not enqueue a new opportunity.

The source operation and each promotion retain separate transactions. Durable
linkage makes the follow-up recoverable; it does not make all promotions one
transaction with the original cancellation. A completed customer action keeps
its success result if its follow-up attempt fails. A retry of that action can
resume its existing task without repeating the credit/capacity movement.

Immediate subscription cancellation reads every affected booking/slot/reservation
before starting writes, including when several future bookings are reconciled.

## Task ownership and state

One task lives at `studios/{studioId}/waitlistRecovery/{slotId}`. These are
server-owned operational records; browser Firestore remains denied.

| Field | Meaning |
| --- | --- |
| `state` | `pending`, `processing`, or `complete`. |
| `generation` | Incremented atomically for each new capacity-opening event. |
| `requestedBy` and `requestedAt` | Trusted source actor and latest request time. Existing business audit records preserve the original operations. |
| `dueAt` | Next retry time, or lease expiry while processing. |
| `leaseToken` | Identifies the worker that claimed this generation. |
| `attempts` | Claim count since the latest source event. |
| `lastErrorCode` | Safe operational failure marker, without raw exception details. |
| `completedAt` | Last acknowledgement of completed work. |

Claims and acknowledgements are transactional. An unexpired lease is not stolen.
An expired lease is reclaimable after two minutes, including when a process dies
after a promotion commits. An older worker cannot acknowledge a newer task
generation. Promotion still checks live slot capacity, entry state, membership,
owned subscription and balance, and commits booking/reservation/ledger/audit
changes together under the existing rules.

Recovery uses `effectiveEndsAt` when available. Promotion identities and audit
keys include the waitlist join operation, so reuse of a deterministic entry ID
does not overwrite a previous booking, reservation or terminal audit event.
Promoted bookings retain `trainerUid` as well as the existing display snapshot.

## Bounded processing

After commit, the request attempts up to ten promotion/queue-progress steps with
a two-second soft budget. It can hand off before acknowledging completion even
after it has already filled the available place. These are limits between SDK
operations, not a guaranteed request timeout.

The worker discovers at most twenty due tasks per invocation and attempts at
most twenty-five steps per claimed task within a shared forty-five-second soft
budget. Candidate selection reads ten FIFO entries at a time. A full ineligible
batch produces continuation rather than stopping before a later eligible entry.
At class start, worker closure processes batches of up to one hundred entries.
Customer/staff reads also close their viewed entries directly (one own entry or
up to 25 page entries), rechecking current authority and reusing the same
join-specific expiry audit. A later customer entry therefore need not wait for
earlier batches to close before its own view shows the terminal state. This
does not change the promotion/recovery worker budgets.

Failures use exponential retry delays from fifteen seconds to five minutes.
Inactive studios retain pending work. If a failure also prevents saving retry
state, the existing persisted lease expires and permits another attempt. Neither
an application timer nor an open browser is needed for scheduled recovery.

## Worker authority

`GET /api/internal/waitlist-recovery` requires an exact bearer credential matching
`CRON_SECRET`, with a configured secret of at least thirty-two characters. It
does not accept a tenant/slot selector. The system worker discovers only the
server-owned task collection group, verifies each task path shape, derives its
studio and slot from that path, and ignores payload IDs. It still checks studio
and customer eligibility through the promotion transaction. Automatic audit
events identify `system:waitlist`; the task retains its source actor.

Responses are non-cacheable. Unauthorized requests return 401 before processing.
Processing failures return 503 with safe counts or a generic message. Pending
continuations or temporarily inactive studios are not claims of completion.

## Deployment and verification

1. Deploy the collection-group composite index declared for `waitlistRecovery`
   on `state` and ascending `dueAt`, and wait until it is ready.
2. Deploy the application and its new protected worker route with the existing
   strong `CRON_SECRET` in the hosting environment. The same secret may serve
   the existing festival worker.
3. Activate the minute schedule declared in `vercel.json` on a hosting plan
   supporting that frequency. Verify the deployed scheduler sends its bearer
   header. The existing festival schedule remains separate.
4. In staging, interrupt processing after a cancellation commits; verify its
   task is recovered without another customer request. Also verify an expired
   lease, a duplicate tick, and a multi-booking subscription cancellation.
5. Monitor worker 503 responses, `lastErrorCode`, due-task age, attempts and
   expired leases. Reconcile slot counts, bookings and reservation balances
   during the pilot. Automated alert configuration is an operational follow-up.

No application, index, cron, environment or production-record deployment was
performed in this change. Recurring recovery depends on the deployment above.
Historical capacity-opening events that predate these tasks are not discovered
by scanning arbitrary empty seats; any historical repair requires a separate
authorized reconciliation of its source records.

Tests use only the localhost `demo-studioflow` emulator. Coverage includes
post-commit failure, process interruption, idempotent cancellation/reschedule
and capacity retries, multiple subscription bookings, lease expiry, concurrent
workers, newer generations, long ineligible queues, extended expiry, class-start
closure, inactive studios, historical immutability, tenant-path ownership and
worker credential/error handling. Authentication in a deployed browser,
scheduler delivery and production latency remain release checks.
