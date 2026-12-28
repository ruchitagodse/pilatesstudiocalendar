# Festival Creative implementation

Rule authority: BR-25. Product-owner approval: `DECISIONS.md`, 2026-11-04.
The module is `/studio/festivals` in studio Operations, available to Owner/Staff.
No customer data or credentials are copied from UJB_Karma_CC.

## Setup

1. Configure the existing `WHATSAPP_STUDIO_ACCOUNTS` mapping from `WHATSAPP.md`.
   Add an approved template with `"header": "image"`, `"parameters": 2`, its
   actual name and approved language. Parameter 1 is recipient name; parameter 2
   is the greeting. Image templates are excluded from the manual text-only inbox.
2. Set `FIREBASE_STORAGE_BUCKET` to this project's bucket name. The server service
   account needs object-write permission. PNG/JPEG uploads use Firebase download
   tokens; the image URL must be reachable by Meta. No bucket-wide public ACL is
   required. Artwork URLs are shareable and must not contain private information.
3. Set a random `CRON_SECRET` of at least 32 characters on the server.
4. Deploy the `festivalRuns` compound index in `firestore.indexes.json`.
5. Invoke GET `/api/internal/festivals` every minute with
   `Authorization: Bearer <CRON_SECRET>`. `vercel.json` includes this schedule;
   verify that the hosting plan supports it and a 300-second function. For other
   hosting, configure an authenticated external scheduler. Setting a secret alone
   does not start a scheduler. Local `next dev` needs an explicit worker invocation.

Vercel invokes configured production cron paths with GET and supports the
`CRON_SECRET` authorization header; see its [cron documentation](https://vercel.com/docs/cron-jobs/manage-cron-jobs).
The template payload follows the [Meta template component format](https://whatsapp.github.io/WhatsApp-Nodejs-SDK/api-reference/types/TemplateObject/).
Workbook parsing/generation uses [ExcelJS](https://github.com/exceljs/exceljs).

## Data and bounds

All paths below are children of `studios/{verifiedStudioId}`:

- `festivalLists/{uuid}`: named lists.
- `festivalRecipients/{sha256(normalizedPhone)}`: name, number, lists, active and
  opt-out state. This directory is independent of studio Membership.
- `festivalCreatives/{uuid}`: immutable stored-artwork metadata and download URL.
- `festivalCampaigns/{uuid}`: draft/approved content and locked run reference.
- `festivalImports/{uuid}`: owner-bound preview, expiry and resumable checkpoint.
- `festivalRuns/{requestId}`: immutable content/audience/sender snapshot, cursor,
  processing state and outcome counts; `jobs/{index}` records each send attempt.
- `festivalOperations/{requestId}`: actor/intent identity and recorded result.
- Existing `whatsappDelivery` provides signed callback evidence; `auditEvents`
  records all state changes without duplicating greeting content.

Directories/history load 50 records at a time. Search/filter is over loaded rows.
Excel: first worksheet, exact Name and WhatsApp Number headings, plain values,
up to 1,000 rows, 2 MB compressed / 20 MB expanded archive. Formulas, rich/linked
cells and excessive ZIP complexity are rejected. Ten-digit numbers default to
India; other numbers require a valid international prefix. Imports checkpoint
100 rows per atomic transaction; repeat the same import to resume. Preview
expires after 24 hours; records are retained for history (expiry is not TTL).
Existing recipients retain opt-out/active state; update mode changes names only.
Recipient membership is capped at 20 lists. Artwork is PNG/JPEG up to 5 MB.
Each campaign selects up to 20 lists and at most 1,000 unique eligible recipients.

## Worker and result interpretation

Worker ticks inspect two due runs and process up to 48 claims per run per studio,
in batches of four concurrent requests, bounded by the invocation deadline.
Studio ordering rotates for fairness. Overlapping ticks use transactional cursor
and job claims; a claim's external request happens only after commit. Each
request times out after 15 seconds; claims expire after two minutes. Expired
claims become Unknown and are not resent. Explicit HTTP 429 rejection receives
up to three total automatic attempts with exponential backoff. Known explicit
HTTP 4xx failures can be manually retried in groups of up to 100; fix the cause
first. Unknown outcomes, accepted sends and receipt-only failures are excluded.
Completion may be recorded on the next worker tick after the final send.

The run snapshots content and audience. Recipients added later do not join it;
current opt-out/deactivation is rechecked before each external send. Cancellation
marks undispatched work skipped and in-flight work uncertain. An external request
already started may still arrive. A revoked requesting actor blocks its run;
restoring access does not silently resume it. Queued and running sends continue
without an open browser. The screen refreshes explicitly; no global polling is
installed. Counts describe API acceptance and terminal processing; per-recipient
results overlay current delivery/read evidence. CSV exports include the complete
frozen audience, even if some recipients have not been processed.

## Validation and rollout

Run lint, typecheck, unit/service tests and build. Automated provider calls use
mocks. Before enabling real campaigns, verify an Excel import, a test creative,
the worker invocation, provider receipt, STOP suppression, cancellation/retry,
inactive-actor denial and two-studio isolation using authorized test recipients.
No deployment, index push, credential configuration or live send is implicit in
the local implementation.
