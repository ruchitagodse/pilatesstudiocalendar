import Link from "next/link";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { Timestamp } from "firebase-admin/firestore";
import { requireWorkspace } from "@/lib/auth/server";
import { readDocument } from "@/lib/firebase/reads";
import { getEnquiry } from "@/lib/meta-leads/service";
import { StudioAction } from "@/app/components/studio-icon";
import styles from "../enquiries.module.css";

export default async function EnquiryDetail({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  let actor;
  try { actor = await requireWorkspace("/studio"); } catch { redirect("/access-denied"); }
  const { id } = await params;
  const [lead, studio] = await Promise.all([getEnquiry(actor, id), readDocument(`studios/${actor.studioId}`)]);
  if (!lead) notFound();
  const timezone = String(studio.data()?.timezone || "Asia/Kolkata");
  const date = (value: unknown) => value instanceof Timestamp ? value.toDate().toLocaleString("en-IN", { timeZone: timezone, dateStyle: "medium", timeStyle: "short" }) : "Unavailable";
  const fields = (lead.fields || []) as { name: string; values: string[] }[];
  return <main className={styles.page}><Link prefetch={false} className={styles.back} href="/studio/enquiries"><StudioAction icon="back">Enquiries</StudioAction></Link><header className={styles.heading}><div><span className={styles.eyebrow}>Meta lead form</span><h1>{String(lead.name)}</h1><p>Received {date(lead.receivedAt)} · {timezone}</p></div><span className={styles.status}>{String(lead.status)}</span></header>
    <div className={styles.details}><section className={styles.detailPanel}><h2>Contact details</h2><dl><dt>Name</dt><dd>{String(lead.name)}</dd><dt>Phone</dt><dd>{String(lead.phone || "Not supplied")}</dd><dt>Email</dt><dd>{String(lead.email || "Not supplied")}</dd></dl></section><section className={styles.detailPanel}><h2>Lead source</h2><dl><dt>Page</dt><dd>{String(lead.pageName)}</dd><dt>Submitted</dt><dd>{date(lead.submittedAt)}</dd><dt>Form ID</dt><dd>{String(lead.formId)}</dd><dt>Ad ID</dt><dd>{String(lead.adId || "Not supplied by Meta")}</dd><dt>Meta lead ID</dt><dd>{String(lead.metaLeadId)}</dd></dl></section></div>
    <section className={styles.detailPanel}><h2>Submitted answers</h2><dl>{fields.map((field, index) => <div className={styles.answer} key={`${field.name}-${index}`}><dt>{field.name.replace(/_/g, " ")}</dt><dd>{field.values.join(", ") || "Not supplied"}</dd></div>)}</dl></section><p className={styles.footnote}>Form submission does not automatically establish WhatsApp consent. No automated message has been triggered by this capture flow.</p>
  </main>;
}
