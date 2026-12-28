import { z } from "zod";
import { studioLocalInstant } from "@/lib/schedule-time";

export const MAX_RECIPIENTS = 1000;
export const idSchema = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
export const operationSchema = z.uuid();
export const campaignSchema = z.object({
  id: idSchema.optional(), requestId: operationSchema,
  name: z.string().trim().min(1).max(120), year: z.number().int().min(2020).max(2100),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")),
  message: z.string().trim().max(1000), creativeId: idSchema.or(z.literal("")),
  templateName: z.string().max(100), listIds: z.array(idSchema).max(20),
});
export type CampaignInput = z.infer<typeof campaignSchema>;
export type Contact = { id: string; name: string; phone: string; listIds: string[]; active: boolean; optedOut: boolean };
export function normalizeFestivalPhone(raw: unknown) {
  const text = String(raw ?? "").trim();
  if (!/^[+\d\s().-]+$/.test(text)) return "";
  let digits = text.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length === 10) digits = `91${digits}`;
  return /^[1-9]\d{7,14}$/.test(digits) ? digits : "";
}
export function festivalSchedule(date: string, timezone: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Choose a valid send date.");
  try { return studioLocalInstant(date, "06:00", timezone); }
  catch { throw new Error("Choose a valid send date."); }
}
export function selectAudience(contacts: Contact[], listIds: string[]) {
  const phones = new Map<string, { id: string; name: string; phone: string }>();
  for (const contact of contacts) {
    if (!contact.active || contact.optedOut || !contact.listIds.some(id => listIds.includes(id))) continue;
    const phone = normalizeFestivalPhone(contact.phone);
    if (phone && !phones.has(phone)) phones.set(phone, { id: contact.id, name: contact.name, phone });
  }
  if (phones.size > MAX_RECIPIENTS) throw new Error(`A campaign can contain up to ${MAX_RECIPIENTS} recipients. Split this audience into separate lists.`);
  return [...phones.values()];
}
export function csvCell(value: unknown) {
  const text = String(value ?? "");
  return `"${(/^[=+@\-\t\r]/.test(text) ? "'" : "") + text.replace(/"/g, '""')}"`;
}
export function nextYearDraft(date: string, year: number) {
  // Festival dates move each year; never carry a date into a cloned campaign.
  void date;
  return { year: year + 1, date: "" };
}
export const terminalStates = ["accepted", "failed", "unknown", "skipped"] as const;
export type TerminalState = typeof terminalStates[number];
export function claimExpired(job: { state?: string; leaseUntil?: number }, now: number) {
  return job.state === "sending" && typeof job.leaseUntil === "number" && job.leaseUntil <= now;
}
