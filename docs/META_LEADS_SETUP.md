# Meta enquiry setup — repeatable test runbook

Recorded on **3 November 2026** from the setup performed with the product owner.
This records the tested setup steps and the exact stopping point. BR-24 remains
the operational authority; `META_LEADS.md` describes the implementation.

## What this setup does

Meta Instant Form submission → signed webhook → retrieve lead details →
Sheetal's **Studio → Enquiries**.

This setup does not run an advertising campaign or send an automatic WhatsApp
message. Instagram DMs and click-to-WhatsApp enquiry creation are separate work.

## Confirmed identifiers

| Item | Value |
| --- | --- |
| Meta app | Karuyaki |
| Meta App ID | `1632844928333519` |
| Facebook Page | UJustBe Enterprise |
| Page ID | `636195506751542` |
| Form | Untitled form 03/11/2026, 17:33 |
| **Correct Form ID** | **`2057203185666486`** |
| Form status observed | ACTIVE |
| Studio | Sheetal |
| Studio ID | `studio_b2837e34-db44-43e1-a06a-76d5aaaee30b` |
| Testing Firebase project | `bookingsystem-27cdc` |
| Intended Vercel project | **studioflow-615s** |
| Vercel environment | **Preview**, not Production |
| API version used in this session | `v26.0` |

Do not reuse the earlier mistyped Form ID `205720318566486`.
If the test form is removed and recreated, obtain its new ID and update the
server allowlist before testing again.

## 1. Meta app and form

