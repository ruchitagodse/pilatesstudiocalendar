"use client";
import Link from "next/link";
import styles from "@/app/components/commercial.module.css";
export default function ErrorPage({ reset }: { reset: () => void }) { return <main className={styles.page}><h1>Platform information is unavailable</h1><p role="alert">Studio configuration or usage could not be loaded. No usage values have been estimated. Try again or ask platform support to review the configuration.</p><button className={styles.retry} onClick={reset}>Try again</button><nav className={styles.nav}><Link href="/super-admin">Studios</Link><Link href="/super-admin/plans">Plan Management</Link></nav></main>; }
