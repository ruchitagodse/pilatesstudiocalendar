# UI and experience specification

BR-22 adds an accessible per-Studio automation access switch to Super Admin
management cards, with pending/error/success feedback. Studio automation settings
show a locked explanation when access is absent, retaining the saved switch
states. Owner editing follows access; Staff remain read-only.

WhatsApp links to `/studio/whatsapp/automations` for the BR-22 control slice.
The approved action/daily extension adds labelled per-event and expiry controls,
explains post-completion sends and daily timing, and supplies expanded consent in
Profile. No Run now button is shown. Timed class reminders identify their
separate scheduler requirement.
Accessible labelled switches expose saved state, loading/saving, error/retry,
master-paused status and Staff read-only guidance. Automatic sending availability
is explained separately from saved preferences. Customer Profile adds the BR-22
WhatsApp number/permission form with explicit consent, withdrawal, loading,
save/error feedback and Refresh after uncertain saves. See `WHATSAPP.md`.

Owner-only Studio Plan & Usage appears on the dashboard and at `/studio/usage`
under BR-26. The detail page offers recorded monthly history with more/first-page
navigation. Text status accompanies accessible progress indicators; unknown
capacity, pending historical coverage, errors and empty history are explicit.
Meters stack on narrow screens and contact/navigation links remain touch-friendly.
The optional contact destination and shared approved capacity copy are documented
in COMMERCIAL_CAPACITY_PLAN.md and BR-26 respectively.

BR-26 Phase 1 adds a labelled, optional Commercial plan selector to existing
Super Admin provisioning, with an unassigned option and an enforcement-status
explanation. Plan-management and usage screens are later phases in
COMMERCIAL_CAPACITY_PLAN.md.

BR-26 Phase 4 adds `/super-admin/plans` and selected-studio Plan & Usage at
`/super-admin/studios/{studioId}`. Assigned and proposed limits are distinct;
template-version changes, overrides, review confirmation and required reasons
are explicit. Per-resource progress/status text and chronological paginated
monthly history preserve pending/unconfigured states. Refresh, loading/retry,
empty history, keyboard access and responsive layouts follow the shared baseline.
Owner usage screens remain Phase 5.

## Fixed Weekly Schedules

Admin Weekly Setup remains inside Schedule at `/studio/fixed-schedules`.
Its dashboard links to separate Weekly Classes, Customer Patterns, Reservations
and Exceptions pages. Creation, template revision, assignment, customer pattern
editing and exception review each have their own routes. Customer details use
Pattern, Requests and History navigation; current and future approvals remain
visually separate. Weekly pages consistently activate Schedule in the shared
studio navigation. Legacy query links redirect to the corresponding task page.
Native dialogs confirm pause, resume, cancellation and request rejection under
FWS-10/11. Dated-session and booked-closure reviews retain their existing flows
under FWS-13/19. Counts and filters over paged lists explicitly identify their
page scope; dashboard aggregation counts are independent of list pagination.

The customer Weekly page uses sticky Overview, Pattern, Requests and Manage
tabs. Overview distinguishes approved preferences from ordinary confirmed
Bookings, shows the next reservation and a Monday–Sunday calendar, and keeps
reservation/alternative history in an expandable section. Pattern reuses the
existing selection and request actions; Requests shows review states, requested
classes, dates, withdrawal and cursor continuation. Manage confirms schedule
state changes in a native modal under FWS-10/11. Tabs preserve draft input and
support arrow-key navigation. Existing application navigation remains in place.

Customer bottom navigation includes **Weekly / My weekly schedule** with its own
active state. The page separates the current approved pattern, next approved
pattern, pending requests, controls, and actual reservation/alternative history.
A seven-day strip and structured day/Class/time/trainer rows describe preferences;
selection cards retain native keyboard/touch checkbox behaviour and visible checked
states. Approval forms preload customer choices and fetch fresh selected-customer
membership/revision context; missing prerequisites provide direct setup guidance.
Dates are labelled in Studio time and schedule controls describe their impact under
FWS-10/11. Availability and preferences do not visually claim a confirmed Booking.
Audit §7r records source/DOM/emulator checks; physical mobile/browser acceptance
is separate from those checks.

