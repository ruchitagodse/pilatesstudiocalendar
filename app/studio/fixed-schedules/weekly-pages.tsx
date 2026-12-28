import Link from "next/link";
import { notFound } from "next/navigation";
import type { DocumentData } from "firebase-admin/firestore";
import { adminWeeklyContext, weeklyDashboardData, weeklyClassPage, weeklyClassDetail, weeklyCustomerDetail, weeklyExceptionPage, weeklyOptions, weeklyReservationPage } from "@/lib/admin-weekly";
import { fixedCustomerChoices, fixedSeriesChoices, getFixedSetupPage, datedSlotFingerprint } from "@/lib/fixed-setup";
import { readDocument } from "@/lib/firebase/reads";
import { fixedDocumentId } from "@/lib/fixed-schedule-contracts";
import { getFixedOccurrencePage } from "@/lib/fixed-alternatives";
import { FixedAlternativesPanel } from "@/app/components/fixed-alternatives-panel";
import { FixedMaterialize, DatedFixedEditor } from "@/app/components/fixed-setup-panel";
import { WeeklyShell, weeklyBase, weeklySections, WeeklyAvatar, WeeklyBadge, WeeklyEmpty, weeklyTimestamp } from "@/app/components/admin-weekly-shared";
import { WeeklyClassEditor, WeeklyClassList, WeeklyCustomerDirectory, WeeklyAssignForm, WeeklyApprovalEditor, WeeklyScheduleControls, WeeklyConfirmAction, WeeklyRequestedClasses, WeeklyReservations, WeeklyExceptions, WeeklyExceptionEditor } from "@/app/components/admin-weekly-controls";
import { StudioIcon } from "@/app/components/studio-icon";
import { ListPagination } from "@/app/components/list-pagination";
import { WeeklyPatternOverview, weeklyDate } from "@/app/components/weekly-pattern-overview";
import { studioActivityLabel, studioActivityDestination } from "@/lib/studio-activity";
import styles from "@/app/components/admin-weekly.module.css";

export type WeeklyQuery = { after?: string; date?: string; request?: string; saved?: string };
export type WeeklyPageProps = { searchParams: Promise<WeeklyQuery> };
export type WeeklyClassProps = WeeklyPageProps & { params: Promise<{ seriesId: string }> };
export type WeeklyCustomerProps = WeeklyPageProps & { params: Promise<{ customerUid: string }> };

export async function WeeklyDashboard() {
  const context = await adminWeeklyContext(), data = await weeklyDashboardData();
  const labels = ["Weekly Classes", "Active Patterns", "Confirmed Reservations", "Recorded Exceptions"];
  return <WeeklyShell title="Weekly Setup" description="Manage weekly classes, customer patterns and studio exceptions." backHref="/studio/schedule" backLabel="Back to Schedule" tabs={false}>
    <div className={styles.stats}>{weeklySections.map((section, index) => <Link key={section.id} className={styles.stat} href={section.href}><StudioIcon name={section.icon} /><strong>{data.counts[index]}</strong><span>{labels[index]}</span></Link>)}</div>
    <h2>Quick Actions</h2><div className={styles.quick}><Link href={`${weeklyBase}/classes/new`}><StudioIcon name="add" /><span>Add<br />Weekly Class</span></Link><Link href={`${weeklyBase}/customers/assign`}><StudioIcon name="users" /><span>Assign<br />Pattern</span></Link><Link href={`${weeklyBase}/exceptions/new`}><StudioIcon name="calendar" /><span>Add<br />Exception</span></Link></div>
    <div className={styles.heading}><h2>Recent Studio Activity</h2><Link href="/studio/activity">View All</Link></div>
    <article className={styles.card}>{data.activity.length ? <ul className={styles.activity}>{data.activity.map(row => <li key={row.id}><Link href={String(row.action).startsWith("fixed.") ? weeklyBase : studioActivityDestination(String(row.action), String(row.targetId ?? ""), row)}><StudioIcon name={String(row.action).includes("request") ? "clock" : "check"} /><span><strong>{studioActivityLabel(String(row.action))}</strong><small>{row.result === "success" ? "Recorded successfully" : String(row.result ?? "Recorded activity")}</small></span><time>{weeklyTimestamp(row.createdAt, context.timezone)}</time></Link></li>)}</ul> : <WeeklyEmpty title="No recent activity">Changes appear here after they are recorded.</WeeklyEmpty>}</article>
    <p className={styles.notice}><StudioIcon name="info" />{context.generationEnabled ? "Automatic reservations are enabled. Only confirmed bookings reserve places." : "Automatic reservations are disabled. Saving a weekly preference does not book a place."} Dates and times use {context.timezone}.</p>
    <Link className={styles.secondary} href={`${weeklyBase}/customers`}>Review Customer Patterns</Link>
  </WeeklyShell>;
}

