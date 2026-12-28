import Link from "next/link";
import { StudioAction } from "@/app/components/studio-icon";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { WaitlistManagement } from "@/app/components/waitlist-management";
import styles from "@/app/components/studio-waitlist.module.css";
import { requireWorkspace } from "@/lib/auth/server";
import { getStudioWaitlistPage } from "@/lib/studio-waitlist";

export default async function StudioWaitlistPage({ searchParams }: { searchParams: Promise<{ after?: string }> }) {
  await connection();
  let principal;
  try { principal = await requireWorkspace("/studio"); } catch { redirect("/access-denied"); }
  const { after } = await searchParams;
  let page;
  try { page = await getStudioWaitlistPage(principal, { after }); }
  catch (error) {
    if (error instanceof Error && ["FORBIDDEN_WAITLIST", "INACTIVE_STUDIO"].includes(error.message)) redirect("/access-denied");
    throw error;
  }
  return <main className={styles.page}>
    <header className={styles.header}><h1><StudioAction icon="list">Waitlist</StudioAction></h1><Link prefetch={false} href="/studio/schedule"><StudioAction icon="calendar">Schedule</StudioAction></Link></header>
    <details className={styles.help}><summary><StudioAction icon="info">How the waitlist works</StudioAction></summary><p>Customers join when a class is full. The next eligible customer is booked automatically when a place opens. Staff can remove an entry with a reason.</p></details>
    <WaitlistManagement key={page.after ?? "first"} {...page} />
  </main>;
}
