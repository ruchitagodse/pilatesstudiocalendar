import { cancelCustomerBooking, createBooking } from "./issued-operation-fixtures";
import { randomUUID } from "node:crypto";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Principal } from "../lib/auth/server";
import { bookingDocumentId } from "../lib/booking-logic";


const enabled = /^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? "");
const slotA = "11111111-1111-4111-8111-111111111111";
const slotB = "22222222-2222-4222-8222-222222222222";

describe.skipIf(!enabled)("R-02-A reservation ledger collision protection", () => {
  let app: App;
  beforeAll(() => { app = initializeApp({ projectId: "demo-studioflow" }); });
  afterAll(async () => { if (app) await deleteApp(app); });

  async function fixture() {
    const db = getFirestore(app);
    const studioId = `reservation-collision-${randomUUID()}`;
    const root = `studios/${studioId}`;
    const principal: Principal = { uid: "customer", studioId, roles: ["customer"], workspace: "/customer", email: null, superAdmin: false };
    const subscription = db.doc(`${root}/subscriptions/subscription`);
    const batch = db.batch();
    batch.set(db.doc(root), { status: "active", timezone: "Asia/Kolkata" });
    batch.set(db.doc(`${root}/members/customer`), { studioId, roles: ["customer"], status: "active", activeSubscriptionId: subscription.id });
    batch.set(subscription, { customerUid: "customer", status: "active", availableCredits: 8, reservedCredits: 0, endsAt: Timestamp.fromMillis(Date.now() + 30 * 86_400_000) });
    for (const [index, slotId] of [slotA, slotB].entries()) {
      const start = Date.now() + (index + 1) * 86_400_000;
      batch.set(db.doc(`${root}/slots/${slotId}`), { status: "published", capacity: 8, confirmedBookingCount: 0, startsAt: Timestamp.fromMillis(start), endsAt: Timestamp.fromMillis(start + 3_600_000) });
    }
    await batch.commit();
    return { db, root, principal, subscription };
  }

  type Fixture = Awaited<ReturnType<typeof fixture>>;
  async function state(f: Fixture) {
    const [subscription, slots, bookings, ledger, audits] = await Promise.all([
      f.subscription.get(), f.db.collection(`${f.root}/slots`).orderBy("__name__").get(),
      f.db.collection(`${f.root}/bookings`).orderBy("__name__").get(),
      f.subscription.collection("ledger").orderBy("__name__").get(),
      f.db.collection(`${f.root}/auditEvents`).orderBy("__name__").get(),
    ]);
    return { subscription: subscription.data(), slots: slots.docs.map(doc => ({ id: doc.id, ...doc.data() })), bookings: bookings.docs.map(doc => ({ id: doc.id, ...doc.data() })), ledger: ledger.docs.map(doc => ({ id: doc.id, ...doc.data() })), audits: audits.docs.map(doc => ({ id: doc.id, ...doc.data() })) };
  }

  it("preserves existing IDs and makes an original-Slot retry a financial no-op", async () => {
    const f = await fixture();
    const input = { slotId: slotA, operationId: randomUUID() };
    const created = await createBooking(f.principal, input);
    expect(created).toEqual({ bookingId: bookingDocumentId(slotA, f.principal.uid, input.operationId), idempotent: false });
    const before = await state(f);
    expect(before.subscription).toMatchObject({ availableCredits: 7, reservedCredits: 1 });
    expect(before.ledger).toMatchObject([{ id: `reservation-${input.operationId}`, action: "reservation", slotId: slotA, referenceId: created.bookingId, amount: -1 }]);
    expect(await createBooking(f.principal, input)).toEqual({ ...created, idempotent: true });
    expect(await state(f)).toEqual(before);
  });

  it("rejects cross-Slot reuse without changing either Slot or reservation history", async () => {
    const f = await fixture();
    const operationId = randomUUID();
    await createBooking(f.principal, { slotId: slotA, operationId });
    const before = await state(f);
    await expect(createBooking(f.principal, { slotId: slotB, operationId })).rejects.toMatchObject({
      name: "ReservationOperationConflictError", message: "RESERVATION_OPERATION_CONFLICT", code: "RESERVATION_OPERATION_CONFLICT",
    });
    expect(await state(f)).toEqual(before);
    expect((await f.db.doc(`${f.root}/slots/${slotA}`).get()).data()?.confirmedBookingCount).toBe(1);
    expect((await f.db.doc(`${f.root}/slots/${slotB}`).get()).data()?.confirmedBookingCount).toBe(0);
    expect((await f.db.doc(`${f.root}/bookings/${bookingDocumentId(slotB, f.principal.uid, operationId)}`).get()).exists).toBe(false);
    expect(await createBooking(f.principal, { slotId: slotA, operationId })).toMatchObject({ idempotent: true });
    expect(await state(f)).toEqual(before);
  });

  it("commits only one cross-Slot reservation when the same operation races", async () => {
    const f = await fixture();
    const operationId = randomUUID();
    const results = await Promise.allSettled([slotA, slotB].map(slotId => createBooking(f.principal, { slotId, operationId })));
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter(result => result.status === "rejected").map(result => result.reason.code)).toEqual(["RESERVATION_OPERATION_CONFLICT"]);
    const after = await state(f);
    expect(after.subscription).toMatchObject({ availableCredits: 7, reservedCredits: 1 });
    expect(after.bookings).toHaveLength(1);
    expect(after.ledger).toHaveLength(1);
    const ledger = (await f.subscription.collection("ledger").doc(`reservation-${operationId}`).get()).data()!;
    expect((await f.db.doc(`${f.root}/bookings/${ledger.referenceId}`).get()).data()).toMatchObject({ slotId: ledger.slotId, reservationLedgerId: `reservation-${operationId}` });
    for (const id of [slotA, slotB]) expect((await f.db.doc(`${f.root}/slots/${id}`).get()).data()?.confirmedBookingCount).toBe(id === ledger.slotId ? 1 : 0);
  });

  it("keeps concurrent original-Slot retries idempotent", async () => {
    const f = await fixture();
    const input = { slotId: slotA, operationId: randomUUID() };
    const results = await Promise.all([createBooking(f.principal, input), createBooking(f.principal, input)]);
    expect(results.map(result => result.idempotent).sort()).toEqual([false, true]);
    expect(results[0].bookingId).toBe(results[1].bookingId);
    const after = await state(f);
    expect(after.subscription).toMatchObject({ availableCredits: 7, reservedCredits: 1 });
    expect(after.bookings).toHaveLength(1);
    expect(after.ledger).toHaveLength(1);
  });

  it.each([
    { action: "reservation", slotId: slotB, referenceId: "historical-booking", amount: -1 },
    { action: "reservation", referenceId: "legacy-without-slot", amount: -1 },
  ])("never overwrites or adopts an existing ledger key without its Booking", async historical => {
    const f = await fixture();
    const operationId = randomUUID();
    await f.subscription.collection("ledger").doc(`reservation-${operationId}`).set(historical);
    const before = await state(f);
    await expect(createBooking(f.principal, { slotId: slotA, operationId })).rejects.toMatchObject({ code: "RESERVATION_OPERATION_CONFLICT" });
    expect(await state(f)).toEqual(before);
  });

  it("preserves historical retry behavior after cancellation without resurrecting a Booking", async () => {
    const f = await fixture();
    const input = { slotId: slotA, operationId: randomUUID() };
    const booked = await createBooking(f.principal, input);
    await cancelCustomerBooking(f.principal, { bookingId: booked.bookingId, operationId: randomUUID() });
    const before = await state(f);
    expect(await createBooking(f.principal, input)).toEqual({ ...booked, idempotent: true });
    await expect(createBooking(f.principal, { ...input, slotId: slotB })).rejects.toMatchObject({ code: "RESERVATION_OPERATION_CONFLICT" });
    expect(await state(f)).toEqual(before);
    expect(before.subscription).toMatchObject({ availableCredits: 8, reservedCredits: 0 });
  });

  it("does not impose a global operation namespace across independent Studios", async () => {
    const a = await fixture();
    const b = await fixture();
    const operationId = randomUUID();
    await createBooking(a.principal, { slotId: slotA, operationId });
    await createBooking(b.principal, { slotId: slotB, operationId });
    expect((await a.subscription.collection("ledger").doc(`reservation-${operationId}`).get()).data()?.slotId).toBe(slotA);
    expect((await b.subscription.collection("ledger").doc(`reservation-${operationId}`).get()).data()?.slotId).toBe(slotB);
  });
});