export async function WeeklyClassesPage({ searchParams }: WeeklyPageProps) {
  const query = await searchParams, data = await weeklyClassPage(query.after);
  return <WeeklyShell active="classes" title="Weekly Classes" description="Reusable weekly classes with a trainer, day, time and capacity.">
    {query.saved && <p role="status" className={styles.statusMessage}>Weekly class saved. Create dated sessions from the class detail page when needed.</p>}
    <WeeklyClassList rows={data.rows} /><ListPagination pathname={`${weeklyBase}/classes`} after={query.after} nextCursor={data.next} />
  </WeeklyShell>;
}
export async function WeeklyNewClassPage() {
  const [context, options] = await Promise.all([adminWeeklyContext(), weeklyOptions()]);
  return <WeeklyShell active="classes" title="Create Weekly Class" description="Generate dated sessions after saving. Template revisions leave existing sessions unchanged." backHref={`${weeklyBase}/classes`} backLabel="Back to Weekly Classes" tabs={false}><WeeklyClassEditor options={options} today={context.today} timezone={context.timezone} /></WeeklyShell>;
}
export async function WeeklyClassPage({ params }: WeeklyClassProps) {
  const { seriesId } = await params, [row, context] = await Promise.all([weeklyClassDetail(seriesId), adminWeeklyContext()]);
  const version = row.latest;
  return <WeeklyShell active="classes" title={version.className} description="Review this weekly template and create its missing dated sessions." backHref={`${weeklyBase}/classes`} backLabel="Back to Weekly Classes">
    <article className={`${styles.card} ${styles.pattern}`}><div className={styles.heading}><h2>Weekly Class</h2><WeeklyBadge status={version.status} /></div><WeeklyPatternOverview title="Template schedule" items={[version]} startsOn={version.startsOn} endsOn={version.endsOn} /><p>Capacity: {version.capacity} · Studio time: {context.timezone}</p><Link className={styles.primary} href={`${weeklyBase}/classes/${encodeURIComponent(seriesId)}/edit`}><StudioIcon name="edit" />Edit Template</Link></article>
    <article className={`${styles.card} ${styles.formArea}`}><h2>Create Dated Sessions</h2><p>Creates missing sessions within the existing 28-day window. Existing sessions are preserved. This action itself makes no customer bookings.</p><FixedMaterialize seriesId={seriesId} /></article>
    {!!row.reviews?.length && <article className={styles.card}><h2>Time Reviews</h2>{row.reviews.map((review: DocumentData) => <p role="status" key={review.id}>{weeklyDate(review.localDate)} · Revision {review.revision}: {review.code === "AMBIGUOUS_STUDIO_TIME" ? "This local time occurs twice." : "This local time does not exist."} Approve a valid future template time before creating this session.</p>)}</article>}
    <Link className={styles.secondary} href="/studio/schedule">View Dated Sessions</Link>
  </WeeklyShell>;
}
export async function WeeklyEditClassPage({ params }: WeeklyClassProps) {
  const { seriesId } = await params, [row, context, options] = await Promise.all([weeklyClassDetail(seriesId), adminWeeklyContext(), weeklyOptions()]);
  return <WeeklyShell active="classes" title="Edit Weekly Class" description="Approve a future template revision. Already-created sessions and confirmed bookings stay unchanged." backHref={`${weeklyBase}/classes/${encodeURIComponent(seriesId)}`} backLabel="Back to Weekly Class" tabs={false}><WeeklyClassEditor key={`${row.id}:${row.revision}`} series={row} options={options} today={context.today} timezone={context.timezone} /></WeeklyShell>;
}

