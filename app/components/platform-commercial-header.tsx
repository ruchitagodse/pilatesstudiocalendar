import Link from "next/link";
import { LogoutButton } from "./logout-button";
import { WorkspaceRefresh } from "./workspace-refresh";
import styles from "./commercial.module.css";

export function PlatformCommercialHeader({ title }: { title: string }) {
  return <header className={styles.header}><div><nav className={styles.nav} aria-label="Platform navigation"><Link prefetch={false} href="/super-admin">Studios</Link><Link prefetch={false} href="/super-admin/plans">Plan Management</Link></nav><p className={styles.meta}>SUPER ADMIN</p><h1>{title}</h1></div><div className={styles.nav}><WorkspaceRefresh/><LogoutButton/></div></header>;
}
