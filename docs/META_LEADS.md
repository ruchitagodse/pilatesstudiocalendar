# Meta lead-form capture

BR-24 owns this initial enquiry-capture slice. The Meta form submission becomes
one tenant-owned Enquiry and audit event. No paid ads are launched and no WhatsApp
message is sent by this implementation. Instagram DMs and click-to-WhatsApp lead
creation remain future slices; Facebook/Instagram Instant Forms use this receiver.

## Deployment and server configuration

Use **studioflow-615s Preview**, with testing Firebase project
`bookingsystem-27cdc`. The latest verified development deployment and exact
step-by-step session record are in **[META_LEADS_SETUP.md](META_LEADS_SETUP.md)**.
Deploy the latest code before registering `/api/webhooks/meta-leads`. Preview's
Vercel sign-in gate is handled by the existing automation bypass query parameter
in the Meta callback; keep the bypass secret out of committed notes. Normal
studio screens continue to require application sessions and verified membership.

Set `META_LEAD_CONNECTIONS` in the appropriate Vercel environment as a JSON array
and redeploy. The local equivalent goes in the ignored `.env.local`. Never prefix
this variable with `NEXT_PUBLIC_`. Add actual values only through local/server
environment settings; never paste access tokens or app secrets into chat.

```json
[
  {
    "studioId": "ACTUAL_STUDIO_DOCUMENT_ID",
    "pageId": "ACTUAL_NUMERIC_PAGE_ID",
    "pageName": "UJustBe Enterprise",
    "formIds": ["ACTUAL_NUMERIC_FORM_ID"],
    "pageAccessToken": "PAGE_ACCESS_TOKEN",
    "appSecret": "KARUYAKI_APP_SECRET",
    "verifyToken": "RANDOM_SECRET_AT_LEAST_16_CHARACTERS",
    "graphVersion": "v26.0"
  }
]
```

Replace every placeholder. Select a supported Graph API version for your app.
The sample records the API version used in this setup, without asserting
that it is the latest. Each Page can map to exactly one Studio; several Pages
may map to that Studio. Forms must be explicitly allowlisted. A form associated
with a different Page or an event from a different app secret is not imported.
No configuration means HTTP 503 at the callback, not a successful connection.

## Meta setup, one step at a time

The product owner has added **Capture & manage ad leads with Marketing API** to
Karuyaki; `leads_retrieval` shows Ready for testing. The test form shown in Meta
is `Untitled form 03/11/2026, 17:33` under **UJustBe Enterprise**. Use its numeric
ID, not its title, in the configuration.

1. Confirm the intended Preview project/deployment and deploy this code with
   testing Firebase credentials.
2. Obtain the Page ID, Form ID and target Studio ID. Obtain a Page access token
   for Karuyaki authorized for this Page and lead retrieval. The WhatsApp token
   is not automatically a Page lead token. Verify Page access and the applicable
   `leads_retrieval`, Page read/list/ad permissions, and `pages_manage_metadata`
   for webhook subscription in Meta's current setup. Resolve the testing tool's
   lead-access warnings in the owning business's Leads Access settings.
3. Add the server configuration and redeploy.
4. In Karuyaki's lead-capture use case, open **Webhooks**, choose the **Page**
   object and register the callback URL and the same verify token. Subscribe
   to **leadgen**. Webhook challenge verification must return the challenge.
5. Install/subscribe Karuyaki to the intended Page as well. App-level webhook
   verification alone does not subscribe a Page. An authorized operator can use
   Meta's Graph API Explorer with the correct Page token to inspect
   `GET /PAGE_ID/subscribed_apps`, and subscribe through
   `POST /PAGE_ID/subscribed_apps` with `subscribed_fields=leadgen`.
6. Return to the Lead Ads Testing Tool, choose the Page/form, create one test
   lead, then use Refresh in `/studio/enquiries`. Check its details and one audit.
   Capture and verify a duplicate callback without creating another Enquiry.

Meta app review/access requirements depend on whose assets and users are being
connected. A test success for owned assets is not approval for onboarding other
studios' real leads. Follow Meta's current review requirements before that rollout.
Keep WhatsApp automation out of this test; a captured form is not proof of consent.

See [Meta's lead retrieval setup checklist](https://github.com/facebookincubator/catalogue-of-api-solutions/blob/main/solutions/leads/leads-retrieval-set-up-checker.md)
and [the Lead Ads Testing Tool](https://developers.facebook.com/tools/lead-ads-testing/).

## Storage, retries and UI

- `studios/{studioId}/enquiries/{sha256(pageId:metaLeadId)}` stores submitted
  contact fields, bounded form answers, Page/form/ad identifiers, submitted and
  received times, source `meta_lead_form`, status `new`, and consent
  `not_evaluated`. No platform-origin label is invented if Meta did not provide it.
- A matching deterministic append-only `auditEvents` record is committed in
  the same transaction, without contact data or submitted answers.
- Incoming POSTs require a raw-body HMAC-SHA256 app signature. The callback
  allows at most 1 MiB, verifies ownership using server configuration, retrieves
  the lead by ID with the Page bearer token, and validates the returned lead and
  form IDs before persistence. Client-supplied studio IDs are never accepted.
- Inactive/missing Studios do not import new records. Retrieval/commit failures
  return HTTP 503 for Meta retry. Committed leads remain deduplicated when a
  multi-lead callback is retried after partial processing or a function timeout.
  There is no background worker or periodic reconciliation in this first slice.
- Owner/Staff list/detail reads require verified active membership and Studio.
  Pages contain 25 records with explicit pagination; local search covers that
  page. Refresh is explicit. Detail preserves the form's submitted answers;
  it does not grant customer Membership or create a booking/subscription.
- Status starts at New. Assignment, notes, stage changes, conversion, DMs and
  automatic WhatsApp are not part of the initial capture verification.

## Validation

`tests/meta-leads.test.ts` mocks Meta and Firestore. It verifies raw signatures,
Page/form routing, secret isolation, tenant access, duplicate capture, atomic
audit intent, inactive Studios, provider failure and HTTP retry behavior. No real
leads are retrieved by automated tests. Preview deployment, callback verification,
app-level leadgen subscription and Page subscription were completed on 2026-11-03.
The live test-lead-to-Enquiries round trip remains unconfirmed; see the setup
runbook for the stopping point and instructions for removing/recreating tests.