export async function WeeklyCustomersPage({ searchParams }: WeeklyPageProps) {
  const query = await searchParams, context = await adminWeeklyContext();
  const data = await getFixedSetupPage(context.principal, undefined, query.after);
  return <WeeklyShell active="customers" title="Customer Patterns" description="Review, approve and manage customer weekly schedules."><WeeklyCustomerDirectory schedules={data.schedules} series={data.series} timezone={context.timezone} /><ListPagination pathname={`${weeklyBase}/customers`} after={query.after} nextCursor={data.nextSchedules} /></WeeklyShell>;
}
export async function WeeklyAssignPage() {
  const context = await adminWeeklyContext(), [series, customers] = await Promise.all([fixedSeriesChoices(context.principal), fixedCustomerChoices(context.principal)]);
  return <WeeklyShell active="customers" title="Assign Customer Pattern" description="Choose a customer and approve their complete weekly pattern against an eligible membership." backHref={`${weeklyBase}/customers`} backLabel="Back to Customer Patterns" tabs={false}><WeeklyAssignForm series={series.series} cursor={series.nextSeries} customers={customers.customers} nextCustomers={customers.next} today={context.today} /></WeeklyShell>;
}
function CustomerIdentity({ row }: { row: DocumentData }) {
  return <article className={`${styles.card} ${styles.person} ${styles.customerIdentity}`}><WeeklyAvatar name={row.choice.customerName} /><div><h2>{row.choice.customerName}</h2><p>{row.choice.subscriptionName}</p></div><WeeklyBadge status={row.status} /><Link className={styles.profileLink} href={`/studio/customers/${encodeURIComponent(row.id)}`}>View Profile</Link></article>;
}
function CustomerTabs({ uid, active }: { uid: string; active: string }) {
  const base = `${weeklyBase}/customers/${encodeURIComponent(uid)}`;
  return <nav className={styles.customerTabs} aria-label="Customer pattern sections">{[{ id: "pattern", label: "Pattern", href: base, icon: "calendar" }, { id: "requests", label: "Requests", href: `${base}/requests`, icon: "clock" }, { id: "history", label: "History", href: `${base}/history`, icon: "history" }].map(item => <Link key={item.id} href={item.href} aria-current={active === item.id ? "page" : undefined}><StudioIcon name={item.icon as "calendar" | "clock" | "history"} />{item.label}</Link>)}</nav>;
}
export async function WeeklyCustomerPage({ params }: WeeklyCustomerProps) {
  const { customerUid } = await params, row = await weeklyCustomerDetail(customerUid), href = `${weeklyBase}/customers/${encodeURIComponent(customerUid)}`;
  return <WeeklyShell active="customers" title="Customer Pattern" description="Assign, review and manage this customer’s weekly schedule." backHref={`${weeklyBase}/customers`} backLabel="Back to Customer Patterns" tabs={false}>
    <CustomerIdentity row={row} /><CustomerTabs uid={customerUid} active="pattern" />
    {row.current ? <article className={`${styles.card} ${styles.pattern}`}><div className={styles.heading}><h2>{["cancelled", "expired"].includes(row.status) ? "Last Approved Pattern" : "Current Approved Pattern"}</h2><WeeklyBadge status={row.status} /></div><WeeklyPatternOverview showTitle={false} title="Weekly preferences" items={row.currentDetails} startsOn={row.current.startsOn} endsOn={row.current.endsOn} /></article> : <WeeklyEmpty title="No current approved pattern" href={`${href}/edit`} label="Approve Pattern">Pending requests and future approvals do not confirm any bookings.</WeeklyEmpty>}
    {row.latest && (!row.current || row.latest.revision !== row.current.revision) && <article className={`${styles.card} ${styles.pattern}`}><div className={styles.heading}><h2>Next Approved Pattern</h2><WeeklyBadge status="upcoming" /></div><WeeklyPatternOverview showTitle={false} title="Upcoming weekly preferences" items={row.latestDetails} startsOn={row.latest.startsOn} endsOn={row.latest.endsOn} /></article>}
    <p className={styles.notice}><StudioIcon name="info" />Weekly preferences are separate from confirmed bookings. Pausing the weekly schedule does not pause the membership.</p>
    <WeeklyScheduleControls schedule={row} /><div className={styles.actions}><Link className={styles.primary} href={`${href}/edit`}><StudioIcon name="edit" />Change / Rebind Pattern</Link><Link className={styles.secondary} href={`${weeklyBase}/reservations/${encodeURIComponent(customerUid)}`}><StudioIcon name="calendar" />Reservations &amp; Offers</Link></div>
  </WeeklyShell>;
}
export async function WeeklyCustomerEditPage({ params, searchParams }: WeeklyCustomerProps) {
  const { customerUid } = await params, query = await searchParams, context = await adminWeeklyContext();
  const [row, series] = await Promise.all([weeklyCustomerDetail(customerUid, undefined, query.request), fixedSeriesChoices(context.principal)]);
  return <WeeklyShell active="customers" title={row.selectedRequest ? "Review Pattern Request" : "Change / Rebind Pattern"} description="Approve a new weekly revision and explicitly select the membership that funds future reservations." backHref={`${weeklyBase}/customers/${encodeURIComponent(customerUid)}`} backLabel="Back to Customer Pattern" tabs={false}><CustomerIdentity row={row} /><WeeklyApprovalEditor key={`${row.id}:${row.revision}:${row.selectedRequest?.id ?? "edit"}`} row={row} series={series.series} cursor={series.nextSeries} today={context.today} timezone={context.timezone} /></WeeklyShell>;
}
export async function WeeklyCustomerRequestsPage({ params, searchParams }: WeeklyCustomerProps) {
  const { customerUid } = await params, query = await searchParams, context = await adminWeeklyContext();
  const [row, series] = await Promise.all([weeklyCustomerDetail(customerUid, query.after), fixedSeriesChoices(context.principal)]);
  const href = `${weeklyBase}/customers/${encodeURIComponent(customerUid)}`;
  return <WeeklyShell active="customers" title="Customer Change Requests" description="Review requested changes and their recorded approval status." backHref={`${weeklyBase}/customers`} backLabel="Back to Customer Patterns" tabs={false}><CustomerIdentity row={row} /><CustomerTabs uid={customerUid} active="requests" />
    {!row.requests.length && <WeeklyEmpty title="No requests on this page" icon="list">Requests and their staff decisions appear here.</WeeklyEmpty>}
    {row.requests.map((request: DocumentData) => <article key={request.id} className={styles.card}><div className={styles.heading}><h2>Weekly Pattern Request</h2><WeeklyBadge status={request.status}>{request.status === "pending" ? "Awaiting staff approval" : undefined}</WeeklyBadge></div><p>Requested {weeklyTimestamp(request.createdAt, context.timezone)}</p><p>Preferred from {weeklyDate(request.startsOn)}{request.endsOn ? ` through ${weeklyDate(request.endsOn)}` : " · No final date"}</p><WeeklyRequestedClasses ids={request.seriesIds} series={series.series} details={[...row.currentDetails, ...row.latestDetails]} /><small>Class details reflect the loaded class versions. Review approval to resolve all requested classes.</small>{request.status === "pending" && <div className={styles.actions}><Link className={styles.primary} href={`${href}/edit?request=${encodeURIComponent(request.id)}`}>Review &amp; Approve</Link><WeeklyConfirmAction kind="fixed.request.state" fields={{ customerUid, requestId: request.id, status: "rejected" }} label="Reject" title="Reject request?" description="The current approved pattern and existing bookings remain unchanged. The decision is retained in request history." danger icon="close" /></div>}</article>)}
    <ListPagination pathname={`${href}/requests`} after={query.after} nextCursor={row.nextRequests} />
  </WeeklyShell>;
}
export async function WeeklyCustomerHistoryPage({ params, searchParams }: WeeklyCustomerProps) {
  const { customerUid } = await params, query = await searchParams, context = await adminWeeklyContext(), row = await weeklyCustomerDetail(customerUid, undefined, undefined, query.after ?? "");
  return <WeeklyShell active="customers" title="Pattern History" description="Approved weekly revisions remain available for review." backHref={`${weeklyBase}/customers`} backLabel="Back to Customer Patterns" tabs={false}><CustomerIdentity row={row} /><CustomerTabs uid={customerUid} active="history" />
    <article className={styles.card}>{row.history.length ? <ol className={styles.history}>{row.history.map((revision: DocumentData) => <li key={revision.id}><div className={styles.heading}><h2>Approved Pattern · Revision {revision.revision}</h2><WeeklyBadge status={revision.revision === row.current?.revision ? "active" : "approved"}>{revision.revision === row.current?.revision ? "Current" : "Approved"}</WeeklyBadge></div><p>Effective {weeklyDate(revision.startsOn)}{revision.endsOn ? ` through ${weeklyDate(revision.endsOn)}` : " · No final date"}</p><p>{revision.selections?.length ?? 0} weekly preference{revision.selections?.length === 1 ? "" : "s"}</p>{revision.approval?.approvedAtMs && <small>Approved {weeklyTimestamp(new Date(revision.approval.approvedAtMs).toISOString(), context.timezone)}</small>}</li>)}</ol> : <WeeklyEmpty title="No approved history">Revisions appear after staff approval. Request decisions are available under Requests.</WeeklyEmpty>}</article><ListPagination pathname={`${weeklyBase}/customers/${encodeURIComponent(customerUid)}/history`} after={query.after} nextCursor={row.nextHistory} />
  </WeeklyShell>;
}

