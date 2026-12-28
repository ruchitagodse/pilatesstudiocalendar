import "server-only";
import { Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { readDocument, readQuery, withFirestoreQuota } from "@/lib/firebase/reads";
import { readPage } from "@/lib/firebase/pagination";
import type { Principal } from "@/lib/auth/server";
import { leadConnections, type MetaLeadConnection } from "./config";
import { assertEnquiryAuthority, enquiryId, normalizeLead, type LeadNotification } from "./logic";

export async function importLead(connection: MetaLeadConnection, notification: LeadNotification) {
  // Both signature-authorized Page and explicit Form allowlist must match.
  if (connection.pageId !== notification.pageId || !connection.formIds.includes(notification.formId)) return "ignored";
  const db = getAdminDb(); const studio = db.doc(`studios/${connection.studioId}`);
  const ref = studio.collection("enquiries").doc(enquiryId(notification.pageId, notification.leadId));
  const [existing, tenant] = await Promise.all([readQuery(ref), readQuery(studio)]);
  if (existing.exists) return "duplicate";
  if (tenant.data()?.status !== "active") return "inactive";
  const url = new URL(`https://graph.facebook.com/${connection.graphVersion}/${notification.leadId}`);
  url.searchParams.set("fields", "id,created_time,form_id,ad_id,field_data");
  const response = await fetch(url, { headers: { Authorization: `Bearer ${connection.pageAccessToken}` }, cache: "no-store", signal: AbortSignal.timeout(10000) });
  // Never surface a provider response: it can contain personal details or credentials.
  if (!response.ok) throw new Error("Meta lead retrieval failed.");
  const lead = normalizeLead(await response.json(), notification);
  return withFirestoreQuota(() => db.runTransaction(async tx => {
    const [saved, active] = await Promise.all([tx.get(ref), tx.get(studio)]);
    if (saved.exists) return "duplicate";
    if (active.data()?.status !== "active") return "inactive";
    const now = Timestamp.now();
    tx.create(ref, { studioId: connection.studioId, pageId: connection.pageId, pageName: connection.pageName,
      formId: notification.formId, metaLeadId: notification.leadId, adId: lead.adId,
      name: lead.name, phone: lead.phone, email: lead.email, fields: lead.fields,
      source: "meta_lead_form", status: "new", submittedAt: Timestamp.fromDate(lead.submittedAt), receivedAt: now,
      // Form submission is not, by itself, permission for automated WhatsApp contact.
      whatsappConsent: "not_evaluated" });
    tx.create(studio.collection("auditEvents").doc(`enquiry-${ref.id}`), { studioId: connection.studioId, actorUid: "system", action: "enquiry.received", targetId: ref.id, createdAt: now, result: "success", after: { source: "meta_lead_form" } });
    return "created";
  }));
}
export async function listEnquiries(actor: Principal, after?: string) {
  const studioId = assertEnquiryAuthority(actor);
  return readPage(getAdminDb().collection(`studios/${studioId}/enquiries`).orderBy("receivedAt", "desc"), `studios/${studioId}/enquiries`, after);
}
export async function getEnquiry(actor: Principal, id: string) {
  const studioId = assertEnquiryAuthority(actor);
  if (!/^[a-f0-9]{64}$/.test(id)) return null;
  const doc = await readDocument(`studios/${studioId}/enquiries/${id}`);
  return doc.exists ? doc.data()! : null;
}
export function connectionSummary(actor: Principal) {
  const studioId = assertEnquiryAuthority(actor);
  // Secrets never cross the server boundary.
  return leadConnections().filter(c => c.studioId === studioId).map(c => ({ pageName: c.pageName, pageId: c.pageId, formCount: c.formIds.length }));
}
