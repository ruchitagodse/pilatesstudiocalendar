import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { requireWorkspace } from "@/lib/auth/server";
import { getOwnerUsage } from "@/lib/owner-usage";
import { OwnerUsagePanel } from "@/app/components/owner-usage";
import { AdminPageHeader } from "@/app/components/admin-ui";
import styles from "@/app/components/owner-usage.module.css";

export default async function StudioUsagePage({ searchParams }: { searchParams: Promise<{ after?: string | string[] }> }) {
  await connection();
  let principal;
  try { principal = await requireWorkspace("/studio"); } catch { redirect("/access-denied"); }
  if (!principal.roles.includes("owner")) redirect("/access-denied");
  const params = await searchParams;
  let usage;
  try { usage = await getOwnerUsage(principal, { history: true, after: typeof params.after === "string" ? params.after : undefined }); }
  catch (error) {
    if (error instanceof Error && ["FORBIDDEN_OWNER_USAGE", "INACTIVE_STUDIO", "MEMBERSHIP_INACTIVE"].includes(error.message)) redirect("/access-denied");
    throw error;
  }
  return <main className={styles.page}>
    <AdminPageHeader eyebrow="Studio account" title="Plan & usage" description="Your studio’s current capacity and monthly booking history." />
    <OwnerUsagePanel usage={usage} detail />
    <section className={styles.panel} aria-labelledby="monthly-usage-history"><h2 id="monthly-usage-history">Monthly booking history</h2>
      <p>Confirmation months in {usage.timezone}, oldest first. Historical totals are shown without comparison to today’s plan limits.</p>
      {usage.activeBookings === null ? <p>History is pending migration. No partial totals are displayed.</p> : usage.history.length ? <ul className={styles.history}>{usage.history.map(row => <li key={row.month}><time dateTime={row.month}>{row.month}</time><span>{row.activeBookings.toLocaleString("en-IN")} bookings</span></li>)}</ul> : <p>No recorded booking usage in this history page.</p>}
      <nav className={styles.pagination} aria-label="Monthly usage history pages">{params.after && <Link prefetch={false} href="/studio/usage">First months</Link>}{usage.nextCursor && <Link prefetch={false} href={`/studio/usage?after=${usage.nextCursor}`}>More months →</Link>}</nav>
    </section>
    <Link prefetch={false} href="/studio">Back to dashboard</Link>
  </main>;
}
