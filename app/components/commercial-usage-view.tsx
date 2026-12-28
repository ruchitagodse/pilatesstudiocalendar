import { commercialLimitKeys, commercialLimitLabels, commercialUsageStatus } from "@/lib/commercial-presentation";
import type { PlatformStudioCommercialView } from "@/lib/commercial-views";
import styles from "./commercial.module.css";

export function UsageMetric({ label, usage, maximum }: { label: string; usage: number | null; maximum: number | null }) {
  const status = commercialUsageStatus(usage, maximum);
  const percent = usage === null || maximum === null ? null : maximum === 0 ? 100 : Math.min(100, usage / maximum * 100);
  return <section className={`${styles.card} ${styles.metric}`}><h3>{label}</h3><strong>{usage === null ? "Unavailable" : usage.toLocaleString("en-IN")} / {maximum === null ? "Not configured" : maximum.toLocaleString("en-IN")}</strong>
    {percent !== null && <progress max={100} value={percent} aria-label={`${label} capacity usage`}/>}
    <p className={styles.status} data-status={status}>{status}</p></section>;
}
export function StudioCommercialUsage({ data }: { data: PlatformStudioCommercialView }) {
  const counts = { maxCustomers: data.activeCustomers, maxTrainers: data.activeTrainers, maxMonthlyBookings: data.activeBookings };
  return <>
    <section className={styles.card}><h2>Assigned plan</h2><p><strong>{data.configuration.planName ?? "Not assigned"}</strong>{data.configuration.templateVersion !== null && ` · assigned template version ${data.configuration.templateVersion}`}</p>
      <p>{data.configuration.enforcementEnabled ? "The stored configuration reports enforcement enabled. These controls cannot change enforcement." : "Enforcement is disabled. Usage warnings do not block studio operations."}</p>
      <p className={styles.meta}>Studio status: {data.studio.status} · Timezone: {data.studio.timezone} · Current confirmation month: {data.currentMonth}</p>
    </section>
    {data.coverage === "pending_migration" && <p role="status" className={styles.notice}>Booking usage is pending migration. Historical totals are unavailable until attribution is reconciled; partial counters are not presented as full usage.</p>}
    <div className={styles.grid}>{commercialLimitKeys.map(key => <UsageMetric key={key} label={commercialLimitLabels[key]} usage={counts[key]} maximum={data.configuration.limits[key]}/>)}</div>
  </>;
}
export function CommercialUsageHistory({ data }: { data: PlatformStudioCommercialView }) {
  return <section className={`${styles.card} ${styles.history}`} tabIndex={0} aria-label="Monthly booking usage history"><h2>Monthly booking usage history</h2>
    {data.history.length === 0 ? <p>{data.coverage === "complete" ? "No recorded booking usage months yet." : "Historical usage is pending migration. There are no recorded monthly rows to display."}</p> :
      <table><caption>Oldest confirmation month first. Currently non-cancelled reservations grouped by original confirmation month in studio time. Later cancellations adjust their original month. {data.coverage !== "complete" && "Counts remain unavailable while historical coverage is pending."}</caption>
        <thead><tr><th scope="col">Confirmation month</th><th scope="col">Active bookings</th><th scope="col">Coverage</th><th scope="col">Last updated</th></tr></thead>
        <tbody>{data.history.map(row => <tr key={row.month}><th scope="row">{row.month}{row.month === data.currentMonth ? " (current)" : ""}</th><td>{row.activeBookings === null ? "Unavailable" : row.activeBookings.toLocaleString("en-IN")}</td><td>{data.coverage === "complete" ? "Complete" : "Pending migration"}</td><td>{row.updatedAt ? <time dateTime={row.updatedAt}>{new Intl.DateTimeFormat("en-IN", { timeZone: data.studio.timezone, dateStyle: "medium", timeStyle: "short" }).format(new Date(row.updatedAt))}</time> : "Unavailable"}</td></tr>)}</tbody>
      </table>}
    <p className={styles.hint}>History lists recorded months and uses each month&apos;s current non-cancelled count. Customer and trainer counts above are current membership counts.</p>
  </section>;
}
