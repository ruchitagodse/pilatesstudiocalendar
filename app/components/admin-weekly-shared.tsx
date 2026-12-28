import Link from "next/link";
import type { ReactNode } from "react";
import { StudioIcon, type StudioIconName } from "./studio-icon";
import styles from "./admin-weekly.module.css";
export const weeklyBase = "/studio/fixed-schedules";
export const weeklySections = [
  { id: "classes", label: "Weekly Classes", icon: "calendar", href: `${weeklyBase}/classes` },
  { id: "customers", label: "Customer Patterns", icon: "users", href: `${weeklyBase}/customers` },
  { id: "reservations", label: "Reservations", icon: "list", href: `${weeklyBase}/reservations` },
  { id: "exceptions", label: "Exceptions", icon: "alert", href: `${weeklyBase}/exceptions` },
] as const;
export function WeeklyShell({ title, description, active, children, backHref = weeklyBase, backLabel = "Back to Weekly Setup", tabs = true }: { title: string; description: string; active?: string; children: ReactNode; backHref?: string; backLabel?: string; tabs?: boolean }) {
  return <main className={styles.page}>
    <Link className={styles.back} href={backHref} prefetch={false}><StudioIcon name="back" />{backLabel}</Link>
    <header className={styles.header}><h1>{title}</h1><p>{description}</p></header>
    {tabs && <nav className={styles.sections} aria-label="Weekly setup sections">{weeklySections.map(section => <Link key={section.id} href={section.href} prefetch={false} aria-current={active === section.id ? "page" : undefined}><StudioIcon name={section.icon} /><span>{section.label}</span></Link>)}</nav>}
    {children}
  </main>;
}
export function WeeklyBadge({ status, children }: { status: string; children?: ReactNode }) {
  return <span className={styles.badge} data-tone={status}>{children ?? status.replaceAll("_", " ").replaceAll("-", " ").replace(/^./, char => char.toUpperCase())}</span>;
}
export function WeeklyAvatar({ name }: { name: string }) { return <span className={styles.avatar} aria-hidden="true">{name.trim().charAt(0).toUpperCase() || "?"}</span>; }
export function WeeklyEmpty({ title, children, href, label = "Get started", icon = "calendar" }: { title: string; children?: ReactNode; href?: string; label?: string; icon?: StudioIconName }) {
  return <div className={styles.empty}><StudioIcon name={icon} /><h2>{title}</h2>{children && <p>{children}</p>}{href && <Link className={styles.primary} href={href}>{label}</Link>}</div>;
}
export function weeklyTimestamp(value: unknown, timezone: string) {
  if (!value) return "Date unavailable";
  const timestamp = value as { _seconds?: number; seconds?: number };
  const date = typeof value === "string" ? new Date(value) : new Date((timestamp._seconds ?? timestamp.seconds ?? NaN) * 1000);
  return Number.isNaN(date.getTime()) ? "Date unavailable" : new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: timezone }).format(date);
}
