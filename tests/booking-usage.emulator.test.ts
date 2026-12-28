import { randomUUID } from "node:crypto";
import { initializeApp, deleteApp, type App } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Principal } from "../lib/auth/server";
import { createBooking, cancelCustomerBooking, rescheduleCustomerBooking, markAttendance, correctAttendance, cancelSubscription, joinWaitlist } from "./issued-operation-fixtures";
import { promoteOneWaitlistEntry } from "../lib/waitlist";
import { getStudioBookingUsage } from "../lib/booking-usage";
import { prepareNewReservation } from "../lib/reservation-accounting";
import { bookingUsageMonth } from "../lib/booking-usage-logic";

const enabled = /^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? "");
const slots = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222", "33333333-3333-4333-8333-333333333333"];
const day = 86400000;
describe.skipIf(!enabled)("Phase 3 booking usage (local emulator only)", () => {
  let app: App;
  beforeAll(() => { app = initializeApp({ projectId: "demo-studioflow" }); });
  afterAll(async () => { if (app) await deleteApp(app); });
  async function fixture(timezone = "Asia/Kolkata") {
    const db = getFirestore(app), studioId = `booking-usage-${randomUUID()}`, root = `studios/${studioId}`;
    const principal = (uid = "customer", roles: Principal["roles"] = ["customer"]): Principal => ({ uid, roles, studioId, email: null, superAdmin: false, workspace: roles.includes("owner") ? "/studio" : "/customer" });
    const batch = db.batch();
    batch.set(db.doc(root), { status: "active", timezone, bookingUsageState: { schemaVersion: 1, coverage: "complete" }, commercial: { enforcementEnabled: false, migrationState: "pending_migration", limits: { maxMonthlyBookings: 0 } } });
    for (const uid of ["customer", "waiting"]) {
      batch.set(db.doc(`${root}/members/${uid}`), { status: "active", roles: ["customer"], activeSubscriptionId: uid });
      batch.set(db.doc(`${root}/subscriptions/${uid}`), { status: "active", customerUid: uid, availableCredits: 8, reservedCredits: 0, endsAt: Timestamp.fromMillis(Date.now() + 90 * day) });
    }
    batch.set(db.doc(`${root}/members/owner`), { status: "active", roles: ["owner"] });
    for (const [index, slot] of slots.entries()) batch.set(db.doc(`${root}/slots/${slot}`), { status: "published", capacity: 8, confirmedBookingCount: 0, timezone: "UTC", startsAt: Timestamp.fromMillis(Date.now() + (index + 2) * day), endsAt: Timestamp.fromMillis(Date.now() + (index + 2) * day + 3600000) });
    await batch.commit();
    return { db, studioId, root, principal, owner: principal("owner", ["owner"]) };
  }
  type Fixture = Awaited<ReturnType<typeof fixture>>;
  const book = (f: Fixture, slotId = slots[0], uid = "customer", operationId = randomUUID()) => createBooking(f.principal(uid), { slotId, operationId });
  const row = async (f: Fixture, id: string) => (await f.db.doc(`${f.root}/bookings/${id}`).get()).data()!;
  const monthCount = async (f: Fixture, month: string) => (await f.db.doc(`${f.root}/bookingUsage/${month}`).get()).data()?.activeBookings ?? 0;
  async function oldMonth(f: Fixture, bookingId: string) {
    const booking = f.db.doc(`${f.root}/bookings/${bookingId}`), data = (await booking.get()).data()!;
    const old = Timestamp.fromDate(new Date("2025-01-15T12:00:00Z"));
    const batch = f.db.batch();
    batch.update(booking, { confirmedAt: old, commercialAttribution: { ...data.commercialAttribution, originalConfirmedAt: old, confirmationMonth: "2025-01" } });
    batch.delete(f.db.doc(`${f.root}/bookingUsage/${data.commercialAttribution.confirmationMonth}`));
    batch.set(f.db.doc(`${f.root}/bookingUsage/2025-01`), { schemaVersion: 1, activeBookings: 1, revision: 1 });
    await batch.commit();
  }
  it("confirms once using studio timezone/trusted timestamp and ignores configured zero commercial limits", async () => {
    const f = await fixture(), operationId = randomUUID();
    const first = await book(f, slots[0], "customer", operationId);
    await book(f, slots[0], "customer", operationId);
    const data = await row(f, first.bookingId), attribution = data.commercialAttribution;
    expect(attribution).toMatchObject({ schemaVersion: 1, rootBookingId: first.bookingId, timezone: "Asia/Kolkata" });
    expect(attribution.originalConfirmedAt.toMillis()).toBe(data.confirmedAt.toMillis());
    expect(attribution.confirmationMonth).toBe(bookingUsageMonth(data.confirmedAt.toDate(), "Asia/Kolkata"));
    expect(await monthCount(f, attribution.confirmationMonth)).toBe(1);
    expect((await f.db.doc(f.root).get()).data()?.commercial.enforcementEnabled).toBe(false);
  });
  it.each(["free", "late"])("releases %s cancellation once and preserves existing credit effects", async kind => {
    const f = await fixture();
    if (kind === "late") await f.db.doc(`${f.root}/slots/${slots[0]}`).update({ startsAt: Timestamp.fromMillis(Date.now() + 30 * 60000), endsAt: Timestamp.fromMillis(Date.now() + 90 * 60000) });
    const booking = await book(f), attribution = (await row(f, booking.bookingId)).commercialAttribution, operationId = randomUUID();
    const result = await cancelCustomerBooking(f.principal(), { bookingId: booking.bookingId, operationId });
    await cancelCustomerBooking(f.principal(), { bookingId: booking.bookingId, operationId });
    expect(result.kind).toBe(kind);
    expect(await monthCount(f, attribution.confirmationMonth)).toBe(0);
    expect((await row(f, booking.bookingId)).commercialContribution.counted).toBe(false);
    expect((await f.db.doc(`${f.root}/subscriptions/customer`).get()).data()?.availableCredits).toBe(kind === "free" ? 8 : 7);
  });
  it("preserves original attribution through multiple MOVEs and releases the original month later", async () => {
    const f = await fixture(), original = await book(f); await oldMonth(f, original.bookingId);
    const first = await rescheduleCustomerBooking(f.principal(), { bookingId: original.bookingId, targetSlotId: slots[1], operationId: randomUUID() });
    const second = await rescheduleCustomerBooking(f.principal(), { bookingId: first.bookingId, targetSlotId: slots[2], operationId: randomUUID() });
    expect((await row(f, second.bookingId)).commercialAttribution).toEqual((await row(f, original.bookingId)).commercialAttribution);
    expect(await monthCount(f, "2025-01")).toBe(1);
    await cancelCustomerBooking(f.principal(), { bookingId: second.bookingId, operationId: randomUUID() });
    expect(await monthCount(f, "2025-01")).toBe(0);
    expect((await f.db.collection(`${f.root}/bookingUsage`).get()).size).toBe(1);
  });
  it("rebooking after cancellation creates a new unit in its own confirmation month", async () => {
    const f = await fixture(), original = await book(f); await oldMonth(f, original.bookingId);
    await cancelCustomerBooking(f.principal(), { bookingId: original.bookingId, operationId: randomUUID() });
    const next = await book(f), attribution = (await row(f, next.bookingId)).commercialAttribution;
    expect(attribution.rootBookingId).toBe(next.bookingId);
    expect(await monthCount(f, "2025-01")).toBe(0);
    expect(await monthCount(f, attribution.confirmationMonth)).toBe(1);
  });
  it.each(["attended", "no-show"] as const)("retains usage for %s and attendance corrections", async outcome => {
    const f = await fixture(), booking = await book(f), attribution = (await row(f, booking.bookingId)).commercialAttribution;
    await f.db.doc(`${f.root}/slots/${slots[0]}`).update({ startsAt: Timestamp.fromMillis(Date.now() - 60000), endsAt: Timestamp.fromMillis(Date.now() + 600000) });
    await markAttendance(f.owner, { slotId: slots[0], bookingId: booking.bookingId, outcome, operationId: randomUUID() });
    await correctAttendance(f.owner, { slotId: slots[0], bookingId: booking.bookingId, outcome: outcome === "attended" ? "no-show" : "attended", reason: "Factual correction", operationId: randomUUID() });
    expect(await monthCount(f, attribution.confirmationMonth)).toBe(1);
    expect((await row(f, booking.bookingId)).commercialContribution.counted).toBe(true);
  });
  it("accumulates bulk subscription cancellations sharing a month", async () => {
    const f = await fixture(), a = await book(f), b = await book(f, slots[1]), month = (await row(f, a.bookingId)).commercialAttribution.confirmationMonth;
    expect(await monthCount(f, month)).toBe(2);
    const input = { subscriptionId: "customer", mode: "immediate", reason: "Cancelled membership", operationId: randomUUID() };
    await cancelSubscription(f.owner, input); await cancelSubscription(f.owner, input);
    expect(await monthCount(f, month)).toBe(0);
    expect((await row(f, b.bookingId)).commercialContribution.counted).toBe(false);
  });
  it("meters real waitlist promotion while joining consumes no unit", async () => {
    const f = await fixture(); await f.db.doc(`${f.root}/slots/${slots[0]}`).update({ capacity: 1 });
    const first = await book(f), month = (await row(f, first.bookingId)).commercialAttribution.confirmationMonth;
    await joinWaitlist(f.principal("waiting"), { slotId: slots[0], operationId: randomUUID() });
    expect(await monthCount(f, month)).toBe(1);
    await cancelCustomerBooking(f.principal(), { bookingId: first.bookingId, operationId: randomUUID() });
    await promoteOneWaitlistEntry(f.studioId, slots[0], "system:waitlist");
    expect(await monthCount(f, month)).toBe(1);
    const waiting = await f.db.collection(`${f.root}/bookings`).where("customerUid", "==", "waiting").get();
    expect(waiting.docs[0].data().commercialContribution.counted).toBe(true);
  });
  it("rebuilds bulk month accumulators on SDK retry instead of applying abandoned deltas twice", async () => {
    const f = await fixture(), first = await book(f); await book(f, slots[1]);
    const month = (await row(f, first.bookingId)).commercialAttribution.confirmationMonth;
    const original = f.db.runTransaction.bind(f.db); let attempts = 0;
    const retry = vi.spyOn(f.db, "runTransaction").mockImplementation((work, options) => original(async tx => {
      attempts++; const result = await work(tx);
      if (attempts === 1) throw Object.assign(new Error("Injected ABORTED"), { code: 10 });
      return result;
    }, options));
    try {
      await cancelSubscription(f.owner, { subscriptionId: "customer", mode: "immediate", reason: "Retried cancellation", operationId: randomUUID() });
      expect(attempts).toBeGreaterThanOrEqual(2);
      expect(await monthCount(f, month)).toBe(0);
      expect((await f.db.doc(`${f.root}/subscriptions/customer`).get()).data()?.reservedCredits).toBe(0);
    } finally { retry.mockRestore(); }
  });
  it("serializes concurrent confirmations and identical cancellation retries with exact counters", async () => {
    const f = await fixture();
    const [a, b] = await Promise.all([book(f), book(f, slots[0], "waiting")]);
    const month = (await row(f, a.bookingId)).commercialAttribution.confirmationMonth;
    expect(await monthCount(f, month)).toBe(2);
    const input = { bookingId: a.bookingId, operationId: randomUUID() };
    await Promise.all([cancelCustomerBooking(f.principal(), input), cancelCustomerBooking(f.principal(), input)]);
    expect(await monthCount(f, month)).toBe(1);
    expect((await row(f, b.bookingId)).status).toBe("confirmed");
  });
  it("rolls back usage with an interrupted reservation transaction", async () => {
    const f = await fixture(), bookingId = randomUUID(), operationId = randomUUID();
    await expect(f.db.runTransaction(async tx => {
      const [slot, subscription] = await Promise.all([tx.get(f.db.doc(`${f.root}/slots/${slots[0]}`)), tx.get(f.db.doc(`${f.root}/subscriptions/customer`))]);
      const prepared = await prepareNewReservation(tx, { studioId: f.studioId, customerUid: "customer", actorUid: "customer", operationId, slot, subscription, bookingRef: f.db.doc(`${f.root}/bookings/${bookingId}`) });
      prepared.stage(); throw new Error("Interrupted");
    })).rejects.toThrow("Interrupted");
    expect((await f.db.collection(`${f.root}/bookingUsage`).get()).empty).toBe(true);
    expect((await f.db.doc(`${f.root}/bookings/${bookingId}`).get()).exists).toBe(false);
    expect((await f.db.doc(`${f.root}/subscriptions/customer`).get()).data()?.availableCredits).toBe(8);
  });
  it("records ambiguous history as pending without guessing or blocking an existing cancellation", async () => {
    const f = await fixture(), booking = await book(f), data = await row(f, booking.bookingId);
    await f.db.doc(`${f.root}/bookings/${booking.bookingId}`).update({ commercialAttribution: { ...data.commercialAttribution, confirmationMonth: "invalid" } });
    await cancelCustomerBooking(f.principal(), { bookingId: booking.bookingId, operationId: randomUUID() });
    expect((await row(f, booking.bookingId)).status).toBe("cancelled-free");
    expect((await f.db.doc(f.root).get()).data()).toMatchObject({ bookingUsageState: { coverage: "pending_migration" }, commercial: { migrationState: "pending_migration", enforcementEnabled: false } });
    expect((await f.db.collection(`${f.root}/commercialMigrations/v1/exceptions`).get()).size).toBe(1);
    expect(await getStudioBookingUsage(f.owner, data.commercialAttribution.confirmationMonth)).toMatchObject({ activeBookings: null, coverage: "pending_migration" });
  });
  it("keeps legacy full totals unavailable until historical reconciliation and adds no phantom cancellation decrement", async () => {
    const f = await fixture(), booking = await book(f), data = await row(f, booking.bookingId);
    const { FieldValue } = await import("firebase-admin/firestore");
    await f.db.doc(`${f.root}/bookings/${booking.bookingId}`).update({ commercialAttribution: FieldValue.delete(), commercialContribution: FieldValue.delete(), timezone: "Asia/Kolkata" });
    await f.db.doc(`${f.root}/bookingUsage/${data.commercialAttribution.confirmationMonth}`).delete();
    await f.db.doc(f.root).update({ bookingUsageState: FieldValue.delete() });
    await cancelCustomerBooking(f.principal(), { bookingId: booking.bookingId, operationId: randomUUID() });
    expect(await monthCount(f, data.commercialAttribution.confirmationMonth)).toBe(0);
    expect(await getStudioBookingUsage(f.owner, data.commercialAttribution.confirmationMonth)).toMatchObject({ activeBookings: null, coverage: "pending_migration" });
  });
  it("does not double count a root with missing contribution evidence in a claimed complete baseline", async () => {
    const f = await fixture(), booking = await book(f), data = await row(f, booking.bookingId);
    const { FieldValue } = await import("firebase-admin/firestore");
    await f.db.doc(`${f.root}/bookings/${booking.bookingId}`).update({ commercialAttribution: FieldValue.delete(), commercialContribution: FieldValue.delete() });
    await rescheduleCustomerBooking(f.principal(), { bookingId: booking.bookingId, targetSlotId: slots[1], operationId: randomUUID() });
    expect(await monthCount(f, data.commercialAttribution.confirmationMonth)).toBe(1);
    expect(await getStudioBookingUsage(f.owner, data.commercialAttribution.confirmationMonth)).toMatchObject({ activeBookings: null });
  });
  it("lazily initializes an empty legacy studio but keeps nonempty historical coverage pending", async () => {
    const f = await fixture(), { FieldValue } = await import("firebase-admin/firestore");
    await f.db.doc(f.root).update({ bookingUsageState: FieldValue.delete() });
    const booking = await book(f), data = await row(f, booking.bookingId);
    expect(await getStudioBookingUsage(f.owner, data.commercialAttribution.confirmationMonth)).toMatchObject({ activeBookings: 1, coverage: "complete" });
    await f.db.doc(f.root).update({ bookingUsageState: FieldValue.delete() });
    await book(f, slots[1]);
    expect(await getStudioBookingUsage(f.owner, data.commercialAttribution.confirmationMonth)).toMatchObject({ activeBookings: null, coverage: "pending_migration" });
  });
  it("returns owner-only monthly counts and isolates tenants", async () => {
    const a = await fixture(), b = await fixture(), booking = await book(a), month = (await row(a, booking.bookingId)).commercialAttribution.confirmationMonth;
    expect(await getStudioBookingUsage(a.owner, month)).toMatchObject({ activeBookings: 1, coverage: "complete" });
    expect(await getStudioBookingUsage(b.owner, month)).toMatchObject({ activeBookings: 0, coverage: "complete" });
    await expect(getStudioBookingUsage(a.principal(), month)).rejects.toThrow("FORBIDDEN_TEAM");
    await expect(getStudioBookingUsage(a.owner, "bad-month")).rejects.toThrow("COMMERCIAL_BOOKING_USAGE_INVALID");
  });
  it("rejects corrupt tracked counters without partially cancelling or changing credits", async () => {
    const f = await fixture(), booking = await book(f), month = (await row(f, booking.bookingId)).commercialAttribution.confirmationMonth;
    await f.db.doc(`${f.root}/bookingUsage/${month}`).update({ activeBookings: 0 });
    await expect(cancelCustomerBooking(f.principal(), { bookingId: booking.bookingId, operationId: randomUUID() })).rejects.toThrow("COMMERCIAL_BOOKING_USAGE_INVALID");
    expect((await row(f, booking.bookingId)).status).toBe("confirmed");
    expect((await f.db.doc(`${f.root}/subscriptions/customer`).get()).data()).toMatchObject({ availableCredits: 7, reservedCredits: 1 });
  });
  it("re-evaluates trusted month attribution on a real SDK callback retry", async () => {
    const f = await fixture(), original = f.db.runTransaction.bind(f.db);
    let calls = 0;
    const clock = vi.spyOn(Timestamp, "now").mockImplementation(() => Timestamp.fromDate(new Date(calls < 2 ? "2026-01-31T18:29:59Z" : "2026-01-31T18:30:01Z")));
    const retry = vi.spyOn(f.db, "runTransaction").mockImplementation((work, options) => original(async tx => {
      calls++; const result = await work(tx);
      if (calls === 1) throw Object.assign(new Error("Injected ABORTED"), { code: 10 });
      return result;
    }, options));
    try {
      const booked = await book(f), data = await row(f, booked.bookingId);
      expect(calls).toBeGreaterThanOrEqual(2);
      expect(data.commercialAttribution.confirmationMonth).toBe("2026-02");
      expect(await monthCount(f, "2026-01")).toBe(0);
      expect(await monthCount(f, "2026-02")).toBe(1);
    } finally { retry.mockRestore(); clock.mockRestore(); }
  });
});