`/studio/fixed-schedules` and `/customer/fixed-schedule` expose setup, requests,
controls, occurrences and explicit alternatives under FWS-02/10/11/16/17/20.
`/studio/closures` supports reviewed booked changes and recovery; customer notices
appear at `/customer/notices` under FWS-13/16/19. Exact screen behaviour and
acceptance criteria are in `FIXED_SCHEDULE_SPECIFICATION.md`. These are locally
implemented screens; authenticated browser/release evidence remains a separate
gate in `FIXED_SCHEDULE_RELEASE_RUNBOOK.md`.

## Festival Creative

`/studio/festivals` provides Campaigns (list/grid/calendar), Recipients & Lists,
Creative Library and Delivery History under BR-25. Undated drafts stay visible
in the default All dates list. Import preview includes row errors and export;
send review shows content, unique count and studio time. Native confirmation
dialogs, persistent feedback, configuration/empty/loading/error states, labelled
controls, responsive tables and explicit refresh follow the shared UI baseline.

## Direction

Ember Dark is the default appearance: charcoal backgrounds, raised dark cards,
warm orange actions, and clear sans-serif headings, based on the approved visual
reference. Other built-in studio themes remain available in Appearance. Existing
explicit studio selections are preserved. Customer home includes a studio-time
weekly date picker, real booking markers, a date-filtered list of the bounded
upcoming schedule and a next-class card. Membership and profile remain accessible
through the customer navigation, without extra summary or quick-link cards on home.
Calendar markers describe listed availability and bookings, never workout progress.
The customer date strip shows seven days starting at studio-local today, with
forward navigation; returning to earlier weeks stops at today. Past dates are
not displayed.

The Nature Minimal alternative retains warm off-white surfaces, deep leaf-green
actions, and sage accents. Across themes, keep the experience calm and focused.
Avoid decorative colored side stripes on studio cards and notices. Prefer
neutral dividers and flatter sections, with restrained color in icons, actions,
and explicit status labels.
Use the shared StudioIcon/StudioAction outline icons for studio actions and
section cues. Pair icons with meaningful visible labels; icon-only close and
overflow controls require accessible names. Do not use decorative Unicode
symbols as substitutes for actions or add nonfunctional controls.
Customer booking is mobile-first; operations is desktop-first and responsive.
Workspace data loads on page entry and explicit Refresh, without global polling
or focus-triggered reloads. Successful mutations revalidate affected routes.
Studio activity presents readable event labels with category icons, studio-time
date grouping, and search/category filters over the latest bounded results.
The dashboard uses the same event-label mapping. Display formatting never
changes stored audit records or their ordering.
The studio Classes page leads with searchable, status-filtered class rows.
Create and edit open native modal forms with contained feedback and fixed action
footers on mobile; the class library stays visible without an introductory form.
Membership pauses display recorded allowance used/remaining and explicit
unavailable reasons. The immediate-pause confirmation follows BR-10, keeps errors
inside its native dialog, and formats pause dates in the studio timezone.
The mobile studio menu uses searchable grouped links to implemented screens.
Attendance rosters remain in Schedule and policy controls remain in Incidents;
unimplemented settings/notification shortcuts are omitted. The menu locks page
scroll, contains keyboard focus, and restores focus when dismissed.
Appearance previews a selection locally before saving, labels the saved theme,
and provides pending/success/error feedback. A preview never changes the active
studio theme; persistence continues through the owner-authorized theme action.
Memberships and Pauses share labelled icon navigation. Mobile status filters
show icons and counts without horizontal scrolling; green active/ready, amber
paused, and danger cancelled accents supplement text. Keep color on badges,
icons, and actions rather than decorative card stripes.
Mobile customer profiles use an icon-labelled section picker that opens a native
modal sheet with readable rows and an explicit selected state. Escape, Close,
and outside-sheet clicks dismiss it; selecting a section restores the trigger
focus while keeping the customer context in place.
Trainer home prioritizes the current/next published session and today’s assigned
schedule. Classes, Attendance, roster and Profile share compact icon navigation
and studio-time context. Drafts are labelled and do not link to attendance;
ended session labels describe time rather than claiming attendance is complete.
The Home today list, Classes date tabs and Attendance period tabs have cursor
pages. Their date/status filters apply before pagination; history is newest
first and other periods are chronological. Changing a tab starts its first
page. Home's current/next session is independent of the today page. Counts on
paged views explicitly describe the current page. A roster-load failure shows
an error with the existing Refresh action rather than claiming no classes exist.
Trainer roster actions use a confirmation dialog and follow BR-07; correction
controls stay out of the trainer surface. Profile presents real account/studio
details with functional navigation and sign-out rather than decorative actions.
Trainer home keeps empty schedule states compact, uses one studio-image greeting
header, and presents daily counts and functional Classes/Attendance shortcuts
before the schedule. Never fabricate activity when the assigned schedule is empty.
Studio Schedule uses full-width mobile search/date controls, roomy session cards,
and unbroken icon-tab labels. Dashboard schedule/operation panels have explicit
vertical gaps on phones. Customer profile section navigation opens a themed
native dialog with labelled icon choices rather than an operating-system select.
Availability displayed on a page is a snapshot; booking decisions always use
fresh transactional validation under BR-02 and BR-18. Paginated directories and
histories expose explicit next/first page controls. Studio calendar navigation
loads the selected day, week, or month rather than the entire slot history.

