import "server-only";
import { z } from "zod";

const accountSchema = z.object({
  studioId: z.string().regex(/^[A-Za-z0-9_-]+$/),
  phoneNumberId: z.string().regex(/^\d+$/),
  displayNumber: z.string().max(40),
  accessToken: z.string().min(1), appSecret: z.string().min(1), verifyToken: z.string().min(16),
  graphVersion: z.string().regex(/^v\d+\.\d+$/),
  templates: z.array(z.object({ name: z.string().regex(/^[a-z0-9_]+$/), language: z.string().min(2).max(20), parameters: z.number().int().min(0).max(10), header: z.enum(["none", "image"]).optional() })).default([]),
});
export type WhatsAppAccount = z.infer<typeof accountSchema>;
export function parseAccounts(raw: string): WhatsAppAccount[] {
  const accounts = z.array(accountSchema).parse(JSON.parse(raw));
  for (const key of ["studioId", "phoneNumberId"] as const) {
    if (new Set(accounts.map(a => a[key])).size !== accounts.length) throw new Error("Duplicate WhatsApp account mapping.");
  }
  return accounts;
}
export function accounts() {
  const configured = parseAccounts(process.env.WHATSAPP_STUDIO_ACCOUNTS || "[]");
  // A flat account has an explicit server-owned studio mapping; never apply it
  // to every studio or infer tenancy from a customer request.
  if (!process.env.WHATSAPP_STUDIO_ID) return configured;
  const single = {
    studioId: process.env.WHATSAPP_STUDIO_ID,
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID,
    displayNumber: process.env.WHATSAPP_DISPLAY_NUMBER || "Studio WhatsApp",
    accessToken: process.env.WHATSAPP_ACCESS_TOKEN,
    appSecret: process.env.WHATSAPP_APP_SECRET,
    verifyToken: process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN,
    graphVersion: process.env.WHATSAPP_GRAPH_VERSION,
    templates: [{ name: process.env.WHATSAPP_AUTOMATION_TEMPLATE || "auto_temp", language: process.env.WHATSAPP_AUTOMATION_LANGUAGE || "en", parameters: 2 }],
  };
  return parseAccounts(JSON.stringify([...configured, single]));
}
export function accountForStudio(studioId: string) { return accounts().find(a => a.studioId === studioId); }
