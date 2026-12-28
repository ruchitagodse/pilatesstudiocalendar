import styles from "./enquiries.module.css";
export default function Loading() { return <main className={styles.page} role="status"><span className="sr-only">Loading enquiries…</span><div className={styles.skeletonTitle} aria-hidden="true" /><div className={styles.panel} aria-hidden="true">{[0, 1, 2].map(n => <div className={styles.skeletonRow} key={n} />)}</div></main>; }
