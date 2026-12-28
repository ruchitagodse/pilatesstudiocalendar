import Link from "next/link";
import type { Principal } from "@/lib/auth/server";
import { getOwnerUsage, type OwnerUsage } from "@/lib/owner-usage";
import { capacityMessage } from "@/lib/owner-usage-logic";
import { commercialUsageStatus } from "@/lib/commercial-presentation";
import styles from "./owner-usage.module.css";

export function UsageMeter({ label, used, limit }: { label: string; used: number | null; limit: number | null }) {
  const status = commercialUsageStatus(used, limit);
  const percent = used !== null && limit !== null ? (limit === 0 ? 100 : Math.min(100, used / limit * 100)) : null;
  const text = `${used === null ? "Pending migration" : used.toLocaleString("en-IN")} / ${limit === null ? "Not configured" : limit.toLocaleString("en-IN")}`;
  return <div className={styles.meter} data-status={status}>
    <div className={styles.row}><strong>{label}</strong><span>{text}</span></div>
    {percent !== null && <div className={styles.track} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={`${text}. ${status}`}><span style={{ width: `${percent}%` }} /></div>}
    <p>{status}</p>
  </div>;
}

export function OwnerUsagePanel({ usage, detail = false }: { usage: OwnerUsage; detail?: boolean }) {
  const reached = [[usage.activeCustomers, usage.limits?.maxCustomers], [usage.activeTrainers, usage.limits?.maxTrainers], [usage.activeBookings, usage.limits?.maxMonthlyBookings]].some(([used, limit]) => used != null && limit != null && used >= limit);
  return <section className={styles.panel} aria-labelledby="studio-plan-usage">
    <div className={styles.row}><div><p className={styles.eyebrow}>STUDIO PLAN & USAGE</p><h2 id="studio-plan-usage">{usage.planName}</h2></div>{!detail && <Link prefetch={false} href="/studio/usage">View usage details →</Link>}</div>
    <p>Booking month: {usage.month} · {usage.timezone}</p>
    <div className={styles.meters}>
      <UsageMeter label="Active customers" used={usage.activeCustomers} limit={usage.limits?.maxCustomers ?? null} />
      <UsageMeter label="Active trainers" used={usage.activeTrainers} limit={usage.limits?.maxTrainers ?? null} />
      <UsageMeter label="Monthly bookings" used={usage.activeBookings} limit={usage.limits?.maxMonthlyBookings ?? null} />
    </div>
    {usage.activeBookings === null && <p>Monthly booking usage is pending migration. Totals will appear once historical usage has been verified.</p>}
    {reached && <p className={styles.notice}>{capacityMessage}</p>}
    {usage.contact && <a className={styles.contact} href={usage.contact}>Contact PROSPERA</a>}
    {detail && <><p>{usage.enforcementEnabled ? "Capacity enforcement is enabled." : "Capacity enforcement is disabled."} Only PROSPERA can change your studio’s commercial plan or capacity.</p><p>Customer credit plans and subscription balances are managed separately.</p></>}
  </section>;
}

export async function OwnerUsageCard({ principal }: { principal: Principal }) {
  if (!principal.roles.includes("owner")) return null;
  let usage: OwnerUsage;
  try { usage = await getOwnerUsage(principal); } catch {
    return <section className={styles.panel} aria-label="Studio plan usage"><h2>Studio plan & usage</h2><p>Usage is unavailable. <Link prefetch={false} href="/studio/usage">Try viewing usage details</Link></p></section>;
  }
  return <OwnerUsagePanel usage={usage} />;
}
