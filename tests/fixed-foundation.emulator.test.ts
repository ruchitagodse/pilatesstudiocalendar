import { randomUUID } from "node:crypto";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { FieldValue, getFirestore, Timestamp, type Firestore, type Transaction } from "firebase-admin/firestore";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Principal } from "../lib/auth/server";
import { updateClass, cancelSlot } from "../lib/schedule";
import { updatePlan, retirePlan, expireSubscriptionIfDue } from "../lib/entitlements";
import { updateTeamMembership, revokeTeamInvitation } from "../lib/team";
import { pauseSubscription, resumeSubscription } from "./issued-operation-fixtures";
import { assertFixedAttributionAvailable, assertSlotMutationOpen, readCustomerPlacementGuard, readFixedGenerationGate, readFixedWorkerAuthority } from "../lib/fixed-schedule-guards";
import { readStudioActor } from "../lib/transaction-authority";

const enabled = /^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? "");
const slotId = "11111111-1111-4111-8111-111111111111", day = 86_400_000;
type Work<T> = (tx: Transaction) => Promise<T>;

describe.skipIf(!enabled)("Slice 1 transaction authority and disabled fixed foundations", () => {
  let app: App;
  beforeAll(() => { app = initializeApp({ projectId: "demo-studioflow" }); });
  afterEach(() => vi.restoreAllMocks());
  afterAll(async () => { await deleteApp(app); });
  async function fixture() {
    const db = getFirestore(app), studioId = `fixed-foundation-${randomUUID()}`, root = `studios/${studioId}`;
    const p = (uid: string, roles: Principal["roles"]): Principal => ({ uid, roles, studioId, email: null, superAdmin: false, workspace: roles.includes("staff") || roles.includes("owner") ? "/studio" : "/customer" });
    const staff = p("staff", ["staff", "customer"]), customer = p("customer", ["customer"]), owner = p("owner", ["owner"]);
    const batch = db.batch(); batch.set(db.doc(root), { status: "active", timezone: "Asia/Kolkata" });
    for (const actor of [staff, customer, owner, p("other", ["customer"])]) batch.set(db.doc(`${root}/members/${actor.uid}`), { status: "active", roles: actor.roles, activeSubscriptionId: actor.uid, latestSubscriptionId: actor.uid });
    for (const uid of ["customer", "other", "staff"]) batch.set(db.doc(`${root}/subscriptions/${uid}`), { customerUid: uid, status: "active", availableCredits: 8, reservedCredits: 0, endsAt: Timestamp.fromMillis(Date.now() + 30 * day), historicalTerms: { durationMonths: 2 } });
    batch.set(db.doc(`${root}/classes/class`), { name: "Original class", status: "active" });
    batch.set(db.doc(`${root}/plans/plan`), { name: "Original plan", status: "active", durationMonths: 2, creditAllocation: 8, pricePaise: 10000 });
    batch.set(db.doc(`${root}/slots/${slotId}`), { status: "published", capacity: 8, confirmedBookingCount: 0, startsAt: Timestamp.fromMillis(Date.now() + 3 * day), endsAt: Timestamp.fromMillis(Date.now() + 3 * day + 3600000) });
    batch.set(db.doc(`${root}/invitations/invite`), { status: "pending" });
    await batch.commit();
    const work = { kind: "allocation", state: "processing", generation: 1, attempts: 1, dueAtMs: Date.now(), leaseToken: "token", leaseExpiresAtMs: Date.now() + 120000, cursor: null };
    const ref = db.doc(`${root}/fixedSchedules/customer`);
    return { db, root, studioId, staff, customer, owner, ref, work, lease: { ref, token: "token", generation: 1 } };
  }
  type Fixture = Awaited<ReturnType<typeof fixture>>;
  async function financialState(f: Fixture) {
    const subs = await f.db.collection(`${f.root}/subscriptions`).orderBy("__name__").get();
    const ledgers = await Promise.all(subs.docs.map(async s => [s.id, (await s.ref.collection("ledger").get()).docs.map(d => ({ id: d.id, ...d.data() }))]));
    const [members, audits] = await Promise.all([f.db.collection(`${f.root}/members`).orderBy("__name__").get(), f.db.collection(`${f.root}/auditEvents`).orderBy("__name__").get()]);
    return { subs: subs.docs.map(d => ({ id: d.id, ...d.data() })), ledgers, members: members.docs.map(d => ({ id: d.id, ...d.data() })), audits: audits.docs.map(d => ({ id: d.id, ...d.data() })) };
  }
  async function workerFixture(f: Fixture) {
    // Fixture writes only to the local demo emulator; no production gate setter exists.
    await f.db.doc(f.root).update({ fixedScheduleGenerationEnabled: true });
    await f.ref.set({ schemaVersion: 1, studioId: f.studioId, customerUid: "customer", status: "active", revision: 1, approval: { actorUid: "staff", approvedAtMs: Date.now() }, boundSubscriptionId: "customer", selections: [{ seriesId: "series" }], startsOn: "2026-01-01", endsOn: null, work: f.work });
  }
  function abortOnce(db: Firestore, beforeRetry: () => Promise<void>) {
    const original = db.runTransaction.bind(db); let attempts = 0;
    vi.spyOn(db, "runTransaction").mockImplementation(<T>(work: Work<T>, options?: Parameters<Firestore["runTransaction"]>[1]) => original(async tx => {
      if (++attempts === 2) await beforeRetry();
      const value = await work(tx);
      if (attempts === 1) throw Object.assign(new Error("Injected precommit ABORTED"), { code: 10 });
      return value;
    }, options));
  }
  const planInput = { planId: "plan", name: "Updated plan", priceInr: 100, creditAllocation: 8, durationMonths: 2, status: "active" };

  it.each(["class", "cancel-slot", "update-plan", "retire-plan", "membership", "invitation"])("rejects current role revocation on non-receipt %s", async kind => {
    const f = await fixture(), actor = ["membership", "invitation"].includes(kind) ? f.owner : f.staff;
    await f.db.doc(`${f.root}/members/${actor.uid}`).update({ roles: ["customer"] });
    const action = kind === "class" ? updateClass(actor, { classId: "class", name: "Updated class", durationMinutes: 50, status: "active" })
      : kind === "cancel-slot" ? cancelSlot(actor, { slotId }) : kind === "update-plan" ? updatePlan(actor, planInput)
      : kind === "retire-plan" ? retirePlan(actor, "plan") : kind === "membership" ? updateTeamMembership(actor, { uid: "other", action: "deactivate", reason: "Test current authority" }) : revokeTeamInvitation(actor, "invite");
    await expect(action).rejects.toThrow(/FORBIDDEN/);
    expect((await f.db.collection(`${f.root}/auditEvents`).get()).empty).toBe(true);
    expect((await f.db.doc(`${f.root}/classes/class`).get()).data()?.name).toBe("Original class");
    expect((await f.db.doc(`${f.root}/plans/plan`).get()).data()?.name).toBe("Original plan");
    expect((await f.db.doc(`${f.root}/slots/${slotId}`).get()).data()?.status).toBe("published");
    expect((await f.db.doc(`${f.root}/members/other`).get()).data()?.status).toBe("active");
    expect((await f.db.doc(`${f.root}/invitations/invite`).get()).data()?.status).toBe("pending");
  });
  it("preserves authorized staff and Owner-only membership/invitation behavior", async () => {
    const f = await fixture();
    await updateClass(f.staff, { classId: "class", name: "Updated class", durationMinutes: 50, status: "active" });
    await updatePlan(f.staff, planInput); await retirePlan(f.staff, "plan"); await cancelSlot(f.staff, { slotId });
    await expect(updateTeamMembership(f.staff, { uid: "other", action: "deactivate", reason: "Test" })).rejects.toThrow("FORBIDDEN_TEAM");
    await updateTeamMembership(f.owner, { uid: "other", action: "deactivate", reason: "Test" }); await revokeTeamInvitation(f.owner, "invite");
    expect((await f.db.doc(`${f.root}/plans/plan`).get()).data()?.status).toBe("retired");
    expect((await f.db.doc(`${f.root}/members/other`).get()).data()?.status).toBe("inactive");
  });
  it("rereads authority on a real SDK retry and rolls back abandoned domain writes", async () => {
    const f = await fixture(); abortOnce(f.db, () => f.db.doc(`${f.root}/members/staff`).update({ roles: ["customer"] }).then(() => {}));
    await expect(updateClass(f.staff, { classId: "class", name: "Updated class", durationMinutes: 50, status: "active" })).rejects.toThrow("FORBIDDEN_SCHEDULE");
    expect((await f.db.doc(`${f.root}/classes/class`).get()).data()?.name).toBe("Original class");
    expect((await f.db.collection(`${f.root}/auditEvents`).get()).empty).toBe(true);
  });
  it("serializes a domain mutation racing membership revocation", async () => {
    const f = await fixture();
    const [change] = await Promise.allSettled([
      updateClass(f.staff, { classId: "class", name: "Updated class", durationMinutes: 50, status: "active" }),
      f.db.doc(`${f.root}/members/staff`).update({ roles: ["customer"], revokedAt: FieldValue.serverTimestamp() }),
    ]);
    const events = await f.db.collection(`${f.root}/auditEvents`).where("action", "==", "class.updated").get();
    if (change.status === "fulfilled") {
      expect(events.size).toBe(1);
      expect(events.docs[0].data().createdAt.toMillis()).toBeLessThanOrEqual((await f.db.doc(`${f.root}/members/staff`).get()).data()!.revokedAt.toMillis());
    } else { expect(change.reason.message).toMatch(/FORBIDDEN/); expect(events.empty).toBe(true); }
  });
  it.each(["inactive-studio", "inactive-member", "cross-studio", "platform", "access-denied"])("rejects %s authority", async kind => {
    const f = await fixture(); let p = f.staff;
    if (kind === "inactive-studio") await f.db.doc(f.root).update({ status: "inactive" });
    if (kind === "inactive-member") await f.db.doc(`${f.root}/members/staff`).update({ status: "inactive" });
    if (kind === "cross-studio") { const other = await fixture(); p = { ...f.staff, studioId: other.studioId, uid: "missing-actor" }; }
    if (kind === "platform") p = { ...f.staff, workspace: "/super-admin", superAdmin: true };
    if (kind === "access-denied") p = { ...f.staff, workspace: "/access-denied" };
    await expect(f.db.runTransaction(tx => readStudioActor(tx, p, ["staff", "owner"], "FORBIDDEN_SCHEDULE"))).rejects.toThrow();
  });
  it("does not expire a foreign customer's subscription before rejecting pause", async () => {
    const f = await fixture(); await f.db.doc(`${f.root}/subscriptions/other`).update({ endsAt: Timestamp.fromMillis(Date.now() - day) });
    const before = await financialState(f);
    await expect(pauseSubscription(f.customer, { subscriptionId: "other", pauseDays: 1, operationId: randomUUID() })).rejects.toThrow("FORBIDDEN_PAUSE");
    expect(await financialState(f)).toEqual(before);
  });
  it.each(["pause", "resume"])("uses current multi-role ownership for %s", async kind => {
    const f = await fixture(); await f.db.doc(`${f.root}/members/staff`).update({ roles: ["customer"] });
    if (kind === "resume") await f.db.doc(`${f.root}/subscriptions/other`).update({ status: "paused", pauseStartedAt: Timestamp.fromMillis(Date.now() - day), pauseEndsAt: Timestamp.fromMillis(Date.now() + day), currentPauseDays: 2, pauseDaysUsed: 2 });
    const before = await financialState(f), input = { subscriptionId: "other", operationId: randomUUID() };
    await expect(kind === "pause" ? pauseSubscription(f.staff, { ...input, pauseDays: 1 }) : resumeSubscription(f.staff, input)).rejects.toThrow("FORBIDDEN_PAUSE");
    expect(await financialState(f)).toEqual(before);
  });
  it("rejects a due expired own pause without partial lifecycle effects; normal expiry still works", async () => {
    const f = await fixture(); await f.db.doc(`${f.root}/subscriptions/customer`).update({ endsAt: Timestamp.fromMillis(Date.now() - day) });
    const before = await financialState(f);
    await expect(pauseSubscription(f.customer, { subscriptionId: "customer", pauseDays: 1, operationId: randomUUID() })).rejects.toThrow("SUBSCRIPTION_INACTIVE");
    expect(await financialState(f)).toEqual(before);
    await expireSubscriptionIfDue(f.studioId, "customer");
    expect((await f.db.doc(`${f.root}/subscriptions/customer`).get()).data()).toMatchObject({ status: "inactive", availableCredits: 0 });
  });
  it("reconciles a due pause end transactionally before an eligible new pause", async () => {
    const f = await fixture(); await f.db.doc(`${f.root}/subscriptions/customer`).update({ status: "paused", pauseEndsAt: Timestamp.fromMillis(Date.now() - day), pauseStartedAt: Timestamp.fromMillis(Date.now() - 2 * day), pauseDaysUsed: 2, currentPauseDays: 2 });
    await pauseSubscription(f.customer, { subscriptionId: "customer", pauseDays: 1, operationId: randomUUID() });
    expect((await f.db.doc(`${f.root}/subscriptions/customer`).get()).data()).toMatchObject({ status: "paused", availableCredits: 8, pauseDaysUsed: 3, currentPauseDays: 1 });
  });
  it("defaults generation off for missing, false and malformed values", async () => {
    const f = await fixture();
    expect((await f.db.runTransaction(tx => readFixedGenerationGate(tx, f.studioId))).enabled).toBe(false);
    for (const value of [false, "true", 1, null]) {
      await f.db.doc(f.root).update({ fixedScheduleGenerationEnabled: value });
      expect((await f.db.runTransaction(tx => readFixedGenerationGate(tx, f.studioId))).enabled).toBe(false);
    }
    expect((await f.db.collection(`${f.root}/fixedOccurrences`).get()).empty).toBe(true);
  });
  it("derives worker scope/funding from persisted owner and preserves explicit binding", async () => {
    const f = await fixture(); await workerFixture(f);
    await f.db.doc(`${f.root}/members/customer`).update({ activeSubscriptionId: "other" });
    const result = await f.db.runTransaction(tx => readFixedWorkerAuthority(tx, f.lease));
    expect(result).toMatchObject({ studioId: f.studioId, ownerId: "customer", kind: "allocation" });
    expect((await f.db.collection(`${f.root}/bookings`).get()).empty).toBe(true);
  });
  it.each(["token", "generation", "expired", "wrong-kind", "wrong-path", "foreign-owner", "wrong-customer", "foreign-funding", "paused", "subscription-paused", "subscription-expired", "customer-role", "disabled"])("rejects worker %s without effects", async failure => {
    const f = await fixture(); await workerFixture(f); const lease = { ...f.lease };
    if (failure === "token") lease.token = "stale";
    if (failure === "generation") lease.generation++;
    if (failure === "expired") await f.ref.update({ "work.leaseExpiresAtMs": Date.now() - 1 });
    if (failure === "wrong-kind") await f.ref.update({ "work.kind": "materialization" });
    if (failure === "wrong-path") lease.ref = f.db.doc(`${f.root}/members/customer`);
    if (failure === "foreign-owner") await f.ref.update({ studioId: "foreign" });
    if (failure === "wrong-customer") await f.ref.update({ customerUid: "other" });
    if (failure === "foreign-funding") await f.ref.update({ boundSubscriptionId: "other" });
    if (failure === "paused") await f.ref.update({ status: "paused" });
    if (failure === "subscription-paused") await f.db.doc(`${f.root}/subscriptions/customer`).update({ status: "paused" });
    if (failure === "subscription-expired") await f.db.doc(`${f.root}/subscriptions/customer`).update({ endsAt: Timestamp.fromMillis(Date.now() - day) });
    if (failure === "customer-role") await f.db.doc(`${f.root}/members/customer`).update({ roles: ["trainer"] });
    if (failure === "disabled") await f.db.doc(f.root).update({ fixedScheduleGenerationEnabled: false });
    await expect(f.db.runTransaction(tx => readFixedWorkerAuthority(tx, lease))).rejects.toThrow();
    expect((await f.db.collection(`${f.root}/bookings`).get()).empty).toBe(true);
    expect((await f.db.doc(`${f.root}/subscriptions/customer`).get()).data()?.availableCredits).toBe(8);
  });
  it("rereads the default-off gate on SDK retry before a guarded effect", async () => {
    const f = await fixture(); await workerFixture(f);
    abortOnce(f.db, () => f.db.doc(f.root).update({ fixedScheduleGenerationEnabled: false }).then(() => {}));
    await expect(f.db.runTransaction(async tx => { const guard = await readFixedWorkerAuthority(tx, f.lease); guard.checkLease(); tx.set(f.db.doc(`${f.root}/guardEvidence/result`), { committed: true }); })).rejects.toThrow("FIXED_GENERATION_DISABLED");
    expect((await f.db.doc(`${f.root}/guardEvidence/result`).get()).exists).toBe(false);
  });
  it("materialization guard validates live Series, Class and trainer without creating Slots", async () => {
    const f = await fixture(); await f.db.doc(f.root).update({ fixedScheduleGenerationEnabled: true });
    await f.db.doc(`${f.root}/members/trainer`).set({ status: "active", roles: ["trainer"] });
    const ref = f.db.doc(`${f.root}/slotSeries/series`);
    await ref.set({ schemaVersion: 1, studioId: f.studioId, classId: "class", trainerUid: "trainer", status: "active", revision: 1, weekday: 2, startTime: "18:00", endTime: "19:00", timezone: "Asia/Kolkata", capacity: 8, startsOn: "2026-01-01", endsOn: null, work: { ...f.work, kind: "materialization" } });
    const lease = { ref, token: "token", generation: 1 };
    expect((await f.db.runTransaction(tx => readFixedWorkerAuthority(tx, lease))).kind).toBe("materialization");
    await f.db.doc(`${f.root}/members/trainer`).update({ status: "inactive" });
    await expect(f.db.runTransaction(tx => readFixedWorkerAuthority(tx, lease))).rejects.toThrow("FIXED_OWNER_INELIGIBLE");
    expect((await f.db.collection(`${f.root}/slots`).get()).size).toBe(1);
  });
  it("serializes placement metadata without adding a flexible overlap restriction", async () => {
    const f = await fixture();
    await Promise.all([0, 1].map(() => f.db.runTransaction(async tx => { const guard = await readCustomerPlacementGuard(tx, f.studioId, "customer"); guard.stage(); })));
    expect((await f.db.doc(`${f.root}/members/customer`).get()).data()?.bookingPlacementRevision).toBe(2);
    expect((await f.db.collection(`${f.root}/bookings`).get()).empty).toBe(true);
  });
  it("keeps closure and two-way attribution checks separate with legacy metadata absent", async () => {
    const f = await fixture(), ref = f.db.doc(`${f.root}/slots/${slotId}`);
    assertSlotMutationOpen(await ref.get());
    await ref.update({ fixedClosure: { state: "closing", operationId: "closure" } });
    const closed = await ref.get(); expect(() => assertSlotMutationOpen(closed)).toThrow("SLOT_CLOSURE_BLOCKED");
    const expected = { customerUid: "customer", bookingId: "booking", occurrenceId: "occurrence" }, booking = { customerUid: "customer", status: "confirmed" }, occurrence = { identity: { customerUid: "customer" }, fulfillment: { bookingId: null as string | null } };
    assertFixedAttributionAvailable(booking, occurrence, expected);
    assertFixedAttributionAvailable({ ...booking, fixedOccurrenceId: "occurrence" }, { ...occurrence, fulfillment: { bookingId: "booking" } }, expected);
    expect(() => assertFixedAttributionAvailable({ ...booking, fixedOccurrenceId: "another" }, occurrence, expected)).toThrow("FIXED_SCHEDULE_CONFLICT");
    expect(() => assertFixedAttributionAvailable(booking, { ...occurrence, fulfillment: { bookingId: "another" } }, expected)).toThrow("FIXED_SCHEDULE_CONFLICT");
    expect(() => assertFixedAttributionAvailable({ ...booking, customerUid: "foreign" }, occurrence, expected)).toThrow("BOOKING_INVALID");
  });
});
