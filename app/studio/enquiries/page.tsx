import { connection } from "next/server";
import { redirect } from "next/navigation";
import { Timestamp } from "firebase-admin/firestore";
import { requireWorkspace } from "@/lib/auth/server";
import { readDocument } from "@/lib/firebase/reads";
import { connectionSummary, listEnquiries } from "@/lib/meta-leads/service";
import { ListPagination } from "@/app/components/list-pagination";
import { WorkspaceRefresh } from "@/app/components/workspace-refresh";
import { EnquiryList } from "./enquiry-list";
import styles from "./enquiries.module.css";

export default async function EnquiriesPage({ searchParams }: { searchParams: Promise<{ after?: string }> }) {
  await connection();
  let actor;
  try { actor = await requireWorkspace("/studio"); } catch { redirect("/access-denied"); }
  const { after } = await searchParams;
  const [page, studio] = await Promise.all([listEnquiries(actor, after), readDocument(`studios/${actor.studioId}`)]);
  let configured: ReturnType<typeof connectionSummary> = []; let configurationError = false;
  try { configured = connectionSummary(actor); } catch { configurationError = true; }
  const timezone = String(studio.data()?.timezone || "Asia/Kolkata");
  const rows = page.docs.map(doc => {
    const data = doc.data();
    return { id: doc.id, name: String(data.name || "Name not supplied"), phone: String(data.phone || ""), email: String(data.email || ""),
      pageName: String(data.pageName || "Meta lead form"), status: String(data.status || "new"),
      received: data.receivedAt instanceof Timestamp ? data.receivedAt.toDate().toLocaleString("en-IN", { timeZone: timezone, dateStyle: "medium", timeStyle: "short" }) : "Date unavailable" };
  });
  return <main className={styles.page}>
    <header className={styles.heading}><div><span className={styles.eyebrow}>Sales enquiries</span><h1>Enquiries</h1><p>New interest in your studio, in one place.</p></div><WorkspaceRefresh /></header>
    <aside className={styles.connection} role="note"><span className={styles.dot} data-ready={configured.length > 0} /><p><strong>{configurationError ? "Meta configuration needs attention" : configured.length ? "Meta lead capture configured" : "Connect your Meta lead forms"}</strong><span>{configurationError ? "Ask your platform administrator to check the lead connection settings. Saved enquiries remain available below." : configured.length ? configured.map(c => `${c.pageName} · ${c.formCount} form${c.formCount === 1 ? "" : "s"}`).join(" / ") : "Your platform administrator will link your Facebook Page and forms. New submissions will appear here after setup."}</span></p></aside>
    <EnquiryList rows={rows} />
    <ListPagination pathname="/studio/enquiries" after={after} nextCursor={page.nextCursor} />
    <p className={styles.footnote}>Times shown in {timezone}. WhatsApp automation is not enabled for these enquiries.</p>
  </main>;
}
