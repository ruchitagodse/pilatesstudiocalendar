import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";

// Slice 1 contracts only: no persistence, scheduling, allocation or policy execution.
export const fixedDocumentId = z.string().min(1).max(1500).refine(value => value !== "." && value !== ".." && !/[\/\x00-\x1f]/.test(value), "Invalid document ID");
export const fixedLocalDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "Invalid calendar date");
const localTime = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const timezone = z.string().refine(value => { try { new Intl.DateTimeFormat("en", { timeZone: value }); return true; } catch { return false; } }, "Invalid timezone");

const identity = z.object({ schemaVersion: z.literal(1), studioId: fixedDocumentId, seriesId: fixedDocumentId, localDate: fixedLocalDate }).strict();
export const fixedSlotIdentitySchema = identity;
export const fixedOccurrenceIdentitySchema = identity.extend({ customerUid: fixedDocumentId }).strict();
export type FixedSlotIdentity = z.infer<typeof identity>;
export type FixedOccurrenceIdentity = z.infer<typeof fixedOccurrenceIdentitySchema>;

// UUID v5: fixed namespace bytes + explicit versioned ordered tuple, never object ordering.
const namespace = Buffer.from("e70524916c86512c953268f0cc7b94de", "hex");
function tupleUuid(tuple: readonly string[]) {
  const bytes = createHash("sha1").update(namespace).update(JSON.stringify(tuple)).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50; bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}
export function fixedSlotId(input: FixedSlotIdentity) {
  const i = identity.parse(input);
  return tupleUuid(["studioflow.fixed.v1", "slot", i.studioId, i.seriesId, i.localDate]);
}
export function fixedOccurrenceId(input: FixedOccurrenceIdentity) {
  const i = fixedOccurrenceIdentitySchema.parse(input);
  return tupleUuid(["studioflow.fixed.v1", "occurrence", i.studioId, i.customerUid, i.seriesId, i.localDate]);
}
/** New fixed-origin Bookings can use bounded IDs; existing flexible/promoted IDs never change. */
export function fixedBookingId(input: { studioId: string; occurrenceId: string; operationId: string }) {
  const studioId = fixedDocumentId.parse(input.studioId), occurrenceId = z.string().uuid().parse(input.occurrenceId), operationId = z.string().uuid().parse(input.operationId);
  return tupleUuid(["studioflow.fixed.v1", "booking", studioId, occurrenceId, operationId]);
}
export function fixedReservationOperationId(studioId:string,occurrenceId:string,subscriptionId:string) {
  return tupleUuid(["studioflow.fixed.v1","reservation",fixedDocumentId.parse(studioId),z.string().uuid().parse(occurrenceId),fixedDocumentId.parse(subscriptionId)]);
}
export function replacementSlotId(studioId:string,sourceSlotId:string,operationId:string){return tupleUuid(["studioflow.fixed.v1","slot-replacement",fixedDocumentId.parse(studioId),z.string().uuid().parse(sourceSlotId),z.string().uuid().parse(operationId)]);}
export class FixedScheduleConflictError extends Error {
  readonly code = "FIXED_SCHEDULE_CONFLICT";
  constructor() { super("FIXED_SCHEDULE_CONFLICT"); this.name = "FixedScheduleConflictError"; }
}
/** Validate persisted tuple too; a document ID alone is never identity proof. */
export function assertFixedIdentity(expected: FixedSlotIdentity | FixedOccurrenceIdentity, actual: unknown) {
  const occurrence = "customerUid" in expected;
  const schema = occurrence ? fixedOccurrenceIdentitySchema : fixedSlotIdentitySchema;
  const a = schema.parse(actual), e = schema.parse(expected);
  if (a.studioId !== e.studioId || a.seriesId !== e.seriesId || a.localDate !== e.localDate || occurrence && (a as FixedOccurrenceIdentity).customerUid !== (e as FixedOccurrenceIdentity).customerUid) throw new FixedScheduleConflictError();
}

export const fixedSeriesSchema = z.object({
  schemaVersion: z.literal(1), studioId: fixedDocumentId, classId: fixedDocumentId, trainerUid: fixedDocumentId,
  status: z.enum(["draft", "active", "paused", "retired"]), revision: z.number().int().nonnegative(),
  weekday: z.number().int().min(0).max(6), startTime: localTime, endTime: localTime,
  timezone, capacity: z.number().int().positive(), startsOn: fixedLocalDate, endsOn: fixedLocalDate.nullable(),
}).passthrough().refine(v => v.endTime > v.startTime, "Overnight recurring sessions are unsupported")
  .refine(v => !v.endsOn || v.endsOn >= v.startsOn, "Invalid effective dates");