## Screen map and navigation

Owner/Staff Operations includes `/studio/enquiries` and a scoped detail route
under BR-24. The responsive list offers current-page search, explicit refresh,
cursor pages, New status, contact/source details and a compact configuration
notice. Detail shows the submitted answers and studio-local timestamps.

Owner/Staff Operations includes `/studio/whatsapp` under BR-23. The responsive
inbox has loaded-chat search/unread filters, cursor pagination, message history,
local shared read state, text/template composers, delivery evidence, explicit
Refresh and a connection-required state. Customer/Trainer navigation excludes it.

| Surface | Primary screens | Navigation |
| --- | --- | --- |
| Customer | Login, password recovery, access denied/account configuration required, onboarding, schedule, slot details, booking confirmation, upcoming booking detail, booking history, membership/credits, pause, notifications, profile | Mobile bottom nav: Book, Bookings, Membership, Profile. Desktop header mirrors these; no studio selector in V1. |
| Trainer | Today, schedule, assigned class detail/roster, attendance confirmation | Mobile: Today, Schedule, Profile. Desktop: compact left rail. No customer-management or plan nav. |
| Staff/admin | Overview, schedule, slot detail/editor, bookings, customer detail, plans/subscriptions, exception queue, read-only Incident context | Desktop left rail: Overview, Schedule, Bookings, Customers, Plans. Responsive compact header/drawer on small screens. |
| Owner | All staff/admin screens plus studio rules, team/roles, audit history, studio settings, and Incident policy/review | Same staff navigation with Settings section; `/studio/team` has a bounded member/invitation list, branded email invitation with a copyable fallback link, and guarded membership actions. Dangerous/impactful settings have explicit confirmation. |
| Super Admin | Platform provisioning: create studio, configure Super-Admin-controlled settings, assign/create first owner, activate/deactivate studio, ownership/provisioning authority | Dedicated protected `/super-admin` workspace; never appears as a Create Studio action on normal login or studio navigation. |

