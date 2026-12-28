"use client";
import styles from "./enquiries.module.css";
export default function Error({ reset }: { reset: () => void }) { return <main className={styles.page}><section className={styles.detailPanel} role="alert"><h1>Enquiries could not be loaded</h1><p>Please try again.</p><button className={styles.button} onClick={reset}>Try again</button></section></main>; }
