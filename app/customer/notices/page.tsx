import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { requireWorkspace } from "@/lib/auth/server";
import { noticePage } from "@/lib/booking-notices";
import { CustomerBookingShell } from "@/app/components/customer-booking-shell";
import styles from "@/app/components/fixed-setup.module.css";
export default async function CustomerNoticesPage({searchParams}:{searchParams:Promise<{after?:string}>}){await connection();let p;try{p=await requireWorkspace("/customer");}catch{redirect("/access-denied");}const q=await searchParams,page=await noticePage(p,{after:q.after});return <CustomerBookingShell active="bookings" title="Studio updates" subtitle="Cancellation notices and your original membership sessions."><section className={styles.page}>{!page.rows.length&&<p>No studio cancellation notices.</p>}{page.rows.map(r=><article className={styles.panel} key={r.id}><p role="status">{r.message}</p><Link href="/customer/bookings">Review your bookings</Link></article>)}{page.next&&<Link href={`?after=${encodeURIComponent(page.next)}`}>Older studio notices</Link>}<Link href="/customer">Browse available sessions</Link></section></CustomerBookingShell>;}