Route names and URL conventions are implementation decisions for the relevant
sprint. Login contains sign-in only, password recovery, and never Create Studio.
After authentication, the application routes a verified Super Admin to
`/super-admin`; otherwise it resolves one verified Membership and effective role
then routes to the appropriate workspace. An active studio and role context must be visible
in operational surfaces. Multiple-role people may enter another surface for a
role they hold, as defined in `ROLES_PERMISSIONS.md`, but cannot switch studios.

## Customer screen requirements

- **Schedule:** date picker, availability-aware cards, filters only when the
  schedule needs them, and clear trainer/time/duration/capacity information.
- **Class detail:** facts required to decide, available credit context, and one
  primary action: Book, Join waitlist, or unavailable reason. Waitlist states
  follow BR-12–14: position, withdrawal, promotion/Booking, ineligibility, and
  class-start closure; no offer or notification UI exists in V1.
- **Booking confirmation:** explicit class summary, credit impact, and the
  correct cancellation information from BR-05. Never promise persistence before
  the trusted operation completes.
- **Bookings:** upcoming first, then history; detail page supports cancel or
  reschedule only when available and labels a late consequence before commit.
  History may show the customer's own factual `Attended` or `No-show` outcome
  under BR-07, without percentages, analytics, dashboards, or leaderboards.
- **Membership:** active/paused subscription state, usable credits, meaningful
  credit history, plan information, remaining pause allowance, effective expiry,
  and the approved immediate pause action under BR-10.
- **Onboarding/profile:** minimum necessary studio-required details; no health
  or social features without a scope change.

## Trainer, staff, and owner requirements

Individual attendance rosters load fifty eligible bookings per page, excluding
cancellation/void history before pagination. Full-class summary counts remain
visible on every page. Paged roster search, status filters/counts and name
sorting describe the current page; small classes retain their complete single
page. Next/First links preserve the class context, including navigation from a
trainer Attendance accordion to its dedicated roster. Empty later pages offer
a way back without claiming the entire class has no bookings. Genuine data
failures use the retry boundary rather than presenting permission denial.

- **Trainer attendance module:** treat this as a distinct, mobile-first module,
  not an admin CRUD screen. Trainer home emphasizes the next class, then a calm
  scan of today's classes with time, class, trainer, booked/capacity context,
  and one obvious **View roster** action. The roster prioritizes class context,
  a minimal customer list, large fast attendance controls, and one clear
  save/complete action. Its completed state reports attended and no-show
  counts. A locked state explains BR-07 and exposes the reasoned Owner/Staff
  correction action only where authorized. Avoid giant or nested modals, dense
  tables, and decorative status-card grids.
- **Staff/Owner attendance:** provide a scannable today view showing class,
  trainer, booked count, attendance state, and roster access. It follows the
  same attendance module rather than duplicating a second CRUD workflow.
  The studio roster includes customer search and outcome filters. Confirm the
  selected customer/outcome and show its BR-07 credit impact before submission;
  marking and reasoned corrections retain their existing trusted authorization.
- **Staff schedule/slot editor:** calendar/list switch only when justified;
  creation/edit form captures required class, time, capacity, and trainer data.
  Existing booking impact is surfaced before a change.
  Creation shows trainer overlap errors at the trainer field; editing retains
  its form-level overlap message. If concurrent scheduling
  exhausts transaction retries, show a refresh-and-retry message; unexpected
  database errors use a safe generic message. Preserve the form's existing
  validation and success states.
- **Staff customer detail:** customer profile, bookings, subscription/credit
  context, bounded read-only Incident context, and history appropriate to Staff
  authority under BR-08.
