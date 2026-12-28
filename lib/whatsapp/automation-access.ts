import { z } from "zod";

export function resolveAutomationAccess(studio: Record<string, unknown> | undefined) {
  const raw = studio?.whatsappAutomationAccess as Record<string, unknown> | undefined;
  return {
    enabled: raw?.enabled === true,
    revision: Number.isSafeInteger(raw?.revision) && Number(raw?.revision) >= 0 ? Number(raw?.revision) : 0,
    enabledSinceMs: typeof raw?.enabledSinceMs === "number" && Number.isFinite(raw.enabledSinceMs) ? raw.enabledSinceMs : 0,
  };
}

export const automationAccessChangeSchema = z.object({
  studioId: z.string().min(1).max(150).regex(/^[^/]+$/),
  requestId: z.uuid(), revision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER - 1),
  enabled: z.boolean(),
}).strict();
