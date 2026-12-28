import { redirect } from "next/navigation";
import { connection } from "next/server";
import Link from "next/link";
import { StudioAction,StudioIcon } from "@/app/components/studio-icon";
import { requireWorkspace } from "@/lib/auth/server";
import { getAttendanceRoster, type AttendanceRoster } from "@/lib/attendance";
import { getTrainerSlotsPage } from "@/lib/trainer-schedule";
import { ListPagination } from "@/app/components/list-pagination";
import { TrainerAttendance } from "./trainer-attendance";
import styles from "../trainer-ui.module.css";

type View = "today" | "upcoming" | "history";

function displayDate(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map(Number);
  if (!year || !month || !day) return dateKey;
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, day)));
}

function DateTabs({ active }: { active: View }) {
  const tabs: { value: View; label: string }[] = [{ value: "today", label: "Today" }, { value: "upcoming", label: "Upcoming" }, { value: "history", label: "History" }];
  return <nav className={styles.tabs} aria-label="Attendance period">{tabs.map((tab) => <Link prefetch={false} key={tab.value} href={tab.value === "today" ? "/trainer/attendance" : `/trainer/attendance?view=${tab.value}`} aria-current={active === tab.value ? "page" : undefined}><StudioAction icon={tab.value==="today"?"calendar":tab.value==="upcoming"?"clock":"history"}>{tab.label}</StudioAction></Link>)}</nav>;
}

export default async function TrainerAttendancePage({ searchParams }: { searchParams: Promise<{ view?: string | string[]; after?: string | string[] }> }) {
  await connection();
  let principal;
  try { principal = await requireWorkspace("/trainer"); } catch { redirect("/access-denied"); }

  const params = await searchParams;
  const requestedView = params.view;
  const view: View = requestedView === "upcoming" || requestedView === "history" ? requestedView : "today";
  const page = await getTrainerSlotsPage(principal, { period: view, after: typeof params.after === "string" ? params.after : undefined, includeDrafts: false, includeRosterCounts: false });
  const { timezone, today } = page;
  const filteredSlots = page.items;
  const results = await Promise.all(filteredSlots.map(async (slot) => {
    try { return await getAttendanceRoster(principal, slot.id); } catch (error) { console.error("Studio Calendar trainer attendance list failed for slot.", error); return null; }
  }));
  const rosters = results.filter((roster): roster is AttendanceRoster => roster !== null).map(roster=>({...roster,entries:roster.entries.map(entry=>({...entry,customerEmail:""}))}));

  return <main className={styles.page}>
    <header className={styles.header}>
      <h1><StudioAction icon="check">Attendance</StudioAction></h1>
    </header>
    <DateTabs active={view} />
    <section className={styles.schedule} aria-labelledby="attendance-date">
      <header className={styles.sectionHeading}><h2 id="attendance-date">{view === "today" ? displayDate(today) : view === "upcoming" ? "Upcoming classes" : "Attendance history"}</h2><span className={styles.muted}>{rosters.length} {rosters.length === 1 ? "class" : "classes"} on this page</span></header>
      {results.some(roster=>roster===null)&&<p role="alert">Some class rosters could not be loaded. Use Refresh to try again.</p>}
      <TrainerAttendance key={`${view}:${page.after??""}`} rosters={rosters} emptyLabel={results.some(roster=>roster===null) ? "Class rosters could not be loaded. Use Refresh to try again." : view === "today" ? "No classes scheduled for today." : view === "upcoming" ? "No upcoming classes assigned." : "No earlier classes to show."} />
    </section>
    <ListPagination pathname="/trainer/attendance" after={page.after} nextCursor={page.nextCursor} params={{view}}/>
    <p className={styles.timezone}><StudioIcon name="clock"/>Studio time · {timezone}</p>
  </main>;
}
