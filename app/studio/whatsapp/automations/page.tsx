import Link from "next/link";
import { requireWorkspace } from "@/lib/auth/server";
import { AutomationSettingsPanel } from "./settings-panel";
import styles from "../whatsapp.module.css";

export default async function WhatsAppAutomationsPage() {
  await requireWorkspace("/studio");
  return <main className={styles.page}>
    <header className={styles.title}><div><span className={styles.eyebrow}>WhatsApp</span><h1>Automation settings</h1><p>Choose which automatic messages your studio enables.</p></div><Link href="/studio/whatsapp">Back to inbox</Link></header>
    <AutomationSettingsPanel />
  </main>;
}