export const fixedScheduleSchema = z.object({
  schemaVersion: z.literal(1), studioId: fixedDocumentId, customerUid: fixedDocumentId,
  status: z.enum(["pending", "active", "paused", "cancelled", "expired"]), revision: z.number().int().nonnegative(),
  approval: z.object({ actorUid: fixedDocumentId, approvedAtMs: z.number().int().safe() }).strict().nullable(),
  boundSubscriptionId: fixedDocumentId.nullable(), selections: z.array(z.object({ seriesId: fixedDocumentId }).strict()).min(1),
  startsOn: fixedLocalDate, endsOn: fixedLocalDate.nullable(),
}).passthrough().refine(v => new Set(v.selections.map(s => s.seriesId)).size === v.selections.length, "Duplicate weekly selection")
  .refine(v => !v.endsOn || v.endsOn >= v.startsOn, "Invalid effective dates")
  .refine(v => v.status !== "active" || v.boundSubscriptionId !== null && v.approval !== null, "Active schedules require approval and subscription binding");

// Millisecond instants are contract values; existing Slot/Booking Timestamp fields stay unchanged.
const instant = z.number().int().safe();
export const fixedOccurrenceSchema = z.object({
  identity: fixedOccurrenceIdentitySchema, originalSlotId: z.string().uuid(), originalStartsAtMs: instant,
  generation: z.object({ disposition: z.enum(["pending", "deferred", "blocked", "skipped"]), originalBlocked: z.boolean(), reason: z.string().nullable() }).strict(),
  offer: z.object({ status: z.enum(["none", "open", "accepted", "expired", "closed"]), fullAtMs: instant.nullable(), deadlineMs: instant.nullable(), relevantFingerprint: z.string().nullable() }).strict(),
  fulfillment: z.object({ bookingId: fixedDocumentId.nullable(), subscriptionId: fixedDocumentId.nullable() }).strict(),
}).strict().refine(v => v.originalSlotId === fixedSlotId({ schemaVersion: 1, studioId: v.identity.studioId, seriesId: v.identity.seriesId, localDate: v.identity.localDate }), "Original Slot identity mismatch")
  .refine(v => Boolean(v.fulfillment.bookingId) === Boolean(v.fulfillment.subscriptionId), "Incomplete fulfillment funding")
  .refine(v => v.offer.deadlineMs === null || v.offer.fullAtMs !== null && v.offer.deadlineMs === Math.min(v.offer.fullAtMs + 86_400_000, v.originalStartsAtMs), "Invalid offer deadline")
  .refine(v => v.offer.status !== "open" || v.generation.originalBlocked && v.offer.fullAtMs !== null && v.offer.deadlineMs !== null && v.offer.deadlineMs > v.offer.fullAtMs && Boolean(v.offer.relevantFingerprint) && v.fulfillment.bookingId === null, "Invalid open offer");

export type FixedOccurrence = z.infer<typeof fixedOccurrenceSchema>;
/** Immutable retry/suppression contract; source lifecycle/history writes are later slices. */
export function assertFixedOccurrenceTransition(previous: FixedOccurrence, next: FixedOccurrence) {
  const before = fixedOccurrenceSchema.parse(previous), after = fixedOccurrenceSchema.parse(next);
  assertFixedIdentity(before.identity, after.identity);
  if (before.originalSlotId !== after.originalSlotId || before.generation.originalBlocked && !after.generation.originalBlocked ||
      before.offer.fullAtMs !== null && (before.offer.fullAtMs !== after.offer.fullAtMs || before.offer.deadlineMs !== after.offer.deadlineMs) ||
      ["accepted", "expired", "closed"].includes(before.offer.status) && after.offer.status === "open") throw new FixedScheduleConflictError();
}
export const fixedOwnerWorkSchema = z.object({
  kind: z.enum(["materialization", "allocation"]), state: z.enum(["pending", "processing", "complete"]),
  generation: z.number().int().positive(), attempts: z.number().int().nonnegative(),
  dueAtMs: instant, leaseToken: z.string().min(1).nullable(), leaseExpiresAtMs: instant.nullable(), cursor: z.string().nullable(),
  lastError: z.string().optional(),
}).strict().refine(v => v.state !== "processing" || Boolean(v.leaseToken) && v.leaseExpiresAtMs !== null, "Processing requires a lease");

// Query contracts are data ownership/ordering requirements, not executable scanners.
export const fixedQueryContracts = {
  seriesDue: { collection: "slotSeries", predicates: ["work.state", "work.dueAtMs"], order: ["work.dueAtMs", "__name__"] },
  allocationDue: { collection: "fixedSchedules", predicates: ["work.state", "work.dueAtMs"], order: ["work.dueAtMs", "__name__"] },
  customerOccurrences: { collection: "fixedOccurrences", predicates: ["identity.customerUid", "originalStartsAtMs"], order: ["originalStartsAtMs", "identity.seriesId", "__name__"] },
  customerOverlap: { collection: "bookings", predicates: ["customerUid", "status", "slotEndsAt", "slotStartsAt"], order: ["slotEndsAt", "slotStartsAt", "__name__"] },
} as const;
