import { joinWaitlist as issuedJoinWaitlist } from "./issued-operation-fixtures";
import { createBooking, cancelCustomerBooking, rescheduleCustomerBooking, cancelSubscription, updateSlot } from "./issued-operation-fixtures";
import { randomUUID } from "node:crypto";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Principal } from "../lib/auth/server";



import * as recovery from "../lib/waitlist-recovery";
import * as waitlist from "../lib/waitlist";
import { enqueueWaitlistRecovery } from "../lib/waitlist-recovery-tasks";
import { waitlistEntryId } from "../lib/waitlist-logic";

const enabled = /^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? "");
const slotA = "11111111-1111-4111-8111-111111111111";
const slotB = "22222222-2222-4222-8222-222222222222";

describe.skipIf(!enabled)("durable waitlist recovery", () => {
  let app: App;
  // This suite discovers tasks across studios. Give it a separate emulator-only
  // database so other suites' durable backlog cannot fill its 20-task scan.
  beforeAll(() => { app = initializeApp({ projectId: "demo-studioflow-waitlist-recovery" }); });
  afterAll(async () => { if (app) await deleteApp(app); });
  afterEach(() => vi.restoreAllMocks());

  async function fixture(waiters = 1) {
    const db = getFirestore(app);
    const studioId = `waitlist-recovery-${randomUUID()}`;
    const root = `studios/${studioId}`;
    const now = Date.now();
    const date = new Date(now + 3 * 86_400_000).toISOString().slice(0, 10);
    const start = Date.parse(`${date}T10:00:00Z`);
    const batch = db.batch();
    batch.set(db.doc(root), { status: "active", timezone: "UTC" });
    batch.set(db.doc(`${root}/members/owner`), { studioId, status: "active", roles: ["owner"] });
    batch.set(db.doc(`${root}/members/trainer`), { status: "active", roles: ["trainer"], displayName: "Trainer" });
    for (const uid of ["customer", ...Array.from({ length: waiters }, (_, index) => `waiting-${index}`)]) {
      batch.set(db.doc(`${root}/members/${uid}`), { studioId, status: "active", roles: ["customer"], displayName: uid, activeSubscriptionId: uid, latestSubscriptionId: uid });
      batch.set(db.doc(`${root}/subscriptions/${uid}`), { customerUid: uid, status: "active", availableCredits: 8, reservedCredits: 0, startsAt: Timestamp.fromMillis(now), endsAt: Timestamp.fromMillis(now + 30 * 86_400_000), historicalTerms: { creditAllocation: 8 } });
    }
    for (const [index, slotId] of [slotA, slotB].entries()) batch.set(db.doc(`${root}/slots/${slotId}`), { className: "Pilates", trainerUid: "trainer", trainerName: "Trainer", status: "published", capacity: 1, confirmedBookingCount: 0, localDate: date, startTime: index ? "12:00" : "10:00", endTime: index ? "13:00" : "11:00", timezone: "UTC", startsAt: Timestamp.fromMillis(start + index * 7_200_000), endsAt: Timestamp.fromMillis(start + index * 7_200_000 + 3_600_000) });
    await batch.commit();
    const principal: Principal = { uid: "customer", studioId, roles: ["customer"], workspace: "/customer", superAdmin: false, email: null };
    const owner: Principal = { ...principal, uid: "owner", roles: ["owner"], workspace: "/studio" };
    const booked = await createBooking(principal, { slotId: slotA, operationId: randomUUID() });
    for (let index = 0; index < waiters; index++) await issuedJoinWaitlist({ ...principal, uid: `waiting-${index}` }, { slotId: slotA, operationId: randomUUID() });
    const taskRef = db.doc(`${root}/waitlistRecovery/${slotA}`);
    return { db, studioId, root, principal, owner, bookingId: booked.bookingId, taskRef, date };
  }

  it("keeps cancellation successful after promotion fails, then retries without a second credit release", async () => {
    const f = await fixture();
    vi.spyOn(waitlist, "promoteOneWaitlistEntry").mockRejectedValueOnce(new Error("injected promotion failure"));
    const input = { bookingId: f.bookingId, operationId: randomUUID() };
    const result = await cancelCustomerBooking(f.principal, input);
    expect(result).toMatchObject({ idempotent: false, creditOutcome: "released" });
    expect((await f.taskRef.get()).data()).toMatchObject({ state: "pending", generation: 1, lastErrorCode: "promotion_failed" });
    expect((await f.db.doc(`${f.root}/slots/${slotA}`).get()).data()?.confirmedBookingCount).toBe(0);
    expect((await cancelCustomerBooking(f.principal, input)).idempotent).toBe(true);
    await recovery.processWaitlistRecovery();
    expect((await f.db.doc(`${f.root}/subscriptions/customer`).get()).data()).toMatchObject({ availableCredits: 8, reservedCredits: 0 });
    expect((await f.db.doc(`${f.root}/subscriptions/waiting-0`).get()).data()).toMatchObject({ availableCredits: 7, reservedCredits: 1 });
    expect((await f.taskRef.get()).data()).toMatchObject({ state: "complete", generation: 1 });
    const ledger = await f.db.collection(`${f.root}/subscriptions/customer/ledger`).where("action", "==", "release").get();
    expect(ledger.size).toBe(1);
  });

  it("recovers with no customer retry after the source commits and its process stops", async () => {
    const f = await fixture();
    const nudge = vi.spyOn(recovery, "tryRecoverWaitlistSlot").mockResolvedValue(undefined);
    await cancelCustomerBooking(f.principal, { bookingId: f.bookingId, operationId: randomUUID() });
    expect((await f.taskRef.get()).data()?.state).toBe("pending");
    nudge.mockRestore();
    await recovery.processWaitlistRecovery();
    expect((await f.taskRef.get()).data()?.state).toBe("complete");
    expect((await f.db.doc(`${f.root}/waitlists/${waitlistEntryId(slotA, "waiting-0")}`).get()).data()?.status).toBe("promoted");
    await recovery.processWaitlistRecovery();
    expect((await f.db.collection(`${f.root}/bookings`).where("customerUid", "==", "waiting-0").get()).size).toBe(1);
  });

  it("queues only successful reschedules and preserves the original when the target fails", async () => {
    const f = await fixture();
    await expect(rescheduleCustomerBooking(f.principal, { bookingId: f.bookingId, targetSlotId: "33333333-3333-4333-8333-333333333333", operationId: randomUUID() })).rejects.toThrow();
    expect((await f.taskRef.get()).exists).toBe(false);
    vi.spyOn(recovery, "tryRecoverWaitlistSlot").mockResolvedValue(undefined);
    const input = { bookingId: f.bookingId, targetSlotId: slotB, operationId: randomUUID() };
    await rescheduleCustomerBooking(f.principal, input);
    expect((await f.taskRef.get()).data()?.generation).toBe(1);
    expect((await f.db.doc(`${f.root}/slots/${slotB}`).get()).data()?.confirmedBookingCount).toBe(1);
    vi.restoreAllMocks();
    expect((await rescheduleCustomerBooking(f.principal, input)).idempotent).toBe(true);
    await recovery.processWaitlistRecovery();
    expect((await f.taskRef.get()).data()?.state).toBe("complete");
    expect((await f.db.doc(`${f.root}/subscriptions/customer`).get()).data()).toMatchObject({ availableCredits: 7, reservedCredits: 1 });
  });

  it("recovers all places from a capacity increase without repeating the increase on retry", async () => {
    const f = await fixture(2);
    vi.spyOn(recovery, "tryRecoverWaitlistSlot").mockResolvedValue(undefined);
    const input = { slotId: slotA, localDate: f.date, startTime: "10:00", endTime: "11:00", trainerUid: "trainer", capacity: 3, status: "published", operationId: randomUUID() };
    await updateSlot(f.owner, input);
    expect((await f.taskRef.get()).data()?.generation).toBe(1);
    vi.restoreAllMocks();
    await updateSlot(f.owner, input);
    await recovery.processWaitlistRecovery();
    expect((await f.taskRef.get()).data()).toMatchObject({ generation: 1, state: "complete" });
    expect((await f.db.doc(`${f.root}/slots/${slotA}`).get()).data()?.confirmedBookingCount).toBe(3);
  });

  it("atomically queues both places from an immediate subscription cancellation", async () => {
    const f = await fixture();
    await createBooking(f.principal, { slotId: slotB, operationId: randomUUID() });
    await issuedJoinWaitlist({ ...f.principal, uid: "waiting-0" }, { slotId: slotB, operationId: randomUUID() });
    vi.spyOn(recovery, "tryRecoverWaitlistSlot").mockResolvedValue(undefined);
    const input = { subscriptionId: "customer", mode: "immediate", reason: "Operator cancellation", operationId: randomUUID() };
    await cancelSubscription(f.owner, input);
    expect((await f.taskRef.get()).data()?.state).toBe("pending");
    expect((await f.db.doc(`${f.root}/waitlistRecovery/${slotB}`).get()).data()?.state).toBe("pending");
    expect((await f.db.doc(`${f.root}/subscriptions/customer`).get()).data()).toMatchObject({ status: "inactive", availableCredits: 0, reservedCredits: 0 });
    vi.restoreAllMocks();
    await cancelSubscription(f.owner, input);
    // Short immediate passes may hand off while two jobs contend on the same
    // subscription. Make pending work due, modelling the next scheduled tick.
    for (const slotId of [slotA, slotB]) {
      const ref = f.db.doc(`${f.root}/waitlistRecovery/${slotId}`);
      if ((await ref.get()).data()?.state === "pending") await ref.update({ dueAt: Timestamp.fromMillis(Date.now() - 1) });
    }
    await recovery.processWaitlistRecovery();
    expect((await f.db.doc(`${f.root}/subscriptions/waiting-0`).get()).data()).toMatchObject({ availableCredits: 6, reservedCredits: 2 });
    expect((await f.taskRef.get()).data()).toMatchObject({ generation: 1, state: "complete" });
  });

  it("recovers expired worker leases and concurrent workers reserve only one credit", async () => {
    const f = await fixture();
    vi.spyOn(recovery, "tryRecoverWaitlistSlot").mockResolvedValue(undefined);
    await cancelCustomerBooking(f.principal, { bookingId: f.bookingId, operationId: randomUUID() });
    vi.restoreAllMocks();
    await f.taskRef.update({ state: "processing", leaseToken: "crashed-worker", dueAt: Timestamp.fromMillis(Date.now() - 1000) });
    await Promise.all([recovery.processWaitlistRecovery(), recovery.processWaitlistRecovery()]);
    expect((await f.taskRef.get()).data()?.state).toBe("complete");
    expect((await f.db.collection(`${f.root}/subscriptions/waiting-0/ledger`).where("action", "==", "reservation").get()).size).toBe(1);
    expect((await f.db.doc(`${f.root}/slots/${slotA}`).get()).data()?.confirmedBookingCount).toBe(1);
  });

  it("does not acknowledge a newer seat-opening generation while an older worker finishes", async () => {
    const f = await fixture();
    vi.spyOn(recovery, "tryRecoverWaitlistSlot").mockResolvedValue(undefined);
    await cancelCustomerBooking(f.principal, { bookingId: f.bookingId, operationId: randomUUID() });
    vi.restoreAllMocks();
    const actual = waitlist.promoteOneWaitlistEntry;
    let injected = false;
    vi.spyOn(waitlist, "promoteOneWaitlistEntry").mockImplementation(async (...args) => {
      if (!injected && args[0] === f.studioId && args[1] === slotA) {
        injected = true;
        await f.db.runTransaction(async tx => { await tx.get(f.taskRef); enqueueWaitlistRecovery(tx, f.studioId, slotA, "owner"); });
      }
      return actual(...args);
    });
    await recovery.processWaitlistRecovery();
    expect((await f.taskRef.get()).data()).toMatchObject({ generation: 2, state: "pending" });
    await recovery.tryRecoverWaitlistSlot(f.studioId, slotA);
    await recovery.processWaitlistRecovery();
    expect((await f.taskRef.get()).data()).toMatchObject({ generation: 2, state: "complete" });
  });

  it("skips over 100 ineligible entries and honors an extended subscription expiry", async () => {
    const f = await fixture();
    const batch = f.db.batch();
    for (let index = 0; index < 111; index++) batch.set(f.db.doc(`${f.root}/waitlists/${waitlistEntryId(slotA, `ineligible-${index}`)}`), { slotId: slotA, customerUid: `ineligible-${index}`, status: "active", operationId: randomUUID(), createdAt: Timestamp.fromMillis(1000 + index) });
    batch.update(f.db.doc(`${f.root}/subscriptions/waiting-0`), { endsAt: Timestamp.fromMillis(Date.now() - 1000), effectiveEndsAt: Timestamp.fromMillis(Date.now() + 7 * 86_400_000) });
    await batch.commit();
    vi.spyOn(recovery, "tryRecoverWaitlistSlot").mockResolvedValue(undefined);
    await cancelCustomerBooking(f.principal, { bookingId: f.bookingId, operationId: randomUUID() });
    vi.restoreAllMocks();
    await recovery.processWaitlistRecovery();
    expect((await f.db.doc(`${f.root}/waitlists/${waitlistEntryId(slotA, "waiting-0")}`).get()).data()?.status).toBe("promoted");
    expect((await f.db.collection(`${f.root}/waitlists`).where("status", "==", "ineligible").get()).size).toBe(111);
  });

  it("does not steal an unexpired lease and never promotes after class start", async () => {
    const f = await fixture();
    vi.spyOn(recovery, "tryRecoverWaitlistSlot").mockResolvedValue(undefined);
    await cancelCustomerBooking(f.principal, { bookingId: f.bookingId, operationId: randomUUID() });
    vi.restoreAllMocks();
    await f.taskRef.update({ state: "processing", leaseToken: "active-worker", dueAt: Timestamp.fromMillis(Date.now() + 120_000) });
    await recovery.tryRecoverWaitlistSlot(f.studioId, slotA);
    expect((await f.taskRef.get()).data()?.leaseToken).toBe("active-worker");
    expect((await f.db.doc(`${f.root}/subscriptions/waiting-0`).get()).data()?.reservedCredits).toBe(0);
    await f.db.doc(`${f.root}/slots/${slotA}`).update({ startsAt: Timestamp.fromMillis(Date.now() - 1) });
    await f.taskRef.update({ dueAt: Timestamp.fromMillis(Date.now() - 1) });
    await recovery.processWaitlistRecovery();
    expect((await f.taskRef.get()).data()?.state).toBe("complete");
    expect((await f.db.doc(`${f.root}/waitlists/${waitlistEntryId(slotA, "waiting-0")}`).get()).data()?.status).toBe("expired-at-class-start");
  });

  it("retains work while the studio is inactive and resumes only after verified reactivation", async () => {
    const f = await fixture();
    vi.spyOn(recovery, "tryRecoverWaitlistSlot").mockResolvedValue(undefined);
    await cancelCustomerBooking(f.principal, { bookingId: f.bookingId, operationId: randomUUID() });
    vi.restoreAllMocks();
    await f.db.doc(f.root).update({ status: "deactivated" });
    await recovery.processWaitlistRecovery();
    expect((await f.taskRef.get()).data()?.state).toBe("pending");
    expect((await f.db.doc(`${f.root}/subscriptions/waiting-0`).get()).data()?.reservedCredits).toBe(0);
    await f.db.doc(f.root).update({ status: "active" });
    await recovery.tryRecoverWaitlistSlot(f.studioId, slotA);
    await recovery.processWaitlistRecovery();
    expect((await f.taskRef.get()).data()?.state).toBe("complete");
  });

  it("keeps earlier bookings and reservation history immutable when an entry identity is reused", async () => {
    const f = await fixture();
    await cancelCustomerBooking(f.principal, { bookingId: f.bookingId, operationId: randomUUID() });
    const entryRef = f.db.doc(`${f.root}/waitlists/${waitlistEntryId(slotA, "waiting-0")}`);
    const oldBookingId = String((await entryRef.get()).data()?.bookingId);
    const oldBookingRef = f.db.doc(`${f.root}/bookings/${oldBookingId}`);
    const reservationId = String((await oldBookingRef.get()).data()?.reservationLedgerId);
    const reservationRef = f.db.doc(`${f.root}/subscriptions/waiting-0/ledger/${reservationId}`);
    const originalReservation = JSON.stringify((await reservationRef.get()).data());
    await cancelCustomerBooking({ ...f.principal, uid: "waiting-0" }, { bookingId: oldBookingId, operationId: randomUUID() });
    const historicalBooking = JSON.stringify((await oldBookingRef.get()).data());
    const next = await createBooking(f.principal, { slotId: slotA, operationId: randomUUID() });
    await issuedJoinWaitlist({ ...f.principal, uid: "waiting-0" }, { slotId: slotA, operationId: randomUUID() });
    await cancelCustomerBooking(f.principal, { bookingId: next.bookingId, operationId: randomUUID() });
    expect((await entryRef.get()).data()?.bookingId).not.toBe(oldBookingId);
    expect(JSON.stringify((await oldBookingRef.get()).data())).toBe(historicalBooking);
    expect(JSON.stringify((await reservationRef.get()).data())).toBe(originalReservation);
  });

  it("derives the studio and slot from the trusted task path rather than task payload IDs", async () => {
    const f = await fixture();
    const other = await fixture();
    vi.spyOn(recovery, "tryRecoverWaitlistSlot").mockResolvedValue(undefined);
    await cancelCustomerBooking(f.principal, { bookingId: f.bookingId, operationId: randomUUID() });
    vi.restoreAllMocks();
    await f.taskRef.update({ studioId: other.studioId, slotId: slotB });
    await recovery.processWaitlistRecovery();
    expect((await f.db.doc(`${f.root}/waitlists/${waitlistEntryId(slotA, "waiting-0")}`).get()).data()?.status).toBe("promoted");
    expect((await other.db.doc(`${other.root}/waitlists/${waitlistEntryId(slotA, "waiting-0")}`).get()).data()?.status).toBe("active");
    expect((await other.db.doc(`${other.root}/subscriptions/waiting-0`).get()).data()?.reservedCredits).toBe(0);
  });
});
