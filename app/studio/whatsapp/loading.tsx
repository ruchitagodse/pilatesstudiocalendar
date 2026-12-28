import { InboxSkeleton } from "./whatsapp-inbox";
import styles from "./whatsapp.module.css";

export default function Loading() {
  return <main className={styles.page}><div className={styles.loadingHeader} aria-hidden="true"><span className={styles.loadingHeading} /><span className={styles.loadingSubtitle} /></div><InboxSkeleton /></main>;
}
