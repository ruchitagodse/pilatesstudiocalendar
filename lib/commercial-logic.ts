import { z } from "zod";

export const commercialPlanIdSchema = z.enum(["starter", "growth", "pro"]);
export type CommercialPlanId = z.infer<typeof commercialPlanIdSchema>;
export const commercialPlanNames = { starter: "Starter", growth: "Growth", pro: "Pro" } as const;
const capacity = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const commercialLimitsSchema = z.object({
  maxCustomers: capacity, maxTrainers: capacity, maxMonthlyBookings: capacity,
}).strict();
export type CommercialLimits = z.infer<typeof commercialLimitsSchema>;
export const commercialOverridesSchema = z.object({
  maxCustomers: capacity.nullable(), maxTrainers: capacity.nullable(), maxMonthlyBookings: capacity.nullable(),
}).strict();
export const emptyCommercialOverrides = (): z.infer<typeof commercialOverridesSchema> => ({ maxCustomers: null, maxTrainers: null, maxMonthlyBookings: null });
const revision = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER - 1);
export const commercialTemplateInputSchema = z.object({
  planId: commercialPlanIdSchema, status: z.enum(["draft", "active"]),
  defaults: commercialLimitsSchema.nullable(), expectedVersion: revision,
  operationId: z.string().uuid(),
}).strict().refine(value => value.status !== "active" || value.defaults !== null, "Configure all limits before activating a template.");
export const commercialAssignmentSchema = z.object({
  studioId: z.string().regex(/^[A-Za-z0-9_-]+$/), planId: commercialPlanIdSchema,
  expectedTemplateVersion: revision, expectedRevision: revision,
  overrides: commercialOverridesSchema, reason: z.string().trim().min(1).max(300),
  operationId: z.string().uuid(),
}).strict();
export const commercialTemplateSchema = z.object({
  schemaVersion: z.literal(1), planId: commercialPlanIdSchema, name: z.string(),
  status: z.enum(["draft", "active"]), version: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  defaults: commercialLimitsSchema.nullable(),
}).refine(value => value.status !== "active" || value.defaults !== null, "Invalid active commercial template.")
  .refine(value => value.name === commercialPlanNames[value.planId], "Invalid commercial template name.");

export function parseCommercialTemplate(planId: string, data: unknown) {
  const template = commercialTemplateSchema.parse(data);
  if (template.planId !== planId) throw new Error("COMMERCIAL_TEMPLATE_INVALID");
  return template;
}

export function effectiveCommercialLimits(defaults: CommercialLimits | null, overrides: z.infer<typeof commercialOverridesSchema>) {
  const resolved = {
    maxCustomers: overrides.maxCustomers ?? defaults?.maxCustomers ?? null,
    maxTrainers: overrides.maxTrainers ?? defaults?.maxTrainers ?? null,
    maxMonthlyBookings: overrides.maxMonthlyBookings ?? defaults?.maxMonthlyBookings ?? null,
  };
  // Unknown commercial numbers never become zero/unlimited. An explicit full
  // override set can be resolved even while the template itself remains a draft.
  return Object.values(resolved).some(value => value === null) ? null : commercialLimitsSchema.parse(resolved);
}

/** Phase 1 never enables enforcement or claims that live usage has been migrated. */
export function commercialSnapshot(template: z.infer<typeof commercialTemplateSchema> | null, overrides = emptyCommercialOverrides(), nextRevision = 1) {
  return {
    schemaVersion: 1, revision: nextRevision,
    planId: template?.planId ?? null, planName: template?.name ?? null,
    templateVersion: template?.version ?? null, templateLimits: template?.defaults ?? null,
    overrides, limits: effectiveCommercialLimits(template?.defaults ?? null, overrides),
    migrationState: "pending_migration", enforcementEnabled: false,
  };
}