- **Staff/Owner waitlist:** bounded Slot queue with customer, joined time,
  dynamic position, status, and a reasoned removal action where BR-12 permits.
  Do not show reordering, manual promotion, offers, priority configuration, or
  analytics.
  The studio queue uses session filters and a labelled position per entry.
  Active entries have 25-entry pages with Next page and First page navigation.
  Search and session filters are explicitly page-local when paged; positions
  include the whole active session queue. A section containing only entries
  closed at class start retains continuation and explains how to refresh.
  Customer position remains meaningful beyond the first 100 entries and exposes
  no other customer's identity. Navigation refreshes dynamic queue positions.
  Removal opens a reasoned confirmation sheet with the customer and session
  context; errors remain inside the sheet. Timestamps use the studio timezone.
  A completed cancellation or reschedule keeps its existing success/credit
  message if automatic waitlist processing needs recovery. A failure of that
  follow-up must not present the durable source change as rolled back. No manual
  promotion button or browser polling is introduced; subsequent navigation or
  explicit Refresh shows the latest state.
- **Plans and entitlements:** Owner/Staff can create, edit, activate, retire,
  and list Plans; manually renew or cancel customer Subscriptions; view bounded
  ledger history; and make a reasoned adjustment.
  The Subscriptions and Credits boards show one current membership per customer,
  preferring active/paused membership, otherwise the most recent inactive one.
  Boards paginate customers before resolving their current membership. History
  opens the selected customer's subscriptions in independent cursor pages;
  each original ledger has its own pages, including for older subscriptions
  outside the current board. Global name/email/plan search checks bounded
  sections with explicit continuation when a section has no matches. Status
  counts, quick filters and exports are labelled as applying to the current
  page. The pause board links to the same customer history.
  Renewal records and immutable history continue to follow BR-09 and BR-17.
  Customer cancellation is
  end-of-term only. Operator immediate cancellation requires a reason and a
  clear future-booking and released-credit-expiry impact confirmation. Customer
  membership shows active or inactive Subscription status, usable balance, and
  bounded understandable history. Pause controls appear only for an active
  month-based Subscription and explain when a fixed-day plan is ineligible.
  Forms show loading, empty, validation,
  permission, success, inactive, and expired states without claiming payment
  was collected.
- **Exception queue:** only actionable booking, waitlist, attendance, or policy
  exceptions; not a generic notification feed.
- **Owner Incident policy/review:** use a functional minimum—not a redesign—for
  bounded Incident history, current 3-in-30 review state, policy configuration,
  and reasoned waiver/factual reversal. Make clear that review has no automatic
  restriction, credit, fee, or customer-notification effect under BR-08.
- **Owner settings:** plans, policy configuration, team/role management,
  timezone, and audit history. Show impact language before consequential edits.
- **Operations overview:** concise counts/trends and items needing action—not a
  generalized analytics product.

## Shared components

Build reusable components as each vertical slice needs them: login form,
access-denied/account-configuration panel, role-aware app shell, page header,
date selector, slot card, capacity badge,
booking status badge, credit balance, policy notice, empty-state panel, inline
form error, confirmation dialog, toast/result notice, skeleton, roster row,
audit/history timeline, and guarded action button. Components communicate state
through text and icon/colour together; colour alone never conveys availability
or status.

## State and feedback requirements

| State | Requirement |
| --- | --- |
| Loading | Use layout-preserving skeletons for schedule, roster, dashboard, and history; disable duplicate submissions with an in-progress label. |
| Empty | Explain why the list is empty and offer the next relevant action (for example, no upcoming bookings → view schedule). Do not use empty dashboards as decoration. |
| Error | State what failed in plain language, preserve safe form input, provide retry where safe, and distinguish permission, availability conflict, and payment/provider outcomes. |
| Permission denied | Show an access-denied/account-configuration screen or inline denial that identifies the unavailable action without exposing tenant data; provide only the approved recovery/support path. |
| Success | Confirm the result, summarize changed booking/credit state, and provide one useful next action. Toasts supplement—not replace—persistent confirmation when a user needs proof. |
| Disabled / full / unavailable | Explain the reason: slot full, waitlist unavailable, credit unavailable/expired, subscription paused, cutoff passed, or no permission. Disabled controls retain readable labels. |
| Confirmation | Require explicit confirmation for booking, waitlist entry, cancellation, late cancellation, reschedule, attendance/no-show, slot cancellation, plan/policy changes, and timezone/role changes when impact warrants it. Dialogs show material consequence before the final action. |

