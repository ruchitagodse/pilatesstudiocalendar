import { describe, expect, it } from "vitest";
import { fixedBookingId, fixedDocumentId, fixedLocalDate, fixedOccurrenceId, fixedOccurrenceSchema, fixedOwnerWorkSchema, fixedScheduleSchema, fixedSeriesSchema, fixedSlotId, assertFixedIdentity, assertFixedOccurrenceTransition } from "../lib/fixed-schedule-contracts";
import { attendanceMarkSchema, bookingSlotIdSchema } from "../lib/validation";
import { bookingDocumentId } from "../lib/booking-logic";

const identity = { schemaVersion: 1 as const, studioId: "studio", seriesId: "series", localDate: "2026-11-27" };
const series = { schemaVersion: 1, studioId: "studio", classId: "class", trainerUid: "trainer", status: "active", revision: 1, weekday: 2, startTime: "18:00", endTime: "19:00", timezone: "Asia/Kolkata", capacity: 8, startsOn: "2026-11-01", endsOn: null };
const schedule = { schemaVersion: 1, studioId: "studio", customerUid: "customer", status: "active", revision: 1, approval: { actorUid: "staff", approvedAtMs: 1000 }, boundSubscriptionId: "original", selections: [{ seriesId: "series" }], startsOn: "2026-11-01", endsOn: null };
function occurrence() {
  return { identity: { ...identity, customerUid: "customer" }, originalSlotId: fixedSlotId(identity), originalStartsAtMs: 200_000_000,
    generation: { disposition: "blocked", originalBlocked: true, reason: "full" },
    offer: { status: "open", fullAtMs: 1000, deadlineMs: 86_401_000, relevantFingerprint: "relevant-fields-only" },
    fulfillment: { bookingId: null as string | null, subscriptionId: null as string | null } };
}

