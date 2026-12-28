"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import type { DocumentData } from "firebase-admin/firestore";
import type { CustomerBookingView } from "@/lib/bookings";
import Link from "next/link";
import { FixedForm, FixedSelection } from "./fixed-setup-panel";
import { WeeklyPatternOverview, weeklyDate, weeklyDays, weeklyTime } from "./weekly-pattern-overview";
import { StudioIcon } from "./studio-icon";
import styles from "./customer-weekly-dashboard.module.css";

const sections = [
  { id: "overview", label: "Overview", icon: "calendar" },
  { id: "pattern", label: "Pattern", icon: "edit" },
  { id: "requests", label: "Requests", icon: "list" },
  { id: "manage", label: "Manage", icon: "settings" },
] as const;
type Section = typeof sections[number]["id"];
type Data = { series: DocumentData[]; schedules: DocumentData[]; nextSeries: string | null; generationEnabled?: boolean };
const isSection = (value: string): value is Section => sections.some(section => section.id === value);
function Hidden({ name, value }: { name: string; value: string | number }) { return <input type="hidden" name={name} value={value} />; }
function statusLabel(status?: string) {
  return ({ active: "Active", paused: "Paused", pending: "Awaiting staff approval", cancelled: "Cancelled", expired: "Expired" } as Record<string, string>)[status ?? ""] ?? "Not set up";
}
function requestDate(value: unknown, timezone: string) {
  if (!value) return "date unavailable";
  const timestamp = value as { _seconds?: number; seconds?: number };
  const seconds = timestamp._seconds ?? timestamp.seconds;
  const date = typeof value === "string" ? new Date(value) : new Date(typeof seconds === "number" ? seconds * 1000 : NaN);
  return Number.isNaN(date.getTime()) ? "date unavailable" : new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: timezone }).format(date);
}
function Badge({ children, confirmed = false }: { children: ReactNode; confirmed?: boolean }) {
  return <span className={`${styles.badge} ${confirmed ? styles.confirmed : ""}`}>{children}</span>;
}
function BookingCard({ booking }: { booking: CustomerBookingView }) {
  return <Link href={`/customer/slots/${encodeURIComponent(booking.slotId)}`} className={styles.session}>
    <span className={styles.dateTile}>{weeklyDays[new Date(`${booking.localDate}T12:00:00Z`).getUTCDay()].slice(0, 3)}<b>{booking.localDate.slice(-2)}</b></span>
    <span className={styles.sessionBody}><strong>{booking.className}</strong><span>{weeklyDate(booking.localDate)} · {weeklyTime(booking.startTime)}–{weeklyTime(booking.endTime)}</span><small>Trainer: {booking.trainerName}</small></span>
    <Badge confirmed>Confirmed booking</Badge>
  </Link>;
}

function ScheduleControl({ schedule, target }: { schedule: DocumentData; target: "active" | "paused" | "cancelled" }) {
  const dialog = useRef<HTMLDialogElement>(null), title = useId();
  const [notice, setNotice] = useState("");
  const label = target === "active" ? "Resume weekly schedule" : target === "paused" ? "Pause weekly schedule" : "Cancel weekly schedule";
  return <div className={styles.control}>
    <StudioIcon name={target === "cancelled" ? "close" : target === "paused" ? "pause" : "calendar"} />
    <div><h3>{label}</h3><p>{target === "active" ? "New automatic reservations can resume when your schedule and membership are eligible." : "Stops new automatic reservations. Your existing confirmed bookings remain."}</p></div>
    <button type="button" className={target === "cancelled" ? styles.danger : styles.secondary} onClick={() => dialog.current?.showModal()}>{target === "active" ? "Resume schedule" : target === "paused" ? "Pause schedule" : "Cancel schedule"}</button>
    {notice && <p role="status" className={styles.notice}>{notice}</p>}
    <dialog ref={dialog} className={styles.dialog} aria-labelledby={title}>
      <h2 id={title}>{label}?</h2>
      <p>{target === "active" ? "Resuming permits new reservations subject to the existing availability and membership rules. It does not create makeup sessions." : "Existing bookings stay confirmed. Manage each booking separately under the normal cancellation policy."}</p>
      <p>{target === "cancelled" ? "Restarting requires a new request and staff approval." : "This changes your weekly schedule only. Your membership is unchanged."}</p>
      <FixedForm kind="fixed.state" label={`Confirm ${target === "active" ? "resume" : target === "paused" ? "pause" : "cancellation"}`} onSaved={message => { dialog.current?.close(); setNotice(message); }}>
        <Hidden name="customerUid" value={schedule.id} /><Hidden name="expectedRevision" value={schedule.revision} /><Hidden name="status" value={target} />
      </FixedForm>
      <button className={styles.secondary} type="button" onClick={() => dialog.current?.close()}>Keep current schedule</button>
    </dialog>
  </div>;
}

