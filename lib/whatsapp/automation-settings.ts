import { z } from "zod";

export const automationKeys = ["enabled", "bookingReminders", "bookingConfirmations", "waitlistConfirmations", "classCancellationAlerts", "rescheduleConfirmations", "customerCancellationConfirmations", "membershipActivations", "membershipRenewals", "membershipPauses", "membershipResumptions", "expiryReminders"] as const;
export const automationKindSchema = z.enum(automationKeys).exclude(["enabled"]);
export type AutomationKey = typeof automationKeys[number];
export type AutomationSettings = Record<AutomationKey, boolean>;
export type AutomationSettingsView = { settings: AutomationSettings; revision: number; canEdit: boolean; accessGranted: boolean; isOwner: boolean };

export function resolveAutomationSettings(raw: unknown): AutomationSettings {
  const data = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  return Object.fromEntries(automationKeys.map(key => [key, data[key] === true])) as AutomationSettings;
}

/** Dispatchers must check current settings immediately before an external send. */
export function automationEnabled(raw: unknown, kind: Exclude<AutomationKey, "enabled">) {
  const settings = resolveAutomationSettings(raw);
  return settings.enabled && settings[kind];
}

export const automationChangeSchema = z.object({
  requestId: z.uuid(),
  revision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER - 1),
  key: z.enum(automationKeys),
  value: z.boolean(),
}).strict();
