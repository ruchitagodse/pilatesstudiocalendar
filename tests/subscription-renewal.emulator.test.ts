import { cancelCustomerBooking, createBooking, markAttendance, cancelSubscription, pauseSubscription, renewSubscription, resumeSubscription } from "./issued-operation-fixtures";
import { randomUUID } from "node:crypto";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, Timestamp, type DocumentReference } from "firebase-admin/firestore";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Principal } from "../lib/auth/server";


import { expireSubscriptionIfDue,  } from "../lib/entitlements";

// Never create fixtures against a real project, even when credentials are present.
const enabled = /^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? "");
const day = 86_400_000;
const slotId = "11111111-1111-4111-8111-111111111111";

describe.skipIf(!enabled)("R-01 subscription renewal lifecycle", () => {
  let app: App;
  beforeAll(() => { app = initializeApp({ projectId: "demo-studioflow" }); });
  afterAll(async () => { if (app) await deleteApp(app); });

  async function fixture(overrides: Record<string, unknown> = {}) {
    const db = getFirestore(app);
    const studioId = `renewal-${randomUUID()}`;
    const root = `studios/${studioId}`;
    const now = Date.now();
    const old = db.doc(`${root}/subscriptions/old`);
    const member = db.doc(`${root}/members/customer`);
    const staff: Principal = { uid: "staff", studioId, roles: ["staff"], workspace: "/studio", email: null, superAdmin: false };
    const customer: Principal = { ...staff, uid: "customer", roles: ["customer"], workspace: "/customer" };
    const batch = db.batch();
    batch.set(db.doc(root), { name: "Renewal test", status: "active", timezone: "Asia/Kolkata" });
    batch.set(db.doc(`${root}/members/staff`), { studioId, roles: ["staff"], status: "active" });
    batch.set(member, { studioId, roles: ["customer"], status: "active", activeSubscriptionId: "old", latestSubscriptionId: "old" });
    batch.set(db.doc(`${root}/members/trainer`), { studioId, roles: ["trainer"], status: "active" });
    batch.set(db.doc(`${root}/plans/plan`), { name: "Renewed plan", status: "active", pricePaise: 120000, creditAllocation: 8, durationMonths: 2 });
    batch.set(old, {
      customerUid: "customer", status: "active", startsAt: Timestamp.fromMillis(now - 30 * day),
      endsAt: Timestamp.fromMillis(now - day), effectiveEndsAt: Timestamp.fromMillis(now - day),
      availableCredits: 7, reservedCredits: 1, pauseDaysUsed: 0,
      historicalTerms: { planName: "Previous plan", creditAllocation: 8, durationMonths: 2 }, ...overrides,
    });
    batch.set(old.collection("ledger").doc("allocation-old"), { action: "allocation", amount: 8, balanceBefore: 0, balanceAfter: 8, createdAt: Timestamp.fromMillis(now - 30 * day) });
    batch.set(old.collection("ledger").doc("reservation-old"), { action: "reservation", amount: -1, balanceBefore: 8, balanceAfter: 7, reservedCreditsBefore: 0, reservedCreditsAfter: 1, referenceId: "old-booking", slotId, createdAt: Timestamp.fromMillis(now - 2 * day) });
    batch.set(db.doc(`${root}/slots/${slotId}`), {
      status: "published", className: "Pilates", trainerUid: "trainer", trainerName: "Trainer",
      capacity: 8, confirmedBookingCount: 1, startsAt: Timestamp.fromMillis(now + 3 * day),
      endsAt: Timestamp.fromMillis(now + 3 * day + 3_600_000), timezone: "Asia/Kolkata",
    });
    batch.set(db.doc(`${root}/bookings/old-booking`), {
      customerUid: "customer", subscriptionId: "old", reservationLedgerId: "reservation-old",
      slotId, status: "confirmed", slotStartsAt: Timestamp.fromMillis(now + 3 * day),
      slotEndsAt: Timestamp.fromMillis(now + 3 * day + 3_600_000),
    });
    await batch.commit();
    return { db, studioId, root, now, old, member, staff, customer };
  }

  const request = (operationId = randomUUID()) => ({ customerUid: "customer", planId: "plan", operationId });
  it("stages one renewal confirmation with the completed new membership, including on retry", async () => {
    const f = await fixture(), input = request();
    const id = await renewSubscription(f.staff, input);
    await renewSubscription(f.staff, input);
    const jobs = await f.db.collection(`${f.root}/whatsappAutomationJobs`).where("kind", "==", "membershipRenewals").get();
    expect(jobs.size).toBe(1);
    expect(jobs.docs[0].data()).toMatchObject({ subscriptionId: id, customerUid: "customer", sourceOperationId: input.operationId, mode: "event", creditAllocation: 8, planName: "Renewed plan" });
  });
  async function snapshot(ref: DocumentReference) {
    const [record, ledger] = await Promise.all([ref.get(), ref.collection("ledger").orderBy("__name__").get()]);
    return JSON.stringify({ record: record.data(), ledger: ledger.docs.map(doc => ({ id: doc.id, data: doc.data() })) });
  }

  it("renews a due-active subscription without an intervening lifecycle read", async () => {
    const f = await fixture();
    const booking = f.db.doc(`${f.root}/bookings/old-booking`);
    const originalBooking = (await booking.get()).data();
    const originalReservation = (await f.old.collection("ledger").doc("reservation-old").get()).data();
    // Deliberately do not call readCustomerSubscription/expireSubscriptionIfDue.
    const id = await renewSubscription(f.staff, request());
    expect((await f.old.get()).data()).toMatchObject({ status: "inactive", inactiveReason: "expired", availableCredits: 0, reservedCredits: 1 });
    expect((await f.old.collection("ledger").doc("expiry-old").get()).data()).toMatchObject({ action: "expiry", amount: -7 });
    expect((await booking.get()).data()).toEqual(originalBooking);
    expect((await f.old.collection("ledger").doc("reservation-old").get()).data()).toEqual(originalReservation);
    expect((await f.member.get()).data()).toMatchObject({ activeSubscriptionId: id, latestSubscriptionId: id });
    expect((await f.db.doc(`${f.root}/subscriptions/${id}`).get()).data()).toMatchObject({ customerUid: "customer", status: "active", availableCredits: 8, reservedCredits: 0 });
    expect((await f.db.collection(`${f.root}/subscriptions/${id}/ledger`).get()).docs.map(doc => doc.data().action)).toEqual(["allocation"]);
  });

  it("renews when both pause end and effective expiry are due", async () => {
    const f = await fixture({ status: "paused", pauseEndsAt: Timestamp.fromMillis(Date.now() - 2 * day), pauseStartedAt: Timestamp.fromMillis(Date.now() - 5 * day), currentPauseDays: 3 });
    await renewSubscription(f.staff, request());
    expect((await f.old.get()).data()).toMatchObject({ status: "inactive", availableCredits: 0, reservedCredits: 1 });
    expect((await f.old.get()).data()?.pauseEndsAt).toBeUndefined();
    const events = (await f.db.collection(`${f.root}/auditEvents`).get()).docs.map(doc => doc.data().action);
    expect(events.filter(action => action === "subscription.pause_ended")).toHaveLength(1);
    expect(events.filter(action => action === "subscription.expired")).toHaveLength(1);
  });

  it.each(["active", "paused", "pause-ended"])("rejects a still-valid %s subscription without partial writes", async state => {
    const f = await fixture({
      status: state === "active" ? "active" : "paused", effectiveEndsAt: Timestamp.fromMillis(Date.now() + 5 * day),
      ...(state === "active" ? {} : { pauseEndsAt: Timestamp.fromMillis(Date.now() + (state === "pause-ended" ? -1 : 1) * day) }),
    });
    const before = await snapshot(f.old);
    await expect(renewSubscription(f.staff, request())).rejects.toThrow("ACTIVE_SUBSCRIPTION_EXISTS");
    expect(await snapshot(f.old)).toBe(before);
    expect((await f.db.collection(`${f.root}/subscriptions`).get()).size).toBe(1);
    expect((await f.db.collection(`${f.root}/auditEvents`).get()).empty).toBe(true);
    expect((await f.member.get()).data()?.activeSubscriptionId).toBe("old");
  });

  it("keeps read-side lifecycle change signaling for a due pause end", async () => {
    const f = await fixture({ status: "paused", pauseEndsAt: Timestamp.fromMillis(Date.now() - day), effectiveEndsAt: Timestamp.fromMillis(Date.now() + 5 * day) });
    expect(await expireSubscriptionIfDue(f.studioId, "old")).toBe(true);
    expect(await expireSubscriptionIfDue(f.studioId, "old")).toBe(false);
    expect((await f.old.get()).data()).toMatchObject({ status: "active", availableCredits: 7, reservedCredits: 1 });
    expect((await f.old.collection("ledger").get()).size).toBe(2);
    expect((await f.member.get()).data()?.activeSubscriptionId).toBe("old");
  });

  it("replays concurrent identical renewals with one expiry and one allocation", async () => {
    const f = await fixture();
    const input = request();
    const ids = await Promise.all([renewSubscription(f.staff, input), renewSubscription(f.staff, input)]);
    expect(ids).toEqual([input.operationId, input.operationId]);
    const before = await snapshot(f.db.doc(`${f.root}/subscriptions/${input.operationId}`));
    expect(await renewSubscription(f.staff, input)).toBe(input.operationId);
    expect(await snapshot(f.db.doc(`${f.root}/subscriptions/${input.operationId}`))).toBe(before);
    expect((await f.db.collection(`${f.root}/subscriptions`).get()).size).toBe(2);
    expect((await f.old.collection("ledger").get()).size).toBe(3);
    const events = (await f.db.collection(`${f.root}/auditEvents`).get()).docs.map(doc => doc.data().action);
    expect(events.filter(action => action === "subscription.renewed")).toHaveLength(1);
    expect(events.filter(action => action === "credit.issued")).toHaveLength(1);
    expect(events.filter(action => action === "credit.expired")).toHaveLength(1);
  });

  it("allows only one of two different concurrent renewal operations", async () => {
    const f = await fixture();
    const results = await Promise.allSettled([renewSubscription(f.staff, request()), renewSubscription(f.staff, request())]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter(result => result.status === "rejected").map(result => (result.reason as Error).message)).toEqual(["ACTIVE_SUBSCRIPTION_EXISTS"]);
    expect((await f.db.collection(`${f.root}/subscriptions`).where("status", "==", "active").get()).size).toBe(1);
    expect((await f.old.collection("ledger").get()).size).toBe(3);
  });

  it("serializes renewal with concurrent due expiry and preserves the new pointer", async () => {
    const f = await fixture();
    const [id] = await Promise.all([renewSubscription(f.staff, request()), expireSubscriptionIfDue(f.studioId, "old")]);
    expect((await f.member.get()).data()?.activeSubscriptionId).toBe(id);
    expect((await f.old.get()).data()).toMatchObject({ status: "inactive", availableCredits: 0, reservedCredits: 1 });
    expect((await f.old.collection("ledger").get()).size).toBe(3);
  });

  it("isolates another customer's subscription and the same IDs in another Studio", async () => {
    const f = await fixture();
    const otherStudio = await fixture();
    const other = f.db.doc(`${f.root}/subscriptions/other-customer`);
    await other.set({ customerUid: "other", status: "active", availableCredits: 20, endsAt: Timestamp.fromMillis(Date.now() + 5 * day) });
    const otherBefore = await snapshot(other);
    const studioBefore = await snapshot(otherStudio.old);
    await renewSubscription(f.staff, request());
    expect(await snapshot(other)).toBe(otherBefore);
    expect(await snapshot(otherStudio.old)).toBe(studioBefore);
    expect((await otherStudio.member.get()).data()?.activeSubscriptionId).toBe("old");
  });

  it.each(["retired", "invalid-duration"])("rolls back renewal for an %s plan", async state => {
    const f = await fixture();
    await f.db.doc(`${f.root}/plans/plan`).update(state === "retired" ? { status: "retired" } : { durationMonths: 0 });
    const before = await snapshot(f.old);
    await expect(renewSubscription(f.staff, request())).rejects.toThrow(state === "retired" ? "PLAN_UNAVAILABLE" : "PLAN_DURATION_INVALID");
    expect(await snapshot(f.old)).toBe(before);
    expect((await f.member.get()).data()?.activeSubscriptionId).toBe("old");
    expect((await f.db.collection(`${f.root}/subscriptions`).get()).size).toBe(1);
    expect((await f.db.collection(`${f.root}/auditEvents`).get()).empty).toBe(true);
  });

  it("preserves pause/resume balance and existing reservations", async () => {
    const f = await fixture({ endsAt: Timestamp.fromMillis(Date.now() + 30 * day), effectiveEndsAt: Timestamp.fromMillis(Date.now() + 30 * day) });
    await pauseSubscription(f.customer, { subscriptionId: "old", pauseDays: 3, operationId: randomUUID() });
    expect((await f.old.get()).data()).toMatchObject({ status: "paused", availableCredits: 7, reservedCredits: 1 });
    await expect(renewSubscription(f.staff, request())).rejects.toThrow("ACTIVE_SUBSCRIPTION_EXISTS");
    await resumeSubscription(f.customer, { subscriptionId: "old", operationId: randomUUID() });
    expect((await f.old.get()).data()).toMatchObject({ status: "active", availableCredits: 7, reservedCredits: 1 });
    expect((await f.old.collection("ledger").get()).size).toBe(2);
    expect((await f.db.doc(`${f.root}/bookings/old-booking`).get()).data()?.status).toBe("confirmed");
  });

  it("renews after immediate cancellation without transferring released/expired sessions", async () => {
    const f = await fixture({ endsAt: Timestamp.fromMillis(Date.now() + 30 * day), effectiveEndsAt: Timestamp.fromMillis(Date.now() + 30 * day) });
    const cancellation = { subscriptionId: "old", mode: "immediate", reason: "Customer request", operationId: randomUUID() };
    await cancelSubscription(f.staff, cancellation);
    const before = await snapshot(f.old);
    const id = await renewSubscription(f.staff, request());
    await cancelSubscription(f.staff, cancellation);
    expect(await snapshot(f.old)).toBe(before);
    expect((await f.db.doc(`${f.root}/subscriptions/${id}`).get()).data()).toMatchObject({ availableCredits: 8, reservedCredits: 0 });
    expect((await f.member.get()).data()?.activeSubscriptionId).toBe(id);
    expect((await f.db.doc(`${f.root}/bookings/old-booking`).get()).data()?.status).toBe("voided");
  });

  it("resolves the expired reservation against its original subscription after renewal", async () => {
    const f = await fixture();
    const id = await renewSubscription(f.staff, request());
    const result = await cancelCustomerBooking(f.customer, { bookingId: "old-booking", operationId: randomUUID() });
    expect(result.creditOutcome).toBe("expired");
    expect((await f.old.get()).data()).toMatchObject({ availableCredits: 0, reservedCredits: 0 });
    expect((await f.db.doc(`${f.root}/subscriptions/${id}`).get()).data()).toMatchObject({ availableCredits: 8, reservedCredits: 0 });
    await createBooking(f.customer, { slotId, operationId: randomUUID() });
    expect((await f.db.doc(`${f.root}/subscriptions/${id}`).get()).data()).toMatchObject({ availableCredits: 7, reservedCredits: 1 });
  });

  it("consumes an existing post-expiry reservation at attendance without charging renewal", async () => {
    const f = await fixture();
    const id = await renewSubscription(f.staff, request());
    await f.db.doc(`${f.root}/slots/${slotId}`).update({ startsAt: Timestamp.fromMillis(Date.now() - 60_000), endsAt: Timestamp.fromMillis(Date.now() + 3_600_000) });
    const input = { slotId, bookingId: "old-booking", outcome: "attended", operationId: randomUUID() };
    await markAttendance(f.staff, input);
    await markAttendance(f.staff, input);
    expect((await f.old.get()).data()).toMatchObject({ availableCredits: 0, reservedCredits: 0 });
    expect((await f.old.collection("ledger").where("action", "==", "consumption").get()).size).toBe(1);
    expect((await f.db.doc(`${f.root}/subscriptions/${id}`).get()).data()).toMatchObject({ availableCredits: 8, reservedCredits: 0 });
    expect((await f.db.doc(`${f.root}/slots/${slotId}`).get()).data()?.confirmedBookingCount).toBe(0);
  });
});