export async function WeeklyReservationsPage({ searchParams }: WeeklyPageProps) {
  const query = await searchParams, context = await adminWeeklyContext(), page = await weeklyReservationPage(query.date, query.after);
  return <WeeklyShell active="reservations" title="Reservations" description="Actual dated customer bookings, distinct from weekly preferences.">
    <form className={styles.toolbar}><label>Seven days starting<input type="date" name="date" required defaultValue={page.start} /></label><button>Show Dates</button></form><p className={styles.meta}>{weeklyDate(page.start)}–{weeklyDate(page.end)} · {context.timezone}</p>
    <WeeklyReservations rows={page.rows} timezone={context.timezone} /><ListPagination pathname={`${weeklyBase}/reservations`} after={query.after} nextCursor={page.next} params={{ date: page.start }} />
    <div className={styles.notice}><StudioIcon name="info" /><span>To review generated reservations and alternative offers, open a <Link href={`${weeklyBase}/customers`}>customer pattern</Link> and choose Reservations &amp; Offers.</span></div>
  </WeeklyShell>;
}
export async function WeeklyCustomerReservationsPage({ params, searchParams }: WeeklyCustomerProps) {
  const { customerUid } = await params, query = await searchParams, context = await adminWeeklyContext();
  const [row, occurrences] = await Promise.all([weeklyCustomerDetail(customerUid), getFixedOccurrencePage(context.principal, { customerUid, after: query.after })]);
  return <WeeklyShell active="reservations" title="Customer Reservations & Offers" description="Generated occurrence history, booking outcomes and alternative offers." backHref={`${weeklyBase}/customers/${encodeURIComponent(customerUid)}`} backLabel="Back to Customer Pattern"><CustomerIdentity row={row} /><FixedAlternativesPanel key={JSON.stringify(occurrences)} initial={occurrences} staff /><ListPagination pathname={`${weeklyBase}/reservations/${encodeURIComponent(customerUid)}`} after={query.after} nextCursor={occurrences.next} /><Link className={styles.secondary} href={`/studio/customers/${encodeURIComponent(customerUid)}`}>View Customer Bookings</Link></WeeklyShell>;
}
export async function WeeklyExceptionsPage({ searchParams }: WeeklyPageProps) {
  const query = await searchParams, context = await adminWeeklyContext(), page = await weeklyExceptionPage(query.after);
  return <WeeklyShell active="exceptions" title="Exceptions" description="Manage holidays, studio closures and trainer unavailability, with impact review."><WeeklyExceptions rows={page.rows} timezone={context.timezone} /><ListPagination pathname={`${weeklyBase}/exceptions`} after={query.after} nextCursor={page.next} /></WeeklyShell>;
}
export async function WeeklyNewExceptionPage() {
  const context = await adminWeeklyContext(), [series, options] = await Promise.all([fixedSeriesChoices(context.principal), weeklyOptions()]);
  return <WeeklyShell active="exceptions" title="Add Exception" description="Select the date and scope, review affected sessions, then confirm with a reason." backHref={`${weeklyBase}/exceptions`} backLabel="Back to Exceptions" tabs={false}><WeeklyExceptionEditor series={series.series} trainers={options.trainers} /><p className={styles.notice}><StudioIcon name="info" />Booked sessions require explicit cancellation and recovery review. A weekly template edit never silently moves a confirmed booking.</p><Link className={styles.secondary} href="/studio/closures">Open Cancellation &amp; Recovery</Link></WeeklyShell>;
}
export async function WeeklyDatedSessionPage({ params }: { params: Promise<{ slotId: string }> }) {
  const { slotId } = await params, context = await adminWeeklyContext();
  if (!fixedDocumentId.safeParse(slotId).success) notFound();
  const [slot, options] = await Promise.all([readDocument(`${context.root}/slots/${slotId}`), weeklyOptions()]);
  const data = slot.data(); if (!slot.exists || !data?.fixedIdentity) notFound();
  const view = { id: slot.id, className: String(data.className ?? "Class"), localDate: String(data.localDate), startTime: String(data.startTime), endTime: String(data.endTime), trainerUid: String(data.trainerUid), capacity: Number(data.capacity), confirmedBookingCount: Number(data.confirmedBookingCount ?? 0), fingerprint: datedSlotFingerprint(data) };
  return <WeeklyShell active="classes" title="Review Dated Session" description="Review a change to an already-created weekly session." backHref="/studio/schedule" backLabel="Back to Schedule" tabs={false}><div className={styles.formArea}><DatedFixedEditor slot={view} trainers={options.trainers} /></div></WeeklyShell>;
}
