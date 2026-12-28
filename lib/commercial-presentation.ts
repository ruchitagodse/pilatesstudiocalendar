import { commercialAssignmentSchema, commercialTemplateInputSchema, type CommercialLimits, type CommercialPlanId } from "./commercial-logic";

export const commercialLimitKeys = ["maxCustomers", "maxTrainers", "maxMonthlyBookings"] as const;
export const commercialLimitLabels = { maxCustomers: "Active customers", maxTrainers: "Active trainers", maxMonthlyBookings: "Monthly active bookings" };
export type NullableLimits = Record<keyof CommercialLimits, number | null>;
export type CommercialTemplateView = { schemaVersion: 1; planId: CommercialPlanId; name: string; status: "draft" | "active"; version: number; defaults: CommercialLimits | null };
export type CommercialConfigurationView = {
  revision: number; planId: CommercialPlanId | null; planName: string | null;
  templateVersion: number | null; templateLimits: CommercialLimits | null;
  overrides: NullableLimits; limits: NullableLimits; enforcementEnabled: boolean;
};
const numeric = (value: unknown) => typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
const optionalLimit = (value: unknown) => value === "" || (typeof value === "string" && value.trim() === "") ? null : numeric(value);

/** Explicit form adapters; nested service inputs/receipts retain their existing schema. */
export function commercialTemplateFormInput(raw: Record<string, unknown>) {
  const values = Object.fromEntries(commercialLimitKeys.map(key => [key, optionalLimit(raw[key])]));
  return commercialTemplateInputSchema.parse({ planId: raw.planId, expectedVersion: numeric(raw.expectedVersion), status: raw.status,
    defaults: Object.values(values).every(value => value === null) ? null : values, operationId: raw.operationId });
}
export function commercialAssignmentFormInput(raw: Record<string, unknown>) {
  return commercialAssignmentSchema.parse({ studioId: raw.studioId, planId: raw.planId,
    expectedRevision: numeric(raw.expectedRevision), expectedTemplateVersion: numeric(raw.expectedTemplateVersion),
    overrides: Object.fromEntries(commercialLimitKeys.map(key => [key, optionalLimit(raw[key])])),
    reason: raw.reason, operationId: raw.operationId });
}
export function previewCommercialLimits(defaults: CommercialLimits | null, overrides: NullableLimits): NullableLimits {
  return { maxCustomers: overrides.maxCustomers ?? defaults?.maxCustomers ?? null, maxTrainers: overrides.maxTrainers ?? defaults?.maxTrainers ?? null, maxMonthlyBookings: overrides.maxMonthlyBookings ?? defaults?.maxMonthlyBookings ?? null };
}
export function commercialUsageStatus(usage: number | null, maximum: number | null) {
  if (usage === null) return "Pending migration";
  if (maximum === null) return "Limit not configured";
  if (usage >= maximum) return "Limit reached";
  return BigInt(usage) * BigInt(5) >= BigInt(maximum) * BigInt(4) ? "Approaching limit" : "Normal";
}
