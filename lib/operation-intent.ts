// Explicit per-kind fields; never fingerprint arbitrary request objects.
export const operationFields = {
  "commercial.template.save": ["planId", "status", "defaults", "expectedVersion"],
  "commercial.studio.assign": ["studioId", "planId", "expectedTemplateVersion", "expectedRevision", "overrides", "reason"],
  "booking.create": ["slotId"],
  "booking.cancel": ["bookingId"],
  "booking.reschedule": ["bookingId", "targetSlotId"],
  "subscription.assign": ["customerUid", "planId"],
  "subscription.renew": ["customerUid", "planId"],
  "subscription.cancel": ["subscriptionId", "mode", "reason"],
  "subscription.pause": ["subscriptionId", "pauseDays"],
  "subscription.resume": ["subscriptionId"],
  "credit.adjust": ["subscriptionId", "amount", "reason"],
  "plan.create": ["name", "description", "pricePaise", "creditAllocation", "validityDays", "durationMonths", "status"],
  "attendance.mark": ["slotId", "bookingId", "outcome"],
  "attendance.correct": ["slotId", "bookingId", "outcome", "reason"],
  "waitlist.join": ["slotId"],
  "waitlist.withdraw": ["slotId"],
  "waitlist.remove": ["entryId", "reason"],
  "class.create": ["name", "description", "durationMinutes", "status"],
  "slot.create": ["classId", "localDate", "startTime", "endTime", "trainerUid", "capacity", "status"],
  "slot.update": ["slotId", "localDate", "startTime", "endTime", "trainerUid", "capacity", "status"],
  "incident.policy": ["status"],
  "incident.waive": ["incidentId", "reason"],
  "incident.reverse": ["incidentId", "reason"],
  "incident.review": ["incidentId"],
  "invitation.create": ["email", "displayName", "roles"],
  "invitation.reissue": ["invitationId"],
  "palette.create": ["name", "background", "surface", "primary", "accent"],
  "whatsapp.send": ["to", "body", "templateName", "parameters", "consent"],
  "festival.mutate": ["operationKind", "id", "name", "phone", "listIds", "active", "optedOut", "consent", "year", "date", "message", "creativeId", "templateName", "campaignId", "mode", "audienceFingerprint", "listId", "updateExisting", "fileName", "path"],
} as const;
export type OperationKind = keyof typeof operationFields;
export function isPlatformOperation(kind: OperationKind) {
  return kind === "palette.create" || kind.startsWith("commercial.");
}
export class OperationIntentConflictError extends Error {
  readonly code: string = "OPERATION_INTENT_CONFLICT";
  constructor() { super("OPERATION_INTENT_CONFLICT"); this.name = "OperationIntentConflictError"; }
}
export class LegacyOperationIntentUnverifiableError extends Error {
  readonly code = "LEGACY_OPERATION_INTENT_UNVERIFIABLE";
  constructor() { super("LEGACY_OPERATION_INTENT_UNVERIFIABLE"); this.name = "LegacyOperationIntentUnverifiableError"; }
}
export function operationErrorMessage(error: unknown): string | undefined {
  const code = error instanceof Error ? error.message : "";
  if (code === "COMMERCIAL_BOOKING_USAGE_INVALID" || code === "COMMERCIAL_MIGRATION_GUARD_INVALID") return "The studio's booking usage could not be verified. No changes were saved. Please contact PROSPERA for help.";
  if (code === "OPERATION_INTENT_CONFLICT") return "This request belongs to a different operation. Refresh and review the current result before starting a new request.";
  if (code === "LEGACY_OPERATION_INTENT_UNVERIFIABLE") return "We cannot safely verify this older request. Ask studio staff to review its result before starting a new request.";
}
export function canonicalOperationIntent(kind: OperationKind, input: Record<string, unknown>): string {
  return JSON.stringify(operationFields[kind].map(field => {
    let value = input[field];
    if ((field === "roles" || field === "listIds") && Array.isArray(value)) value = [...new Set(value)].sort();
    if ((field === "description" || field === "reason" || field === "displayName") && value === undefined) value = "";
    return [field, value === undefined ? null : value];
  }));
}
export function operationRoles(kind: OperationKind): string[] {
  if (isPlatformOperation(kind)) return [];
  if (kind.startsWith("invitation.") || kind.startsWith("incident.")) return ["owner"];
  if (kind === "attendance.mark") return ["owner", "staff", "trainer"];
  if (kind === "attendance.correct") return ["owner", "staff"];
  if (kind === "subscription.pause" || kind === "subscription.resume") return ["owner", "staff", "customer"];
  if (kind.startsWith("booking.") || ["waitlist.join", "waitlist.withdraw"].includes(kind)) return ["customer"];
  return ["owner", "staff"];
}
