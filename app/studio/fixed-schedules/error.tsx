"use client";
import Link from "next/link";
import styles from "@/app/components/admin-weekly.module.css";
export default function WeeklyError({ reset }: { reset: () => void }) {
  return <main className={styles.page}><section className={styles.card} role="alert"><h1>Weekly Setup Couldn’t Load</h1><p>Try again to retrieve current studio data. If a save was in progress, refresh to confirm its recorded result before making another change.</p><div className={styles.actions}><button onClick={reset}>Try Again</button><Link className={styles.secondary} href="/studio/schedule">Back to Schedule</Link></div></section></main>;
}
