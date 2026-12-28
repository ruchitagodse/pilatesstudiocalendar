"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { DocumentData } from "firebase-admin/firestore";
import { FixedForm, FixedSelection, FixedNewApproval, FixedExceptionForm } from "./fixed-setup-panel";
import type { FixedSetupKind } from "@/lib/fixed-setup-schema";
import { StudioIcon, type StudioIconName } from "./studio-icon";
import { weeklyDate, weeklyDays, weeklyTime } from "./weekly-pattern-overview";
import { weeklyBase, WeeklyAvatar, WeeklyBadge, WeeklyEmpty, weeklyTimestamp } from "./admin-weekly-shared";
import styles from "./admin-weekly.module.css";

function Hidden({ name, value }: { name: string; value: string | number }) { return <input type="hidden" name={name} value={value} />; }

export function WeeklyConfirmAction({ kind, fields, label, title, description, icon = "check", danger = false }: { kind: FixedSetupKind; fields: Record<string, string | number>; label: string; title: string; description: string; icon?: StudioIconName; danger?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null), id = useId();
  const [message, setMessage] = useState("");
  return <div>
    <button className={danger ? styles.danger : styles.secondary} type="button" onClick={() => dialog.current?.showModal()}><StudioIcon name={icon} />{label}</button>
    {message && <p className={styles.statusMessage} role="status">{message}</p>}
    <dialog ref={dialog} className={styles.dialog} aria-labelledby={id}><h2 id={id}>{title}</h2><p>{description}</p>
      <FixedForm kind={kind} label={`Confirm ${label.toLowerCase()}`} onSaved={value => { dialog.current?.close(); setMessage(value); }}>{Object.entries(fields).map(([name, value]) => <Hidden key={name} name={name} value={value} />)}</FixedForm>
      <button className={styles.secondary} type="button" onClick={() => dialog.current?.close()}>Go back</button>
    </dialog>
  </div>;
}

export function WeeklyScheduleControls({ schedule }: { schedule: DocumentData }) {
  return <div className={styles.controls}>
    {["active", "paused"].includes(schedule.status) && <WeeklyConfirmAction kind="fixed.state" fields={{ customerUid: schedule.id, expectedRevision: schedule.revision, status: schedule.status === "paused" ? "active" : "paused" }} label={schedule.status === "paused" ? "Resume Schedule" : "Pause Schedule"} title={schedule.status === "paused" ? "Resume weekly schedule?" : "Pause weekly schedule?"} icon="pause" description={schedule.status === "paused" ? "New automatic reservations can resume when the approved pattern, membership and availability are eligible. Existing bookings remain unchanged." : "Stops new automatic reservations. Existing confirmed bookings remain. This does not pause the customer’s membership."} />}
    {["active", "paused", "pending"].includes(schedule.status) && <WeeklyConfirmAction kind="fixed.state" fields={{ customerUid: schedule.id, expectedRevision: schedule.revision, status: "cancelled" }} label="Cancel Schedule" title="Cancel weekly schedule?" icon="close" danger description="Stops future automatic reservations. Existing bookings remain and must be managed separately. Restarting requires a new staff approval." />}
  </div>;
}

