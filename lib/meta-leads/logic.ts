import { z } from "zod";
import { createHash } from "node:crypto";

const id = z.string().regex(/^\d{1,40}$/);
const changeSchema = z.object({ leadgen_id: id, page_id: id.optional(), form_id: id, ad_id: id.optional() });
export type LeadNotification = { leadId: string; pageId: string; formId: string; adId: string | null };
export function parseLeadNotifications(raw: unknown): LeadNotification[] {
  const payload = z.object({ object: z.literal("page"), entry: z.array(z.object({ id, changes: z.array(z.object({ field: z.string(), value: z.unknown() })).default([]) })).max(100) }).parse(raw);
  const events: LeadNotification[] = [];
  for (const entry of payload.entry) for (const change of entry.changes) {
    if (change.field !== "leadgen") continue;
    const value = changeSchema.parse(change.value);
    if (value.page_id && value.page_id !== entry.id) throw new Error("Page mismatch.");
    events.push({ pageId: entry.id, leadId: value.leadgen_id, formId: value.form_id, adId: value.ad_id || null });
  }
  return [...new Map(events.map(event => [`${event.pageId}:${event.leadId}`, event])).values()];
}
export function enquiryId(pageId: string, leadId: string) { return createHash("sha256").update(`${pageId}:${leadId}`).digest("hex"); }

const leadSchema = z.object({ id, form_id: id, ad_id: id.optional(), created_time: z.string().max(60),
  field_data: z.array(z.object({ name: z.string().min(1).max(120), values: z.array(z.string().max(2000)).max(20) })).max(100),
});
export function normalizeLead(raw: unknown, notification: LeadNotification) {
  const lead = leadSchema.parse(raw);
  if (lead.id !== notification.leadId || lead.form_id !== notification.formId) throw new Error("Lead identity mismatch.");
  const submittedAt = new Date(lead.created_time);
  if (!Number.isFinite(submittedAt.getTime())) throw new Error("Invalid lead date.");
  const field = (...names: string[]) => lead.field_data.find(f => names.includes(f.name.toLowerCase()))?.values.join(", ") || "";
  return { name: field("full_name", "name") || [field("first_name"), field("last_name")].filter(Boolean).join(" ") || "Name not supplied",
    phone: field("phone_number", "mobile_number", "phone"), email: field("email"),
    submittedAt, adId: lead.ad_id || notification.adId,
    fields: lead.field_data.map(f => ({ name: f.name, values: f.values })),
  };
}
export function assertEnquiryAuthority(actor: { studioId: string | null; workspace: string; roles: string[] }) {
  if (!actor.studioId || actor.workspace === "/access-denied" || !actor.roles.some(r => r === "owner" || r === "staff")) throw new Error("Access denied.");
  return actor.studioId;
}
