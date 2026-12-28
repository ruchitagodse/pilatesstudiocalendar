import { createHash } from "node:crypto";
import { z } from "zod";

export const keyFor = (value: string) => createHash("sha256").update(value).digest("hex");
export const replyOpen = (lastInboundAt: number, now = Date.now()) => Number.isFinite(lastInboundAt) && lastInboundAt <= now && now - lastInboundAt < 86400000;
export const sendSchema = z.object({
  requestId: z.uuid(), to: z.string().regex(/^[1-9]\d{7,14}$/, "Use the full international number without + or spaces."),
  body: z.string().trim().max(4096).default(""),
  templateName: z.string().max(100).optional(), parameters: z.array(z.string().trim().min(1).max(1024)).max(10).default([]),
  consent: z.literal(true),
}).refine(v => v.templateName || v.body.length > 0, "Enter a message.");
const rank: Record<string, number> = { sent: 1, failed: 2, delivered: 3, read: 4 };
export function deliveryState(current: string | undefined, incoming: string) { return (rank[incoming] || 0) > (rank[current || ""] || 0) ? incoming : current || incoming; }
export function assertWhatsAppAuthority(actor: { studioId: string | null; workspace: string; roles: string[] }) {
  if (!actor.studioId || actor.workspace === "/access-denied" || !actor.roles.some(r => r === "owner" || r === "staff")) throw new Error("Access denied.");
  return actor.studioId;
}