function Field({ label, icon, children }: { label: string; icon: StudioIconName; children: ReactNode }) {
  return <label><span className={styles.fieldLabel}><StudioIcon name={icon} />{label}</span>{children}</label>;
}
export function WeeklyClassEditor({ series, options, today, timezone }: { series?: DocumentData; options: { classes: { id: string; name: string }[]; trainers: { id: string; name: string }[] }; today: string; timezone: string }) {
  const router = useRouter(), value = series?.latest;
  const min = series ? new Date(new Date(`${today}T12:00:00Z`).getTime() + 86400000).toISOString().slice(0, 10) : today;
  const [start, setStart] = useState(min);
  if (!options.classes.length || !options.trainers.length) return <WeeklyEmpty title="Complete your class setup first" href={!options.classes.length ? "/studio/classes" : "/studio/trainer"} label={!options.classes.length ? "Manage classes" : "Review trainers"}>An active class and an active studio trainer are required.</WeeklyEmpty>;
  return <div className={`${styles.formArea} ${styles.classEditor}`}><article className={styles.card}>
    <FixedForm kind="fixed.series.save" label={series ? "Approve Template Revision" : "Save Weekly Class"} onSaved={() => { if (!series) router.push(`${weeklyBase}/classes?saved=1`); }}>
      <Hidden name="seriesId" value={series?.id ?? ""} /><Hidden name="expectedRevision" value={series?.revision ?? 0} />
      <Field label="Class" icon="list"><select name="classId" required defaultValue={value?.classId ?? ""}><option value="" disabled>Select class</option>{options.classes.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
      <Field label="Trainer" icon="user"><select name="trainerUid" required defaultValue={value?.trainerUid ?? ""}><option value="" disabled>Select trainer</option>{options.trainers.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
      <Field label="Weekday" icon="calendar"><select name="weekday" defaultValue={value?.weekday ?? 2}>{weeklyDays.map((day, index) => <option key={day} value={index}>{day}</option>)}</select></Field>
      <Field label="Effective from" icon="calendar"><input type="date" name="effectiveFrom" required min={min} value={start} onChange={event => setStart(event.target.value)} /><small>{series ? "Choose tomorrow or later. Existing dated sessions stay unchanged." : "Choose today or a later date."}</small></Field>
      <Field label="Start time" icon="clock"><input name="startTime" type="time" required defaultValue={value?.startTime ?? "18:00"} /></Field>
      <Field label="End time" icon="clock"><input name="endTime" type="time" required defaultValue={value?.endTime ?? "19:00"} /></Field>
      <Field label="Capacity" icon="users"><input name="capacity" type="number" min={1} max={100} required defaultValue={value?.capacity ?? 8} /></Field>
      <Field label="Template state" icon="settings"><select name="status" defaultValue={value?.status ?? "active"}>{["active", "draft", "paused", "retired"].map(status => <option key={status} value={status}>{status.replace(/^./, char => char.toUpperCase())}</option>)}</select></Field>
      <Field label="Optional final date" icon="calendar"><input name="endsOn" type="date" min={start} defaultValue={value?.endsOn ?? ""} /></Field>
    </FixedForm>
    <p className={styles.notice}><StudioIcon name="info" />All dates and times use {timezone}. Saving a template does not itself confirm any customer booking.</p>
  </article></div>;
}

export function WeeklyAssignForm({ series, cursor, customers, nextCustomers, today }: { series: DocumentData[]; cursor: string | null; customers: DocumentData[]; nextCustomers: string | null; today: string }) {
  const router = useRouter();
  return <article className={`${styles.card} ${styles.formArea}`}><h2>Assign a Customer Pattern</h2><p>Select a customer to load their current revision and eligible membership.</p><FixedNewApproval series={series} cursor={cursor} initialCustomers={customers} nextCustomers={nextCustomers} today={today} onCreate={() => router.push(`${weeklyBase}/classes/new`)} /></article>;
}

export function WeeklyApprovalEditor({ row, series, cursor, today, timezone }: { row: DocumentData; series: DocumentData[]; cursor: string | null; today: string; timezone: string }) {
  const request = row.selectedRequest;
  const minimum = row.approval ? new Date(new Date(`${today}T12:00:00Z`).getTime() + 86400000).toISOString().slice(0, 10) : today;
  const initial = request?.startsOn && request.startsOn > minimum ? request.startsOn : minimum;
  const [start, setStart] = useState(initial);
  const [saved, setSaved] = useState(false);
  const detailHref = `${weeklyBase}/customers/${encodeURIComponent(row.id)}`;
  if (saved) return <article className={styles.card}><p role="status" className={styles.statusMessage}>Weekly preferences approved. Existing confirmed bookings remain unchanged.</p><Link className={styles.primary} href={detailHref}>View Customer Pattern</Link></article>;
  if (request && request.status !== "pending") return <WeeklyEmpty title="This request was already reviewed" href={`${detailHref}/requests`} label="View requests">Its current status is {request.status}. Refresh the customer pattern before making another change.</WeeklyEmpty>;
  if (!row.choice?.subscriptionId) return <WeeklyEmpty title="No eligible active membership" href={`/studio/customers/${encodeURIComponent(row.id)}`} label="Review membership">An active, unexpired membership must be selected before approval.</WeeklyEmpty>;
  const selected = request?.seriesIds ?? (row.latest?.selections ?? row.selections ?? []).map((item: DocumentData) => item.seriesId);
  const details: DocumentData[] = [...(row.requestDetails ?? []), ...(row.latestDetails ?? [])];
  return <article className={`${styles.card} ${styles.formArea}`}><h2>{request ? "Review Requested Pattern" : "Change / Rebind Pattern"}</h2><p>A future approval creates a new pattern revision. Existing confirmed bookings remain unchanged.</p>
    <FixedForm kind="fixed.schedule.approve" label={request ? "Approve Request" : "Approve Weekly Pattern"} onSaved={() => setSaved(true)}>
      <Hidden name="customerUid" value={row.id} /><Hidden name="expectedRevision" value={row.revision} /><Hidden name="requestId" value={request?.id ?? ""} />
      <Field label="Effective from" icon="calendar"><input type="date" name="effectiveFrom" required min={minimum} value={start} onChange={event => setStart(event.target.value)} /><small>Inclusive, in {timezone}. The current pattern continues until then.</small></Field>
      <Field label="Optional final date" icon="calendar"><input name="endsOn" type="date" min={start} defaultValue={request?.endsOn ?? ""} /></Field>
      <Field label="Membership for this approval" icon="membership"><select name="boundSubscriptionId" required defaultValue=""><option value="" disabled>Select eligible membership</option><option value={row.choice.subscriptionId}>{row.choice.subscriptionName}</option></select></Field>
      <FixedSelection series={series} nextSeries={cursor} selected={selected} selectedChoices={details.filter((item, index) => !item.unavailable && details.findIndex(other => other.seriesId === item.seriesId) === index).map(item => ({ id: item.seriesId, latest: item }))} />
    </FixedForm>
  </article>;
}

export function WeeklyExceptionEditor({ series, trainers }: { series: DocumentData[]; trainers: { id: string; name: string }[] }) {
  return <div className={`${styles.card} ${styles.formArea}`}><FixedExceptionForm series={series} trainers={trainers} /></div>;
}

export function WeeklyClassList({ rows }: { rows: DocumentData[] }) {
  const [search, setSearch] = useState(""), [status, setStatus] = useState("all");
  const visible = rows.filter(row => (status === "all" || row.latest.status === status) && `${row.latest.className} ${row.latest.trainerName} ${weeklyDays[row.latest.weekday]}`.toLowerCase().includes(search.toLowerCase()));
  return <><div className={styles.toolbar}><label className={styles.search}><StudioIcon name="search" /><span className="sr-only">Search weekly classes on this page</span><input type="search" placeholder="Search class, trainer or day" value={search} onChange={event => setSearch(event.target.value)} /></label><label>Template state<select value={status} onChange={event => setStatus(event.target.value)}>{["all", "active", "draft", "paused", "retired"].map(value => <option key={value} value={value}>{value === "all" ? "All states" : value}</option>)}</select></label></div>
    <div className={styles.heading}><h2>Weekly Classes <small>({visible.length} on this page)</small></h2><Link className={styles.primary} href={`${weeklyBase}/classes/new`}><StudioIcon name="add" />Add Weekly Class</Link></div>
    {!visible.length && <WeeklyEmpty title="No matching weekly classes" href={`${weeklyBase}/classes/new`} label="Create Weekly Class">Change the filters or continue to the next page.</WeeklyEmpty>}
    <div className={styles.grid}>{visible.map(row => <article className={styles.card} key={row.id}><div className={styles.heading}><h2>{row.latest.className}</h2><WeeklyBadge status={row.latest.status} /></div><div className={styles.facts}><span className={styles.fact}><StudioIcon name="calendar" />{weeklyDays[row.latest.weekday]} · {weeklyTime(row.latest.startTime)}–{weeklyTime(row.latest.endTime)}</span><span className={styles.fact}><StudioIcon name="user" />Trainer: {row.latest.trainerName}</span><span className={styles.fact}><StudioIcon name="users" />Capacity: {row.latest.capacity}</span><span className={styles.fact}><StudioIcon name="clock" />From {weeklyDate(row.latest.startsOn)}{row.latest.endsOn ? ` through ${weeklyDate(row.latest.endsOn)}` : ""}</span></div><div className={styles.actions}><Link className={styles.secondary} href={`${weeklyBase}/classes/${encodeURIComponent(row.id)}`}><StudioIcon name="calendar" />View Class</Link><Link className={styles.primary} href={`${weeklyBase}/classes/${encodeURIComponent(row.id)}/edit`}><StudioIcon name="edit" />Edit Template</Link></div></article>)}</div>
  </>;
}

export function WeeklyRequestedClasses({ ids, series, details = [] }: { ids: string[]; series: DocumentData[]; details?: DocumentData[] }) {
  return <div className={styles.selectionLines}>{ids.map(id => { const item = details.find(value => value.seriesId === id) ?? series.find(value => value.id === id)?.latest; return <p key={id}><StudioIcon name="calendar" /><span>{item && !item.unavailable ? <><strong>{weeklyDays[item.weekday]} · {weeklyTime(item.startTime)}–{weeklyTime(item.endTime)}</strong><small>{item.className} · Trainer: {item.trainerName}</small></> : "Class details unavailable on this page"}</span></p>; })}</div>;
}

export function WeeklyCustomerDirectory({ schedules, series, timezone }: { schedules: DocumentData[]; series: DocumentData[]; timezone: string }) {
  const [status, setStatus] = useState("pending"), [search, setSearch] = useState("");
  const entries = schedules.flatMap(row => (row.requests ?? []).map((request: DocumentData) => ({ row, request }))) as { row: DocumentData; request: DocumentData }[];
  const requests = entries.filter(({ row, request }) => request.status === status && String(row.choice?.customerName ?? "Customer").toLowerCase().includes(search.toLowerCase()));
  const patterns = schedules.filter(row => String(row.choice?.customerName ?? "Customer").toLowerCase().includes(search.toLowerCase()));
  return <><div className={`${styles.toolbar} ${styles.directoryToolbar}`}><label className={styles.search}><StudioIcon name="search" /><span className="sr-only">Search customers on this page</span><input value={search} type="search" placeholder="Search customer name" onChange={event => setSearch(event.target.value)} /></label><Link className={styles.primary} href={`${weeklyBase}/customers/assign`}><StudioIcon name="add" />Assign Pattern</Link></div>
    <div className={styles.filters} aria-label="Pattern request status on this page">{["pending", "approved", "rejected", "patterns"].map(value => <button key={value} type="button" aria-pressed={status === value} onClick={() => setStatus(value)}>{`${value === "patterns" ? "Patterns" : value.replace(/^./, char => char.toUpperCase())} (${value === "patterns" ? schedules.length : entries.filter(entry => entry.request.status === value).length})`}</button>)}</div>
    {status === "patterns" ? <div className={styles.grid}>{patterns.map(row => <article key={row.id} className={styles.card}><div className={styles.person}><WeeklyAvatar name={row.choice?.customerName ?? "Customer"} /><div><h2>{row.choice?.customerName ?? "Customer"}</h2><p>{row.choice?.subscriptionName}</p></div><WeeklyBadge status={row.status} /></div><WeeklyRequestedClasses ids={(row.current?.selections ?? row.latest?.selections ?? row.selections ?? []).map((item: DocumentData) => item.seriesId)} series={series} details={row.currentDetails?.length ? row.currentDetails : row.latestDetails} /><div className={styles.actions}><Link className={styles.primary} href={`${weeklyBase}/customers/${encodeURIComponent(row.id)}`}>View Pattern</Link></div></article>)}</div> : <div className={styles.grid}>{requests.map(({ row, request }) => {
      const href = `${weeklyBase}/customers/${encodeURIComponent(row.id)}`;
      return <article key={`${row.id}:${request.id}`} className={styles.card}><div className={styles.person}><WeeklyAvatar name={row.choice?.customerName ?? "Customer"} /><div><h2>{row.choice?.customerName ?? "Customer"}</h2><small>Requested: {weeklyTimestamp(request.createdAt, timezone)}</small><p>{request.seriesIds.length} class{request.seriesIds.length === 1 ? "" : "es"} / week</p></div><WeeklyBadge status={request.status} /></div><WeeklyRequestedClasses ids={request.seriesIds} series={series} details={[...(row.currentDetails ?? []), ...(row.latestDetails ?? [])]} /><p className={styles.meta}>Preferred from {weeklyDate(request.startsOn)}</p><div className={styles.actions}>{request.status === "pending" ? <><Link className={styles.primary} href={`${href}/edit?request=${encodeURIComponent(request.id)}`}>Review &amp; Approve</Link><WeeklyConfirmAction kind="fixed.request.state" fields={{ customerUid: row.id, requestId: request.id, status: "rejected" }} label="Reject" title="Reject pattern request?" description="The current approved pattern and existing bookings remain unchanged. This decision is recorded in request history." icon="close" danger /></> : <Link className={styles.primary} href={`${href}/requests`}>View Request History</Link>}</div></article>;
    })}</div>}
    {!(status === "patterns" ? patterns : requests).length && <WeeklyEmpty title={status === "patterns" ? "No customer patterns on this page" : `No ${status} requests on this page`} icon="users" href={`${weeklyBase}/customers/assign`} label="Assign Pattern">Try another filter or continue to the next page.</WeeklyEmpty>}
    <p className={styles.compactNote}>Search and counts apply to loaded customers and their loaded request pages. Open a customer for full request history.</p>
  </>;
}

export function WeeklyReservations({ rows, timezone }: { rows: DocumentData[]; timezone: string }) {
  const [search, setSearch] = useState(""), [status, setStatus] = useState("all");
  const classes = [...new Set(rows.map(row => String(row.className ?? "Class")))];
  const [className, setClassName] = useState("all");
  const visible = rows.filter(row => (status === "all" || (status === "cancelled" ? row.status.startsWith("cancelled") || row.status === "voided" : row.status === status)) && (className === "all" || row.className === className) && `${row.customerName} ${row.className} ${row.trainerName}`.toLowerCase().includes(search.toLowerCase()));
  return <><div className={styles.toolbar}><label className={styles.search}><StudioIcon name="search" /><span className="sr-only">Search bookings on this page</span><input type="search" placeholder="Search customer, class or trainer" value={search} onChange={event => setSearch(event.target.value)} /></label><label>Class<select value={className} onChange={event => setClassName(event.target.value)}><option value="all">All classes</option>{classes.map(value => <option key={value}>{value}</option>)}</select></label><label>Booking status<select value={status} onChange={event => setStatus(event.target.value)}>{["all", "confirmed", "cancelled", "attended", "no-show"].map(value => <option key={value}>{value}</option>)}</select></label></div>
    <div className={styles.heading}><h2>Bookings ({visible.length} on this page)</h2><Link className={styles.secondary} href="/studio/waitlist">View Waitlists</Link></div>
    {!visible.length && <WeeklyEmpty title="No matching bookings on this page">Try another date, change the filters, or continue to the next page. A weekly preference alone is not a booking.</WeeklyEmpty>}
    <div className={styles.grid}>{visible.map(row => <article key={row.id} className={styles.card}><div className={styles.person}><WeeklyAvatar name={row.customerName} /><div><h2>{row.customerName}</h2><p>{row.className}</p></div><WeeklyBadge status={row.status} /></div><div className={styles.facts}><span className={styles.fact}><StudioIcon name="calendar" />{weeklyDate(row.localDate)}</span><span className={styles.fact}><StudioIcon name="clock" />{weeklyTime(row.startTime)}–{weeklyTime(row.endTime)}</span><span className={styles.fact}><StudioIcon name="user" />Trainer: {row.trainerName}</span><span className={styles.fact}><StudioIcon name="users" />{row.booked} / {row.capacity} places currently booked</span></div><div className={styles.actions}><Link className={styles.secondary} href={`/studio/customers/${encodeURIComponent(row.customerUid)}`}>View Customer</Link><Link className={styles.primary} href={`/studio/attendance/${encodeURIComponent(row.slotId)}`}>View Session Roster</Link></div></article>)}</div><p className={styles.compactNote}>Dates and times use {timezone}. Status filters and counts apply to this booking page. Waitlist entries are managed separately.</p>
  </>;
}

export function WeeklyExceptions({ rows, timezone }: { rows: DocumentData[]; timezone: string }) {
  const [scope, setScope] = useState("all"), [month, setMonth] = useState("");
  const visible = rows.filter(row => (scope === "all" || row.scope === scope) && (!month || row.localDate.startsWith(month)));
  return <><div className={styles.toolbar}><label>Month<input type="month" value={month} onChange={event => setMonth(event.target.value)} /></label><label>Scope<select value={scope} onChange={event => setScope(event.target.value)}><option value="all">All scopes</option><option value="studio">Whole studio</option><option value="trainer">Trainer</option><option value="series">Weekly class</option></select></label>{month && <button className={styles.secondary} onClick={() => setMonth("")}>All dates</button>}</div><div className={styles.heading}><h2>Exceptions ({visible.length} on this page)</h2><Link className={styles.primary} href={`${weeklyBase}/exceptions/new`}><StudioIcon name="add" />Add Exception</Link></div>
    {visible.map(row => <article key={row.id} className={`${styles.card} ${styles.exceptionRow}`}><span className={styles.monthTile}><span>{new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" }).format(new Date(`${row.localDate}T12:00:00Z`))}</span><strong>{Number(row.localDate.slice(-2))}</strong></span><div><div className={styles.heading}><h3>{row.scope === "studio" ? "Studio / Holiday Exception" : row.scope === "trainer" ? "Trainer Exception" : "Weekly Class Exception"}</h3><WeeklyBadge status="recorded">Recorded</WeeklyBadge></div><p>{weeklyDate(row.localDate)}{row.scopeName ? ` · ${row.scopeName}` : ""}</p><p>Reason: {row.reason}</p><small>Recorded {weeklyTimestamp(row.createdAt, timezone)}</small><div className={styles.actions}><Link className={styles.secondary} href={`/studio/schedule?date=${encodeURIComponent(row.localDate)}&view=day`}>View Affected Date</Link><Link className={styles.secondary} href="/studio/closures">Cancellation &amp; Recovery</Link></div></div></article>)}
    {!visible.length && <WeeklyEmpty title="No recorded exceptions on this page" href={`${weeklyBase}/exceptions/new`} label="Add Exception">Change the filters or continue to the next page.</WeeklyEmpty>}
    <p className={styles.notice}><StudioIcon name="info" />Exceptions apply to their recorded date and scope. Booked-session cancellations require the existing cancellation and recovery review.</p>
  </>;
}