Disabled user, inactive Membership, or inactive Studio states must route to the
appropriate access-denied/account-configuration presentation; the UI cannot
offer client-side reactivation, studio creation, or studio selection.

## Responsive behaviour

Successful invitation acceptance redirects to sign-in with a confirmation after
clearing the setup session. Reopening a token-verified accepted invitation routes
to sign-in (or the existing signed-in entry flow), rather than showing an
unavailable-invitation error. Invalid, expired and revoked invitations keep their
unavailable state.

Customers opens an Owner-only invitation dialog directly in the directory.
Staff provides an Owner-only invitation link to `/studio/team` with its role
preselected. Team retains the general invitation and
membership management form; it must not redirect to the trainer-only directory.
Customer empty states explain invitation acceptance and direct Staff to the
Owner under the provisioning authority in `ROLES_PERMISSIONS.md`.

Studio mobile navigation provides Overview, Schedule, Customers, and More;
More opens the existing role-filtered navigation drawer. Booking and roster
work remains under Schedule. Mobile Overview prioritizes today's next/current
class and roster access; weekly and membership summaries expand under Studio
details. The desktop overview retains its operational layout.

The install prompt sits above the visible bottom navigation and reserves scroll
space for its full height. “Not now” hides it for the current tab visit, including
route changes and refreshes; a new visit can offer installation again. Weekly
day indicators stay centered below each date, and the Requests count sits beside
its icon with the pending count included in the tab's accessible label. Studio
cancellation review, progress, and email delivery use padded responsive cards.

Customer screens prioritize a single-column touch layout, persistent bottom
navigation, 44px minimum interactive targets, and dialogs that become bottom
sheets when appropriate. Staff/owner tools favor tables/lists and contextual
side panels on desktop; at smaller widths, collapse to cards and an accessible
navigation drawer without removing actions. Trainer flows favour the fast mobile
roster path while retaining a desktop schedule view.

## Accessibility baseline

Installed-app launch uses a vector monogram and high-resolution PNG fallbacks.
The supplied opening sound attempts playback once per installed-app session;
page refreshes remain silent. Blocked
autoplay exposes explicit Play/Skip controls, and playback has a Stop control.
The OS-managed splash cannot play web audio. Launch media never delays login or
workspace access and never repeats during client-side route changes.

- Meet WCAG 2.2 AA colour contrast, keyboard reachability, visible focus,
  semantic headings, labelled inputs, and error messages associated with inputs.
- Use native buttons/links correctly; dialogs trap focus, announce their title,
  close predictably, and return focus to their trigger.
- Announce asynchronous booking/attendance results with appropriate live-region
  semantics; never rely on transient colour or animation alone.
- Date/time controls expose studio timezone and have accessible text equivalents.
- Respect reduced motion and do not make time-critical policy text disappear.

## Session terminology

All user-facing entitlement wording uses “session” / “sessions”, including plan
allocation, balances, navigation, booking explanations, history and adjustments.
“Credit” remains an internal accounting term in the data model, Firestore fields,
ledger actions, route identifiers and business-rule references. This terminology
change does not change entitlement or booking behaviour.

## Contextual slot setup

New slot shows a three-step readiness checklist when an active Class or Trainer
is missing: create an active Class, invite a Trainer and wait for acceptance,
then complete the slot form. Class creation and Owner-only Trainer invitation
open accessible native dialogs on the same screen. Staff sees the Owner guidance
for provisioning under `ROLES_PERMISSIONS.md`. A refresh action checks for newly
accepted Trainer access. When prerequisites exist, the slot form offers the same
inline add-class/invite-trainer shortcuts without losing the current draft.
