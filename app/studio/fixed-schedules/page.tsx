import { redirect } from "next/navigation";
import { adminWeeklyContext } from "@/lib/admin-weekly";
import { WeeklyDashboard } from "./weekly-pages";

// Preserve links from existing Schedule, customer and occurrence screens.
export default async function FixedSchedulesPage({ searchParams }: { searchParams: Promise<{ section?: string; after?: string; afterSchedules?: string; requestAfter?: string; requestCustomer?: string; occurrenceCustomer?: string; occurrenceAfter?: string; slot?: string }> }) {
  await adminWeeklyContext();
  const q = await searchParams, base = "/studio/fixed-schedules";
  if (q.slot) redirect(`${base}/sessions/${encodeURIComponent(q.slot)}`);
  if (q.occurrenceCustomer) redirect(`${base}/reservations/${encodeURIComponent(q.occurrenceCustomer)}${q.occurrenceAfter ? `?after=${encodeURIComponent(q.occurrenceAfter)}` : ""}`);
  if (q.requestCustomer) redirect(`${base}/customers/${encodeURIComponent(q.requestCustomer)}/requests${q.requestAfter ? `?after=${encodeURIComponent(q.requestAfter)}` : ""}`);
  if (q.section || q.after || q.afterSchedules) {
    const section = q.section === "customers" || q.afterSchedules ? "customers" : q.section === "reservations" ? "reservations" : q.section === "exceptions" ? "exceptions" : "classes";
    const cursor = section === "customers" ? q.afterSchedules : q.after;
    redirect(`${base}/${section}${cursor ? `?after=${encodeURIComponent(cursor)}` : ""}`);
  }
  return <WeeklyDashboard />;
}