export function CustomerWeeklyDashboard({ data, today, timezone, bookings, moreBookings, initialSection = "overview", children }: { data: Data; today: string; timezone: string; bookings: CustomerBookingView[]; moreBookings: boolean; initialSection?: string; children?: ReactNode }) {
  const [section, setSection] = useState<Section>(isSection(initialSection) ? initialSection : "overview");
  const [selectedDay, setSelectedDay] = useState(new Date(`${today}T12:00:00Z`).getUTCDay());
  const [startsOn, setStartsOn] = useState(today), [success, setSuccess] = useState("");
  const tabs = useRef<HTMLDivElement>(null), id = useId();
  const schedule = data.schedules[0];
  const current: DocumentData[] = schedule?.currentDetails ?? [];
  const latest: DocumentData[] = schedule?.latestDetails ?? [];
  const activeCount = schedule?.status === "active" ? current.length : 0;
  const requests: DocumentData[] = schedule?.requests ?? [];
  const pending = requests.filter(request => request.status === "pending").length;
  const nextBooking = bookings[0];
  const monday = new Date(`${today}T12:00:00Z`);
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  const dates = Array.from({ length: 7 }, (_, index) => new Date(monday.getTime() + index * 86400000).toISOString().slice(0, 10));
  const dayDate = dates.find(date => new Date(`${date}T12:00:00Z`).getUTCDay() === selectedDay)!;
  const selectedBookings = bookings.filter(booking => booking.localDate === dayDate);
  const selectedPreferences = current.filter(item => !item.unavailable && item.weekday === selectedDay);
  function navigate(value: Section) {
    setSection(value);
    const url = new URL(window.location.href);
    url.searchParams.set("section", value);
    window.history.replaceState(null, "", url);
    tabs.current?.scrollIntoView({ block: "nearest" });
  }
  return <div className={styles.dashboard}>
    <div className={styles.tabs} role="tablist" aria-label="Weekly schedule sections" ref={tabs} onKeyDown={event => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const index = sections.findIndex(item => item.id === section);
      const next = event.key === "Home" ? 0 : event.key === "End" ? 3 : (index + (event.key === "ArrowRight" ? 1 : -1) + 4) % 4;
      navigate(sections[next].id);
      tabs.current?.querySelectorAll<HTMLButtonElement>("[role=tab]")[next]?.focus();
    }}>
      {sections.map(item => <button key={item.id} id={`${id}-${item.id}-tab`} role="tab" aria-label={item.id === "requests" && pending > 0 ? `Requests, ${pending} pending` : item.label} aria-selected={section === item.id} aria-controls={`${id}-${item.id}`} tabIndex={section === item.id ? 0 : -1} onClick={() => navigate(item.id)}><span className={styles.tabIcon}><StudioIcon name={item.icon} />{item.id === "requests" && pending > 0 && <b className={styles.count} aria-hidden="true">{pending}</b>}</span><span>{item.label}</span></button>)}
    </div>

    <section role="tabpanel" id={`${id}-overview`} aria-labelledby={`${id}-overview-tab`} hidden={section !== "overview"} tabIndex={0}>
      <div className={styles.overviewGrid}>
        <article className={styles.card}>
          <div className={styles.heading}><Badge confirmed={schedule?.status === "active"}>{statusLabel(schedule?.status)}</Badge><button type="button" className={styles.textButton} onClick={() => navigate("pattern")}>Edit pattern</button></div>
          <h2>Your Weekly Pattern</h2><p>{activeCount} active weekly preference{activeCount === 1 ? "" : "s"}</p>
          {current.length ? <ul className={styles.preferences}>{current.map((item, index) => <li key={item.seriesId ?? index}><span className={styles.dayTile}>{item.unavailable ? "!" : weeklyDays[item.weekday].slice(0, 3)}</span><span className={styles.sessionBody}><strong>{item.className}</strong>{!item.unavailable && <><span>{weeklyTime(item.startTime)}–{weeklyTime(item.endTime)}</span><small>Trainer: {item.trainerName}</small></>}</span><Badge>Preference</Badge></li>)}</ul> : <p>{schedule?.status === "pending" ? "Your request is awaiting staff approval." : "Choose your preferred weekly classes to get started."}</p>}
          {schedule?.current && <small>From {weeklyDate(schedule.current.startsOn)}{schedule.current.endsOn ? ` through ${weeklyDate(schedule.current.endsOn)}` : ""}</small>}
          {schedule?.latest && (!schedule.current || schedule.latest.revision !== schedule.current.revision) && <details><summary>Next approved pattern · {weeklyDate(schedule.latest.startsOn)}</summary><WeeklyPatternOverview title="Next approved pattern" items={latest} startsOn={schedule.latest.startsOn} endsOn={schedule.latest.endsOn} /></details>}
        </article>
        <article className={styles.card}><div className={styles.heading}><StudioIcon name="calendar" /><h2>Next Reserved Session</h2></div>{nextBooking ? <BookingCard booking={nextBooking} /> : <><p>No upcoming confirmed reservation.</p><Link href="/customer">Browse available classes</Link></>}<Link className={styles.textLink} href="/customer/bookings">View all bookings</Link></article>
      </div>
      <h2 className={styles.sectionTitle}>Quick Actions</h2>
      <div className={styles.quickActions}><button onClick={() => navigate("pattern")}><StudioIcon name="edit" /><strong>Request New Pattern</strong><span>Choose your weekly classes</span></button><button onClick={() => navigate("manage")}><StudioIcon name={schedule?.status === "paused" ? "calendar" : "pause"} /><strong>{schedule?.status === "paused" ? "Resume Schedule" : "Manage Schedule"}</strong><span>Pause, resume or cancel</span></button></div>
      <article className={styles.card}>
        <div className={styles.heading}><h2>This Week at a Glance</h2><span className={styles.meta}>{weeklyDate(dates[0])}–{weeklyDate(dates[6])}</span></div>
        <div className={styles.week} aria-label="Monday to Sunday calendar">{dates.map(date => { const day = new Date(`${date}T12:00:00Z`).getUTCDay(); const hasPreference = current.some(item => !item.unavailable && item.weekday === day); const hasBooking = bookings.some(booking => booking.localDate === date); return <button key={date} type="button" aria-pressed={day === selectedDay} aria-label={`${weeklyDays[day]}, ${weeklyDate(date)}${hasPreference ? ", weekly preference" : ""}${hasBooking ? ", confirmed booking" : ""}`} onClick={() => setSelectedDay(day)}><span>{weeklyDays[day].slice(0, 3)}</span><strong>{Number(date.slice(-2))}</strong><span className={styles.markers} aria-hidden="true">{hasPreference && <i />}{hasBooking && <i data-booking />}</span></button>; })}</div>
        <p className={styles.legend}><span>○ Preference</span><span>● Confirmed booking</span></p>
        <h3>{weeklyDays[selectedDay]} · {weeklyDate(dayDate)}</h3>
        <div className={styles.daySessions}>{selectedBookings.map(booking => <BookingCard key={booking.id} booking={booking} />)}{selectedPreferences.map((item, index) => <div className={styles.session} key={item.seriesId ?? index}><span className={styles.sessionBody}><strong>{weeklyTime(item.startTime)}–{weeklyTime(item.endTime)}</strong><span>{item.className} · {item.trainerName}</span></span><Badge>Preference</Badge></div>)}</div>
        {!selectedBookings.length && !selectedPreferences.length && <p>No listed bookings or weekly preferences for this day.</p>}
        {moreBookings && <p className={styles.meta}>Showing the first {bookings.length} upcoming bookings. <Link href="/customer/bookings">View all bookings</Link> for the complete list.</p>}
      </article>
      <p className={styles.policy}>{data.generationEnabled ? "A preference guides automatic reservations; only a confirmed booking reserves a place." : "Automatic reservations are not enabled. A saved preference does not book a place."} Times shown in {timezone}.</p>
      <details className={styles.reservations}><summary>Reservation history &amp; alternative sessions</summary>{children}</details>
    </section>

    <section role="tabpanel" id={`${id}-pattern`} aria-labelledby={`${id}-pattern-tab`} hidden={section !== "pattern"} tabIndex={0}>
      <article className={styles.card}><h2>Request a Weekly Pattern</h2><p>Select your complete weekly pattern. Staff approval is required; submitting a request reserves no sessions.</p><p className={styles.meta}>Dates and times use {timezone}.</p>
        {success && <p role="status" className={styles.notice}>{success} <button type="button" className={styles.textButton} onClick={() => navigate("requests")}>Track your request</button></p>}
        {!data.series.length && !data.nextSeries ? <p>No weekly classes are available yet. Ask studio staff to create a weekly class.</p> : <FixedForm kind="fixed.request" label="Submit Request" onSaved={message => setSuccess(message)}>
          <Hidden name="expectedRevision" value={schedule?.revision ?? 0} />
          <label>Preferred start date<input type="date" name="startsOn" min={today} value={startsOn} onChange={event => setStartsOn(event.target.value)} required /></label>
          <label>Optional final date<input type="date" name="endsOn" min={startsOn || today} /></label>
          <FixedSelection key={`${schedule?.revision ?? 0}:${schedule?.id ?? "new"}`} series={data.series} nextSeries={data.nextSeries} selected={(schedule?.latest?.selections ?? []).map((item: DocumentData) => item.seriesId)} selectedChoices={latest.filter(item => !item.unavailable).map(item => ({ id: item.seriesId, latest: item }))} />
        </FixedForm>}
      </article>
    </section>

    <section role="tabpanel" id={`${id}-requests`} aria-labelledby={`${id}-requests-tab`} hidden={section !== "requests"} tabIndex={0}>
      <article className={styles.card}><div className={styles.heading}><h2>Change Requests</h2><Badge>{pending} pending on this page</Badge></div><p>Your approved pattern continues while staff review your request.</p>
        {!requests.length && <div className={styles.empty}><StudioIcon name="list" /><h3>No requests on this page</h3><p>Your pattern requests and staff decisions appear here.</p><button onClick={() => navigate("pattern")}>Request a pattern</button></div>}
        {[...requests].sort((a, b) => (a.status === "pending" ? 0 : 1) - (b.status === "pending" ? 0 : 1)).map(request => <article key={request.id} className={styles.request}>
          <div className={styles.heading}><h3>Weekly pattern request</h3><span className={`${styles.badge} ${request.status === "approved" ? styles.confirmed : request.status === "rejected" ? styles.rejected : ""}`}>{request.status === "pending" ? "Awaiting staff approval" : String(request.status).replace(/^./, c => c.toUpperCase())}</span></div>
          <p>Requested {requestDate(request.createdAt, timezone)}</p>
          <p>Preferred from {weeklyDate(request.startsOn)}{request.endsOn ? ` through ${weeklyDate(request.endsOn)}` : " · No final date"}</p>
          <small>Requested classes · current class details</small><ul className={styles.requestItems}>{(request.seriesIds ?? []).map((seriesId: string) => { const item = data.series.find(series => series.id === seriesId)?.latest ?? [...current, ...latest].find(series => series.seriesId === seriesId); return <li key={seriesId}>{item && !item.unavailable ? `${weeklyDays[item.weekday]} · ${weeklyTime(item.startTime)}–${weeklyTime(item.endTime)} · ${item.className} · ${item.trainerName}` : "Weekly class details unavailable on this page"}</li>; })}</ul>
          {request.status === "pending" && <FixedForm kind="fixed.request.state" label="Withdraw request"><Hidden name="customerUid" value={schedule!.id} /><Hidden name="requestId" value={request.id} /><Hidden name="status" value="withdrawn" /></FixedForm>}
        </article>)}
        {schedule?.nextRequests && <Link className={styles.textLink} href={`?section=requests&requestAfter=${encodeURIComponent(schedule.nextRequests)}`}>More change requests</Link>}
      </article>
    </section>

    <section role="tabpanel" id={`${id}-manage`} aria-labelledby={`${id}-manage-tab`} hidden={section !== "manage"} tabIndex={0}>
      <article className={styles.card}><div className={styles.heading}><h2>Manage Schedule</h2><Badge>{statusLabel(schedule?.status)}</Badge></div><p>Weekly schedule controls are separate from your membership. Pausing does not pause your membership.</p>
        {schedule && ["active", "paused"].includes(schedule.status) && <ScheduleControl key={`${schedule.id}:${schedule.status}`} schedule={schedule} target={schedule.status === "paused" ? "active" : "paused"} />}
        {schedule && ["active", "paused", "pending"].includes(schedule.status) && <ScheduleControl schedule={schedule} target="cancelled" />}
        {(!schedule || ["expired", "cancelled"].includes(schedule.status)) && <div className={styles.empty}><p>{schedule ? "A new request and staff approval are required to restart." : "Request a weekly pattern to set up your schedule."}</p><button onClick={() => navigate("pattern")}>Request a pattern</button></div>}
        <Link className={styles.textLink} href="/customer/bookings">Manage existing confirmed bookings</Link>
      </article>
    </section>
  </div>;
}