describe("Slice 1 stable identity and independent state contracts", () => {
  it("generates stable UUID-compatible Slot and occurrence IDs in distinct namespaces", () => {
    expect(fixedSlotId(identity)).toBe("ec2c1e4a-62ff-50ee-8e70-73de9dfa5d63");
    expect(fixedSlotId(identity)).toEqual(fixedSlotId({ localDate: identity.localDate, seriesId: identity.seriesId, studioId: identity.studioId, schemaVersion: 1 }));
    expect(bookingSlotIdSchema.parse(fixedSlotId(identity))).toBe(fixedSlotId(identity));
    expect(fixedOccurrenceId({ ...identity, customerUid: "customer" })).not.toBe(fixedSlotId(identity));
  });
  it.each(["studioId", "seriesId", "localDate"] as const)("binds Slot identity to %s", field => {
    expect(fixedSlotId({ ...identity, [field]: field === "localDate" ? "2026-11-28" : "another" })).not.toBe(fixedSlotId(identity));
  });
  it("binds occurrence customer and avoids ambiguous delimiter tuples", () => {
    expect(fixedOccurrenceId({ ...identity, customerUid: "a" })).not.toBe(fixedOccurrenceId({ ...identity, customerUid: "b" }));
    expect(fixedSlotId({ ...identity, studioId: "a_b", seriesId: "c" })).not.toBe(fixedSlotId({ ...identity, studioId: "a", seriesId: "b_c" }));
  });
  it("does not incorporate renewal, revision, display or run identity", () => {
    const old = { ...schedule }, renewed = { ...schedule, boundSubscriptionId: "renewal", revision: 3 };
    expect(fixedOccurrenceId({ ...identity, customerUid: old.customerUid })).toBe(fixedOccurrenceId({ ...identity, customerUid: renewed.customerUid }));
    expect(() => fixedSlotId({ ...identity, revision: 2 } as typeof identity)).toThrow();
  });
  it("validates the stored identity tuple rather than its document ID alone", () => {
    expect(() => assertFixedIdentity(identity, { ...identity, studioId: "foreign" })).toThrow("FIXED_SCHEDULE_CONFLICT");
    expect(() => assertFixedIdentity({ ...identity, customerUid: "a" }, { ...identity, customerUid: "b" })).toThrow("FIXED_SCHEDULE_CONFLICT");
    expect(() => assertFixedIdentity(identity, identity)).not.toThrow();
  });
  it("keeps new fixed Booking IDs bounded for long UIDs and preserves existing ID format", () => {
    const uid = "u".repeat(128), op = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const occ = fixedOccurrenceId({ ...identity, customerUid: uid }), bookingId = fixedBookingId({ studioId: identity.studioId, occurrenceId: occ, operationId: op });
    expect(bookingId).toHaveLength(36);
    expect(attendanceMarkSchema.parse({ bookingId, slotId: fixedSlotId(identity), operationId: op, outcome: "attended" }).bookingId).toBe(bookingId);
    expect(bookingDocumentId("slot", "customer", op)).toBe(`slot_customer_${op}`);
    expect(fixedBookingId({ studioId: identity.studioId, occurrenceId: occ, operationId: op })).toBe(bookingId);
    expect(fixedBookingId({ studioId: "foreign", occurrenceId: occ, operationId: op })).not.toBe(bookingId);
  });
  it.each(["2026-02-29", "2026-13-01", "2026-11-31", "26-11-01"])("rejects invalid calendar day %s", value => expect(fixedLocalDate.safeParse(value).success).toBe(false));
  it("accepts leap dates and rejects invalid path/oversized IDs", () => {
    expect(fixedLocalDate.parse("2028-02-29")).toBe("2028-02-29");
    for (const value of ["", "..", "a/b", "a\n", "a".repeat(1501)]) expect(fixedDocumentId.safeParse(value).success).toBe(false);
  });
  it("validates inclusive dates, no overnight, valid timezone and weekly selections", () => {
    expect(fixedSeriesSchema.safeParse({ ...series, startsOn: "2026-11-01", endsOn: "2026-11-01" }).success).toBe(true);
    for (const patch of [{ endTime: "17:00" }, { endTime: "18:00" }, { weekday: 7 }, { timezone: "invalid/timezone" }, { capacity: 0 }, { endsOn: "2026-10-01" }]) expect(fixedSeriesSchema.safeParse({ ...series, ...patch }).success).toBe(false);
    expect(fixedScheduleSchema.safeParse({ ...schedule, selections: [{ seriesId: "series" }, { seriesId: "series" }] }).success).toBe(false);
    expect(fixedScheduleSchema.safeParse({ ...schedule, boundSubscriptionId: null }).success).toBe(false);
    expect(fixedScheduleSchema.safeParse({ ...schedule, approval: null }).success).toBe(false);
    expect(fixedScheduleSchema.safeParse({ ...schedule, status: "pending", boundSubscriptionId: null }).success).toBe(true);
  });
  it("allows blocked generation, expired offer and retained Booking independently", () => {
    const v = occurrence(); v.offer.status = "expired"; v.fulfillment = { bookingId: "booked", subscriptionId: "old" };
    expect(fixedOccurrenceSchema.safeParse(v).success).toBe(true);
  });
  it("rejects mismatched Slot, incomplete funding and invalid/open fulfilled offers", () => {
    expect(fixedOccurrenceSchema.safeParse(occurrence()).success).toBe(true);
    expect(fixedOccurrenceSchema.safeParse({ ...occurrence(), originalSlotId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }).success).toBe(false);
    const v = occurrence(); v.fulfillment.bookingId = "booking";
    expect(fixedOccurrenceSchema.safeParse(v).success).toBe(false);
    v.fulfillment.subscriptionId = "sub";
    expect(fixedOccurrenceSchema.safeParse(v).success).toBe(false);
    v.fulfillment = { bookingId: null, subscriptionId: null }; v.offer.deadlineMs++;
    expect(fixedOccurrenceSchema.safeParse(v).success).toBe(false);
    v.offer.deadlineMs--; v.generation.originalBlocked = false;
    expect(fixedOccurrenceSchema.safeParse(v).success).toBe(false);
  });
  it("requires a versioned processing lease without inventing receipt statuses", () => {
    const job = { kind: "allocation", state: "processing", generation: 1, attempts: 1, dueAtMs: 0, leaseToken: "owner", leaseExpiresAtMs: 2000, cursor: null };
    expect(fixedOwnerWorkSchema.safeParse(job).success).toBe(true);
    for (const patch of [{ generation: 0 }, { leaseToken: null }, { leaseExpiresAtMs: null }, { state: "issued" }]) expect(fixedOwnerWorkSchema.safeParse({ ...job, ...patch }).success).toBe(false);
  });
  it("preserves suppression and deadline across retry without coupling Booking history to offer expiry", () => {
    const before = fixedOccurrenceSchema.parse(occurrence());
    expect(() => assertFixedOccurrenceTransition(before, before)).not.toThrow();
    const expired = { ...before, offer: { ...before.offer, status: "expired" as const } };
    const fulfilled = { ...expired, fulfillment: { bookingId: "manual", subscriptionId: "old" } };
    expect(() => assertFixedOccurrenceTransition(before, fulfilled)).not.toThrow();
    expect(() => assertFixedOccurrenceTransition(expired, before)).toThrow("FIXED_SCHEDULE_CONFLICT");
    expect(() => assertFixedOccurrenceTransition(expired, { ...expired, generation: { ...expired.generation, originalBlocked: false } })).toThrow("FIXED_SCHEDULE_CONFLICT");
    expect(() => assertFixedOccurrenceTransition(before, { ...before, offer: { ...before.offer, fullAtMs: before.offer.fullAtMs! + 1, deadlineMs: before.offer.deadlineMs! + 1 } })).toThrow("FIXED_SCHEDULE_CONFLICT");
  });
});
