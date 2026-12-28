import { randomUUID } from "node:crypto";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Principal } from "../lib/auth/server";
import { createBooking, cancelCustomerBooking, rescheduleCustomerBooking, markAttendance, cancelSubscription } from "./issued-operation-fixtures";
import { promoteOneWaitlistEntry } from "../lib/waitlist";
import { readHeldReservation } from "../lib/reservation-accounting";

const enabled = /^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? "");
const slots = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222", "33333333-3333-4333-8333-333333333333"];
const day = 86_400_000;

describe.skipIf(!enabled)("R-03 shared reservation accounting", () => {
  let app: App;
  beforeAll(() => { app = initializeApp({ projectId: "demo-studioflow" }); });
  afterAll(async () => { await deleteApp(app); });

  async function fixture() {
    const db = getFirestore(app), studioId = `accounting-${randomUUID()}`, root = `studios/${studioId}`;
    const principal = (uid = "customer", roles: Principal["roles"] = ["customer"]): Principal => ({ uid, studioId, email: null, roles, superAdmin: false, workspace: roles.includes("staff") ? "/studio" : "/customer" });
    const batch = db.batch(); batch.set(db.doc(root), { status: "active", timezone: "Asia/Kolkata" });
    for (const uid of ["customer", "waiting", "foreign"]) {
      batch.set(db.doc(`${root}/members/${uid}`), { status: "active", roles: ["customer"], activeSubscriptionId: uid, latestSubscriptionId: uid });
      batch.set(db.doc(`${root}/subscriptions/${uid}`), { customerUid: uid, status: "active", availableCredits: 8, reservedCredits: 0, endsAt: Timestamp.fromMillis(Date.now() + 30 * day) });
    }
    batch.set(db.doc(`${root}/members/staff`), { status: "active", roles: ["staff"] });
    for (const [index, slotId] of slots.entries()) batch.set(db.doc(`${root}/slots/${slotId}`), {
      status: "published", capacity: 8, confirmedBookingCount: 0, trainerUid: "trainer",
      startsAt: Timestamp.fromMillis(Date.now() + (index + 2) * day), endsAt: Timestamp.fromMillis(Date.now() + (index + 2) * day + 3_600_000),
    });
    await batch.commit();
    return { db, studioId, root, principal, sub: db.doc(`${root}/subscriptions/customer`) };
  }
  type Fixture = Awaited<ReturnType<typeof fixture>>;
  async function state(f: Fixture) {
    const collections = ["subscriptions", "slots", "bookings", "auditEvents", "waitlists", "whatsappAutomationJobs"];
    const result: Record<string, unknown> = {};
    for (const name of collections) {
      const docs = await f.db.collection(`${f.root}/${name}`).orderBy("__name__").get();
      result[name] = docs.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      if (name === "subscriptions") for (const doc of docs.docs) result[`ledger-${doc.id}`] = (await doc.ref.collection("ledger").orderBy("__name__").get()).docs.map(entry => ({ id: entry.id, ...entry.data() }));
    }
    return result;
  }
  async function book(f: Fixture, slotId = slots[0]) { return createBooking(f.principal(), { slotId, operationId: randomUUID() }); }
  async function twiceMoved(f: Fixture) {
    const original = await book(f);
    const second = await rescheduleCustomerBooking(f.principal(), { bookingId: original.bookingId, targetSlotId: slots[1], operationId: randomUUID() });
    const leaf = await rescheduleCustomerBooking(f.principal(), { bookingId: second.bookingId, targetSlotId: slots[2], operationId: randomUUID() });
    return { original, second, leaf };
  }
  async function openAttendance(f: Fixture, bookingId: string) {
    const booking = f.db.doc(`${f.root}/bookings/${bookingId}`), data = (await booking.get()).data()!;
    await f.db.doc(`${f.root}/slots/${data.slotId}`).update({ startsAt: Timestamp.fromMillis(Date.now() - 60_000), endsAt: Timestamp.fromMillis(Date.now() + 600_000) });
  }

  it("rejects a wrong-owner active subscription pointer without charging either customer", async () => {
    const f = await fixture(); await f.db.doc(`${f.root}/members/customer`).update({ activeSubscriptionId: "foreign" });
    const before = await state(f);
    await expect(book(f)).rejects.toThrow("BOOKING_INVALID");
    expect(await state(f)).toEqual(before);
  });

  it.each(["cancel", "move", "attendance", "subscription-cancel"])("rejects wrong-owner funding on %s atomically", async kind => {
    const f = await fixture(), booked = await book(f);
    await f.sub.update({ customerUid: "foreign" });
    if (kind === "attendance") await openAttendance(f, booked.bookingId);
    const before = await state(f), operationId = randomUUID();
    const action = kind === "cancel" ? cancelCustomerBooking(f.principal(), { bookingId: booked.bookingId, operationId })
      : kind === "move" ? rescheduleCustomerBooking(f.principal(), { bookingId: booked.bookingId, targetSlotId: slots[1], operationId })
      : kind === "attendance" ? markAttendance(f.principal("staff", ["staff"]), { slotId: slots[0], bookingId: booked.bookingId, outcome: "attended", operationId })
      : cancelSubscription(f.principal("staff", ["staff"]), { subscriptionId: "customer", mode: "immediate", reason: "Test ownership", operationId });
    await expect(action).rejects.toThrow("BOOKING_INVALID");
    expect(await state(f)).toEqual(before);
  });

  it.each(["cancel", "attendance", "subscription-cancel"])("settles multiple MOVEs once through %s, preserving the original ledger", async kind => {
    const f = await fixture(), { original, leaf } = await twiceMoved(f);
    const originalLedger = await f.sub.collection("ledger").get(), reservation = originalLedger.docs[0];
    expect(reservation.data()).toMatchObject({ action: "reservation", referenceId: original.bookingId, slotId: slots[0] });
    expect((await f.sub.get()).data()).toMatchObject({ availableCredits: 7, reservedCredits: 1 });
    if (kind === "attendance") await openAttendance(f, leaf.bookingId);
    const operationId = randomUUID();
    const action = () => kind === "cancel" ? cancelCustomerBooking(f.principal(), { bookingId: leaf.bookingId, operationId })
      : kind === "attendance" ? markAttendance(f.principal("staff", ["staff"]), { bookingId: leaf.bookingId, slotId: slots[2], outcome: "attended", operationId })
      : cancelSubscription(f.principal("staff", ["staff"]), { subscriptionId: "customer", mode: "immediate", reason: "Test lineage", operationId });
    await action(); const after = await state(f); await action(); expect(await state(f)).toEqual(after);
    expect((await reservation.ref.get()).data()).toEqual(reservation.data());
    expect((await f.sub.get()).data()).toMatchObject({ availableCredits: kind === "cancel" ? 8 : kind === "attendance" ? 7 : 0, reservedCredits: 0 });
    expect((await f.sub.collection("ledger").where("action", "==", "reservation").get()).size).toBe(1);
    for (const slotId of slots) expect((await f.db.doc(`${f.root}/slots/${slotId}`).get()).data()?.confirmedBookingCount).toBe(0);
  });

  it.each(["reference", "amount", "slot", "parent", "cycle", "fork", "missing-reference"])("rejects broken reservation lineage: %s", async corruption => {
    const f = await fixture(), { original, second, leaf } = await twiceMoved(f);
    const data = (await f.db.doc(`${f.root}/bookings/${leaf.bookingId}`).get()).data()!;
    const reservation = f.sub.collection("ledger").doc(data.reservationLedgerId);
    if (corruption === "reference") await reservation.update({ referenceId: "unrelated" });
    if (corruption === "amount") await reservation.update({ amount: 0 });
    if (corruption === "slot") await reservation.update({ slotId: slots[1] });
    if (corruption === "parent") await f.db.doc(`${f.root}/bookings/${second.bookingId}`).update({ rescheduledToBookingId: "unrelated" });
    if (corruption === "cycle") await f.db.doc(`${f.root}/bookings/${second.bookingId}`).update({ rescheduledFromBookingId: leaf.bookingId });
    if (corruption === "fork") await f.db.doc(`${f.root}/bookings/fork`).set({ ...data });
    if (corruption === "missing-reference") {
      await reservation.set({ action: "reservation", amount: -1, slotId: slots[0] });
    }
    const before = await state(f);
    await expect(cancelCustomerBooking(f.principal(), { bookingId: leaf.bookingId, operationId: randomUUID() })).rejects.toThrow("BOOKING_INVALID");
    expect(await state(f)).toEqual(before);
    expect((await f.db.doc(`${f.root}/bookings/${original.bookingId}`).get()).data()?.status).toBe("cancelled-free");
  });

  it("accepts a legacy reservation without redundant Slot/owner fields using its original Booking proof", async () => {
    const f = await fixture(), booked = await book(f), data = (await f.db.doc(`${f.root}/bookings/${booked.bookingId}`).get()).data()!;
    const ledger = f.sub.collection("ledger").doc(data.reservationLedgerId);
    await ledger.set({ action: "reservation", amount: -1, referenceId: booked.bookingId });
    const proof = (await ledger.get()).data();
    await cancelCustomerBooking(f.principal(), { bookingId: booked.bookingId, operationId: randomUUID() });
    expect((await f.sub.get()).data()).toMatchObject({ availableCredits: 8, reservedCredits: 0 });
    expect((await ledger.get()).data()).toEqual(proof);
  });

  it("validates adoption without writes or checking the replacement subscription's funds", async () => {
    const f = await fixture(), { leaf } = await twiceMoved(f);
    await f.sub.update({ status: "inactive", availableCredits: 0, endsAt: Timestamp.fromMillis(Date.now() - day) });
    await f.db.doc(`${f.root}/members/customer`).update({ activeSubscriptionId: "foreign" });
    const before = await state(f);
    const bookingRef = f.db.doc(`${f.root}/bookings/${leaf.bookingId}`);
    const held = await f.db.runTransaction(async tx => {
      const booking = await tx.get(bookingRef), data = booking.data()!;
      const [slot, subscription, reservation] = await Promise.all([tx.get(f.db.doc(`${f.root}/slots/${data.slotId}`)), tx.get(f.sub), tx.get(f.sub.collection("ledger").doc(data.reservationLedgerId))]);
      return readHeldReservation(tx, { studioId: f.studioId, booking, slot, subscription, reservation });
    });
    expect(held.subscription.id).toBe("customer"); expect(await state(f)).toEqual(before);
  });

  it("rejects a cross-Studio snapshot passed to the internal accounting reader", async () => {
    const f = await fixture(), booked = await book(f), other = await fixture();
    const before = await state(f);
    await expect(f.db.runTransaction(async tx => {
      const booking = await tx.get(f.db.doc(`${f.root}/bookings/${booked.bookingId}`)), data = booking.data()!;
      const [slot, subscription, reservation] = await Promise.all([tx.get(f.db.doc(`${f.root}/slots/${slots[0]}`)), tx.get(other.sub), tx.get(f.sub.collection("ledger").doc(data.reservationLedgerId))]);
      return readHeldReservation(tx, { studioId: f.studioId, booking, slot, subscription, reservation });
    })).rejects.toThrow("BOOKING_INVALID");
    expect(await state(f)).toEqual(before);
  });

  it.each(["cancel", "attendance"])("settles expired original funding through %s without touching renewal funds", async kind => {
    const f = await fixture(), booked = await book(f);
    await f.sub.update({ status: "inactive", availableCredits: 0, endsAt: Timestamp.fromMillis(Date.now() - day) });
    const renewal = f.db.doc(`${f.root}/subscriptions/renewal`);
    await renewal.set({ customerUid: "customer", status: "active", availableCredits: 12, reservedCredits: 0, endsAt: Timestamp.fromMillis(Date.now() + 30 * day) });
    await f.db.doc(`${f.root}/members/customer`).update({ activeSubscriptionId: "renewal" });
    const before = (await renewal.get()).data();
    if (kind === "cancel") expect(await cancelCustomerBooking(f.principal(), { bookingId: booked.bookingId, operationId: randomUUID() })).toMatchObject({ creditOutcome: "expired" });
    else { await openAttendance(f, booked.bookingId); await markAttendance(f.principal("staff", ["staff"]), { slotId: slots[0], bookingId: booked.bookingId, outcome: "no-show", operationId: randomUUID() }); }
    expect((await f.sub.get()).data()).toMatchObject({ availableCredits: 0, reservedCredits: 0 });
    expect((await renewal.get()).data()).toEqual(before); expect((await renewal.collection("ledger").get()).empty).toBe(true);
  });

  it("releases several held reservations before immediate cancellation expires the projected balance", async () => {
    const f = await fixture(); await book(f); await book(f, slots[1]);
    await cancelSubscription(f.principal("staff", ["staff"]), { subscriptionId: "customer", mode: "immediate", reason: "Test batch", operationId: randomUUID() });
    expect((await f.sub.get()).data()).toMatchObject({ status: "inactive", availableCredits: 0, reservedCredits: 0 });
    const ledger = await f.sub.collection("ledger").get();
    expect(ledger.docs.filter(d => d.data().action === "release")).toHaveLength(2);
    expect(ledger.docs.find(d => d.data().action === "expiry")?.data()).toMatchObject({ amount: -8, balanceBefore: 8, balanceAfter: 0 });
  });

  it("returns a free-cancelled session to paused original funding without activating it", async () => {
    const f = await fixture(), booked = await book(f);
    await f.sub.update({ status: "paused", pauseEndsAt: Timestamp.fromMillis(Date.now() + day) });
    await cancelCustomerBooking(f.principal(), { bookingId: booked.bookingId, operationId: randomUUID() });
    expect((await f.sub.get()).data()).toMatchObject({ status: "paused", availableCredits: 8, reservedCredits: 0 });
  });

  it("MOVEs a held reservation with no available sessions without a second debit", async () => {
    const f = await fixture(); await f.sub.update({ availableCredits: 1 });
    for (const slotId of slots) await f.db.doc(`${f.root}/slots/${slotId}`).update({ timezone: "UTC" });
    const booked = await book(f);
    await rescheduleCustomerBooking(f.principal(), { bookingId: booked.bookingId, targetSlotId: slots[1], operationId: randomUUID() });
    expect((await f.sub.get()).data()).toMatchObject({ availableCredits: 0, reservedCredits: 1 });
    expect((await f.sub.collection("ledger").get()).size).toBe(1);
    expect((await f.db.collection(`${f.root}/whatsappAutomationJobs`).where("kind", "==", "bookingReminders").get()).size).toBe(2);
  });

  it.each(["final-seat", "last-session"])("keeps manual/promotion %s races within one capacity/session budget", async race => {
    const f = await fixture();
    const slotId = race === "final-seat" ? slots[0] : slots[1];
    await f.db.doc(`${f.root}/slots/${slots[0]}`).update({ capacity: 1 });
    if (race === "last-session") await f.sub.update({ availableCredits: 1 });
    const uid = race === "final-seat" ? "waiting" : "customer";
    await f.db.doc(`${f.root}/waitlists/${slots[0]}_${uid}`).set({ slotId: slots[0], customerUid: uid, status: "active", operationId: randomUUID(), createdAt: Timestamp.now() });
    await Promise.allSettled([book(f, slotId), promoteOneWaitlistEntry(f.studioId, slots[0], "system:waitlist")]);
    const bookings = await f.db.collection(`${f.root}/bookings`).where("status", "==", "confirmed").get();
    expect(bookings.size).toBe(1);
    const funding = bookings.docs[0].data().subscriptionId;
    expect((await f.db.doc(`${f.root}/subscriptions/${funding}`).get()).data()).toMatchObject({ availableCredits: race === "last-session" ? 0 : 7, reservedCredits: 1 });
    expect((await f.db.collection(`${f.root}/subscriptions/${funding}/ledger`).where("action", "==", "reservation").get()).size).toBe(1);
    const counts = await Promise.all([slots[0], slots[1]].map(async id => (await f.db.doc(`${f.root}/slots/${id}`).get()).data()?.confirmedBookingCount));
    expect(counts.reduce((a, b) => a + b, 0)).toBe(1);
  });
});