1. Open [Meta My Apps](https://developers.facebook.com/apps/) → **Karuyaki**.
2. Open **Use cases → Add use cases → Ads and monetization**.
3. Add **Capture & manage ad leads with Marketing API** and save.
4. Open its **Customize → Permissions and features**.
5. Enable the required permissions there before looking for them in Graph API
   Explorer. In this session `leads_retrieval` showed **Ready for testing**.
6. Under the intended Facebook Page, open **Lead ads forms / Instant Forms →
   Create Form**. Complete Form type, Intro, Questions, Privacy Policy and Ending.
   Use a clearly labelled test form with name and phone for this test. Provide
   the actual applicable privacy-policy information; do not use placeholder
   policy links for real collection.
7. Create the form and confirm it is Active. The final internal form title may
   differ from its customer-facing headline; use its numeric ID for integration.

No paid ad or Boost action is needed for the test described here.

## 2. Obtain the correct User and Page tokens

Open [Graph API Explorer](https://developers.facebook.com/tools/explorer/),
select **Karuyaki**, and use `v26.0` as in this session.

The permission/token sequence matters:

1. Select **Get User Access Token** under **User or Page**.
2. Add the relevant Page/lead permissions, keeping previously required ones:
   - `pages_show_list` — enumerate allowed Pages.
   - `pages_manage_ads` — the form-list request required this in the session.
   - `leads_retrieval` — retrieve submitted enquiries.
   - `pages_manage_metadata` — inspect/create the Page's webhook subscription.
3. The implementation setup also calls for appropriate `pages_read_engagement`
   and `ads_management` access for applicable Page/ad fields. Do not assume the
   original WhatsApp-only token includes any of these. Follow Meta's actual
   permission/error responses when validating the final token.
4. Click **Generate Access Token**, complete the authorization flow and allow
   **UJustBe Enterprise**.
5. Run this GET with the User token:

   ```text
   me/accounts?fields=id,name
   ```

6. Locate UJustBe Enterprise and confirm Page ID `636195506751542`.
7. Switch **User or Page** to **UJustBe Enterprise** to use its **Page Access
   Token**. After a fresh User-token generation, select the Page again before
   Page-only requests. Do not accidentally generate another User token after
   selecting the Page.
8. Keep the Page token privately for the server configuration. Never paste it
   into chat, screenshots, source code or Git.

Check granted permissions when needed with:

```text
GET me/permissions
```

If a permission is absent from the picker, first enable it in Karuyaki's lead
use-case **Permissions and features**, refresh Explorer, then regenerate and
reselect the Page token.

## 3. Confirm the form and read access

With **UJustBe Enterprise Page token** selected:

```text
GET 636195506751542/leadgen_forms?fields=id,name,status
```

The observed response included active form `2057203185666486`.

Then:

```text
GET 2057203185666486/leads?fields=id,created_time&limit=1
```

The observed response was `{"data":[]}`: the request succeeded and no leads
were returned. This does not prove webhook delivery or persistence in the app.

## 4. Vercel Preview credentials and bypass

Use **studioflow-615s → Settings → Environment Variables**. The similarly named
project **studioflow** is not the selected target. **Environments → Create
Environment** is a different screen and must not be used to add a variable.

1. Add **Secret** variable **`META_LEAD_CONNECTIONS`**.
2. Select **Preview only**. During setup it was initially saved for Production;
   its scope was corrected to Preview only without exposing/changing the value.
3. Enter the following JSON, replacing secret placeholders privately:

   ```json
   [{
     "studioId": "studio_b2837e34-db44-43e1-a06a-76d5aaaee30b",
     "pageId": "636195506751542",
     "pageName": "UJustBe Enterprise",
     "formIds": ["2057203185666486"],
     "pageAccessToken": "CURRENT_UJUSTBE_PAGE_ACCESS_TOKEN",
     "appSecret": "KARUYAKI_APP_SECRET",
     "verifyToken": "SAVED_META_VERIFY_TOKEN",
     "graphVersion": "v26.0"
   }]
   ```

4. Get the **Page Access Token** from Explorer after selecting the Page. Get
   **App Secret** from **Meta My Apps → Karuyaki → App settings → Basic → Show**.
5. Generate a random verify token of at least 16 characters. This is a separate
   secret from the Meta access token, Meta App Secret and Vercel bypass secret.
   The same verify token must be entered in the server JSON and Meta webhook.
6. Under **Vercel Settings → Deployment Protection → Protection Bypass for
   Automation → Add Secret / Add Bypass**, leave the secret field blank to
   generate it and use note `Meta lead webhook — dev testing`. Save the result
   in a password manager. It bypasses the project's Vercel gate; it is not a
   substitute for Meta's webhook signature.
7. Deploy the **latest application source** to Preview. Redeploying an older
   `main` build will not add the new receiver. Use testing Firebase credentials
   for browser and server; do not promote a testing build to Production.

The corrected Preview was deployed with explicit deployment-only testing
Firebase overrides; production Firebase settings were not changed. In the
current workspace, the ignored helper `.vercel/deploy-615s-preview.cjs` performs
that deployment using local development credentials. This local helper is not
a committed, portable deployment tool.

### Last verified development deployment

```text
https://studioflow-615s-8u3c7kb5a-ruchitagodses-projects.vercel.app
```

Enquiries:

```text
https://studioflow-615s-8u3c7kb5a-ruchitagodses-projects.vercel.app/studio/enquiries
```

Callback format (replace the placeholder privately):

```text
https://studioflow-615s-8u3c7kb5a-ruchitagodses-projects.vercel.app/api/webhooks/meta-leads?x-vercel-protection-bypass=YOUR_VERCEL_BYPASS_SECRET
```

The fully prepared callback is stored locally in ignored
`.vercel/meta-webhook-callback.txt`. The generated verify token is in ignored
`.vercel/meta-leads-verify-token.txt`. Secret values are intentionally absent
from this runbook. If these local files are unavailable, use the password
manager/server settings, or generate replacements and update both sides.

A new deployment can have a new hostname. Update the Meta callback as needed;
do not reuse a deleted deployment's URL. Firebase Authentication must allow the
hostname used to sign in to the test app.

## 5. Configure and verify the app-level webhook

1. Open **Karuyaki → Use cases → Capture & manage ad leads → Customize →
   Webhooks** and select **Page**.
2. Paste the complete callback URL, including the Vercel bypass query parameter.
3. Enter the same saved **verify token** used in `META_LEAD_CONNECTIONS`.
4. Leave **Attach a client certificate** off for this setup.
5. Click **Verify and save**, and confirm success. If the screen still says
   “Add a callback URL and verify token above”, verification is not complete
   on the selected object.
6. Find **leadgen**, keep **v26.0**, and turn **Subscribe** on.

Observed application checks: verification challenge returned HTTP 200 with the
correct challenge, and a POST without a Meta signature returned HTTP 401.
The product owner reported **leadgen subscribed** in Meta.

## 6. Subscribe the specific Facebook Page

This is separate from app-level webhook configuration. In Explorer, use
**UJustBe Enterprise Page Access Token**:

```text
GET 636195506751542/subscribed_apps?fields=id,name,subscribed_fields
```

The initial response was `{"data":[]}`. To add the subscription, change the
method to **POST** and use the complete path:

```text
636195506751542/subscribed_apps?subscribed_fields=leadgen
```

Confirmed response:

```json
{"success": true}
```

If the token is regenerated after the server configuration was saved, replace
`pageAccessToken` in Preview and redeploy when the saved token is expired,
revoked or lacks required read access. Changing Explorer's token alone does not
update Vercel.

## 7. Create and verify one test enquiry — still outstanding

1. Open [Lead Ads Testing Tool](https://developers.facebook.com/tools/lead-ads-testing/).
2. Select **UJustBe Enterprise** and the test form.
3. Create one test lead; inspect **Track status** if available.
4. Sign in to the development app as Sheetal's Owner/Staff, open
   **Studio → Enquiries**, then click **Refresh**.
5. Verify the contact/source details, one Enquiry and its matching audit event.
6. Check duplicate delivery does not create another Enquiry.

If Meta still shows lead-access warnings, check the business's **Leads Access**
settings for the user and Karuyaki CRM/app. Do not treat Page Admin status alone
as proof of lead access.

**Stopping point:** the Page subscription returned `success:true`. Creation of
a test lead and its arrival in Sheetal's Enquiries have **not been confirmed**.
The owner then said they were removing the test. No test resources or records
were removed by the assistant as part of writing this runbook.

## Errors encountered and resolutions

| Result | Action that resolved it / next check |
| --- | --- |
| `me/accounts` returned empty data with WhatsApp-only permissions | Add `pages_show_list`, generate a User token and allow the intended Page. |
| Form listing required `pages_manage_ads` | Enable/request it and regenerate the token. |
| Page Access Token required / User token not supported | Switch User or Page to UJustBe Enterprise after token generation. |
| `Tried accessing nonexisting field (leads)` | Correct the mistyped Form ID; use `2057203185666486`. |
| `pages_manage_metadata` permission required | Enable/request it, regenerate and select the Page token again. |
| Permission absent from Explorer | Enable it in the app use-case's Permissions and features first. |
| `subscribed_fields` required | Include `?subscribed_fields=leadgen` in the POST path. |
| Vercel sign-in redirected Meta | Use the existing automation bypass in the callback URL. |
| Preview missing Meta configuration | Ensure `META_LEAD_CONNECTIONS` targets Preview and redeploy. |

## Removing or repeating the test

- Removing a test lead in Meta is separate from removing the form, Page
  subscription, webhook or Vercel connection. Record which one you removed.
- Meta testing-tool deletion does not automatically delete an Enquiry already
  saved in this app. BR-24/BR-17 history is retained; this slice has no delete UI.
- If removing the form, update its allowlisted ID when a new form is created.
- To stop further capture for this test, remove its connection from the Preview
  JSON (use `[]` if no connections remain), redeploy, and remove the relevant
  Page/app webhook subscription as appropriate. Do not change other apps or
  production configuration as part of this cleanup.
- Revoking the Vercel bypass invalidates callback access. Revoking the Page
  token prevents lead retrieval. Update/reverify affected configuration before
  resuming. Keep real secrets in private storage rather than this document.
