import { randomUUID } from "node:crypto";
import { initializeApp, deleteApp, type App } from "firebase-admin/app";
import { FieldValue, getFirestore, Timestamp, type Firestore, type Transaction } from "firebase-admin/firestore";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Principal } from "../lib/auth/server";
import { issueOperation, operationReceiptPath, operationTransactions } from "../lib/operation-receipts";
import { createBooking, cancelCustomerBooking, rescheduleCustomerBooking } from "../lib/bookings";
import { adjustCredits, cancelSubscription } from "../lib/entitlements";
import * as waitlist from "../lib/waitlist";
import * as recovery from "../lib/waitlist-recovery";
import * as fences from "../lib/waitlist-recovery-tasks";

const enabled = /^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? "");
const slotId = "11111111-1111-4111-8111-111111111111";
const otherSlot = "22222222-2222-4222-8222-222222222222";
type Work<T> = (tx: Transaction) => Promise<T>;

describe.skipIf(!enabled)("R-02-C receipt concurrency and recovery", () => {
  let app: App;
  const roots: string[] = [];
  beforeAll(() => { app = initializeApp({ projectId: "demo-studioflow" }); });
  afterEach(async () => {
    vi.restoreAllMocks();
    // Prevent global worker scans in other suites from discovering abandoned test tasks.
    const db = getFirestore(app);
    for (const root of roots.splice(0)) {
      const ref = db.doc(`${root}/waitlistRecovery/${slotId}`);
      if ((await ref.get()).exists) await ref.update({ state: "complete", leaseToken: FieldValue.delete() });
    }
  });
  afterAll(async () => { await deleteApp(app); });

  async function fixture() {
    const db = getFirestore(app), studioId = `concurrency-${randomUUID()}`, root = `studios/${studioId}`;
    roots.push(root);
    const customer: Principal = { uid: "customer", email: null, studioId, roles: ["customer"], workspace: "/customer", superAdmin: false };
    const staff: Principal = { ...customer, uid: "staff", roles: ["staff"], workspace: "/studio" };
    const waiting: Principal = { ...customer, uid: "waiting" };
    const batch = db.batch(); batch.set(db.doc(root), { status: "active", timezone: "Asia/Kolkata" });
    for (const p of [customer, waiting, staff]) batch.set(db.doc(`${root}/members/${p.uid}`), { status: "active", roles: p.roles, activeSubscriptionId: p.uid, latestSubscriptionId: p.uid });
    for (const uid of [customer.uid, waiting.uid]) batch.set(db.doc(`${root}/subscriptions/${uid}`), { customerUid: uid, status: "active", availableCredits: 8, reservedCredits: 0, endsAt: Timestamp.fromMillis(Date.now()+30*86400000) });
    for (const id of [slotId, otherSlot]) batch.set(db.doc(`${root}/slots/${id}`), { status: "published", capacity: 1, confirmedBookingCount: 0, trainerUid: "trainer", startsAt: Timestamp.fromMillis(Date.now()+3*86400000), endsAt: Timestamp.fromMillis(Date.now()+3*86400000+3600000) });
    await batch.commit();
    return { db, studioId, root, customer, staff, waiting, taskRef: db.doc(`${root}/waitlistRecovery/${slotId}`) };
  }
  type Fixture = Awaited<ReturnType<typeof fixture>>;
  async function request(f: Fixture) {
    return { slotId, operationId: await issueOperation(f.customer, "booking.create", { slotId }) };
  }
  async function finance(f: Fixture, uid = "customer") {
    const [subscription, ledger, slot, bookings] = await Promise.all([
      f.db.doc(`${f.root}/subscriptions/${uid}`).get(), f.db.collection(`${f.root}/subscriptions/${uid}/ledger`).get(),
      f.db.doc(`${f.root}/slots/${slotId}`).get(), f.db.collection(`${f.root}/bookings`).where("customerUid", "==", uid).get(),
    ]);
    return { subscription: subscription.data(), ledger: ledger.docs.map(d => ({ id: d.id, ...d.data() } as { id: string; action?: string })), count: slot.data()?.confirmedBookingCount, bookings: bookings.docs.map(d => ({ id: d.id, ...d.data() })) };
  }
  /** Real SDK + emulator; only inject a retryable failure after the callback staged its writes. */
  function abortOnce(db: Firestore, beforeRetry?: () => Promise<void>) {
    const original = db.runTransaction.bind(db);
    let attempts = 0;
    vi.spyOn(db, "runTransaction").mockImplementation(<T>(work: Work<T>, options?: Parameters<Firestore["runTransaction"]>[1]) => original(async tx => {
      attempts++;
      if (attempts === 2) await beforeRetry?.();
      const result = await work(tx);
      if (attempts === 1) throw Object.assign(new Error("Injected ABORTED before commit"), { code: 10 });
      return result;
    }, options));
    return () => attempts;
  }
  async function queued(f: Fixture) {
    const input = await request(f), booking = await createBooking(f.customer, input);
    const join = await issueOperation(f.waiting, "waitlist.join", { slotId });
    await waitlist.joinWaitlist(f.waiting, { slotId, operationId: join });
    const cancel = { bookingId: booking.bookingId, operationId: await issueOperation(f.customer, "booking.cancel", { bookingId: booking.bookingId }) };
    const nudge = vi.spyOn(recovery, "tryRecoverWaitlistSlot").mockResolvedValue(undefined);
    try { await cancelCustomerBooking(f.customer, cancel); } finally { nudge.mockRestore(); }
    return cancel;
  }

  it("keeps one issued ID when the SDK retries issuance, without holding sessions or capacity", async () => {
    const f = await fixture(), before = await finance(f), attempts = abortOnce(f.db);
    const input = await request(f);
    expect(attempts()).toBe(2);
    expect((await f.db.collection(`${f.root}/operationReceipts`).get()).size).toBe(1);
    expect((await f.db.doc(operationReceiptPath(f.customer, input.operationId)).get()).data()?.status).toBe("issued");
    expect(await finance(f)).toEqual(before);
  });
  it("concurrent identical requests return one recorded Booking with one reservation", async () => {
    const f = await fixture(), input = await request(f);
    const results = await Promise.all(Array.from({ length: 4 }, () => createBooking(f.customer, input)));
    expect(new Set(results.map(r => r.bookingId)).size).toBe(1);
    expect(results.filter(r => !r.idempotent)).toHaveLength(1);
    const state = await finance(f);
    expect(state.subscription).toMatchObject({ availableCredits: 7, reservedCredits: 1 });
    expect(state.count).toBe(1); expect(state.ledger).toHaveLength(1); expect(state.bookings).toHaveLength(1);
    expect((await f.db.doc(operationReceiptPath(f.customer, input.operationId)).get()).data()?.result).toMatchObject({ bookingId: results[0].bookingId });
  });
  it("concurrent conflicting adjustment intents cannot both change balances", async () => {
    const f = await fixture(), intent = { subscriptionId: "customer", amount: 2, reason: "Correction" };
    const input = { ...intent, operationId: await issueOperation(f.staff, "credit.adjust", intent) };
    const results = await Promise.allSettled([adjustCredits(f.staff, input), adjustCredits(f.staff, { ...input, amount: 3 }), adjustCredits(f.staff, input)]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(2);
    expect(results.filter(r => r.status === "rejected").map(r => r.reason.code)).toEqual(["OPERATION_INTENT_CONFLICT"]);
    const state = await finance(f); expect(state.subscription?.availableCredits).toBe(10); expect(state.ledger).toHaveLength(1);
  });
  it("retries the actual financial callback after ABORTED but commits one set of effects", async () => {
    const f = await fixture(), input = await request(f), attempts = abortOnce(f.db);
    const result = await createBooking(f.customer, input);
    expect(attempts()).toBe(2);
    const state = await finance(f); expect(state.bookings).toHaveLength(1); expect(state.ledger).toHaveLength(1);
    expect(state.subscription).toMatchObject({ availableCredits: 7, reservedCredits: 1 });
    expect((await f.db.doc(operationReceiptPath(f.customer, input.operationId)).get()).data()?.result.bookingId).toBe(result.bookingId);
  });
  it("rolls back an interrupted pre-commit operation and recovers with the same issued ID", async () => {
    const f = await fixture(), input = await request(f), before = await finance(f), original = f.db.runTransaction.bind(f.db);
    const crash = vi.spyOn(f.db, "runTransaction").mockImplementation(<T>(work: Work<T>, options?: Parameters<Firestore["runTransaction"]>[1]) => original(async tx => {
      await work(tx); throw new Error("Injected process interruption before commit");
    }, options));
    await expect(createBooking(f.customer, input)).rejects.toThrow("Injected process interruption");
    crash.mockRestore();
    expect(await finance(f)).toEqual(before);
    expect((await f.db.doc(operationReceiptPath(f.customer, input.operationId)).get()).data()?.status).toBe("issued");
    await createBooking(f.customer, input); await createBooking(f.customer, input);
    expect((await finance(f)).ledger).toHaveLength(1);
  });
  it("replays a committed operation after its response is lost without executing work again", async () => {
    const f = await fixture(), input = await request(f), original = f.db.runTransaction.bind(f.db);
    const disconnect = vi.spyOn(f.db, "runTransaction").mockImplementation(async <T>(work: Work<T>, options?: Parameters<Firestore["runTransaction"]>[1]) => {
      await original(work, options); throw new Error("Injected response loss after commit");
    });
    await expect(createBooking(f.customer, input)).rejects.toThrow("response loss after commit");
    disconnect.mockRestore(); const before = await finance(f);
    const work = vi.fn<Work<unknown>>().mockRejectedValue(new Error("Must not run"));
    expect(await operationTransactions(f.customer, "booking.create", input).runTransaction(work)).toMatchObject({ idempotent: true });
    expect(work).not.toHaveBeenCalled(); expect(await finance(f)).toEqual(before);
  });
  it("runs a replay hook once after the successful transaction, never on an aborted callback", async () => {
    const f = await fixture(), input = await request(f); await createBooking(f.customer, input);
    const replay = vi.fn(), attempts = abortOnce(f.db);
    await operationTransactions(f.customer, "booking.create", input, { onReplay: replay }).runTransaction(async () => { throw new Error("Must not run"); });
    expect(attempts()).toBe(2); expect(replay).toHaveBeenCalledTimes(1);
    expect((await finance(f)).ledger).toHaveLength(1);
  });
  it("does not invoke a replay hook if all replay attempts fail", async () => {
    const f = await fixture(), input = await request(f); await createBooking(f.customer, input);
    const replay = vi.fn(), original = f.db.runTransaction.bind(f.db);
    vi.spyOn(f.db, "runTransaction").mockImplementation(<T>(work: Work<T>, options?: Parameters<Firestore["runTransaction"]>[1]) => original(async tx => { await work(tx); throw new Error("Read transaction failed"); }, options));
    await expect(operationTransactions(f.customer, "booking.create", input, { onReplay: replay }).runTransaction(async () => undefined)).rejects.toThrow("Read transaction failed");
    expect(replay).not.toHaveBeenCalled();
  });
  it("rejects unsupported receipt states rather than stealing or resetting them", async () => {
    const f = await fixture(), input = await request(f), ref = f.db.doc(operationReceiptPath(f.customer, input.operationId)), before = await finance(f);
    for (const status of ["processing", "failed", "completed", "interrupted"]) {
      await ref.update({ status });
      await expect(createBooking(f.customer, input)).rejects.toMatchObject({ code: "OPERATION_INTENT_CONFLICT" });
      expect((await ref.get()).data()?.status).toBe(status);
      expect(await finance(f)).toEqual(before);
    }
  });
  it("concurrent cancellation retries enqueue once and restore exactly one session", async () => {
    const f = await fixture(), input = await request(f), made = await createBooking(f.customer, input);
    const cancel = { bookingId: made.bookingId, operationId: await issueOperation(f.customer, "booking.cancel", { bookingId: made.bookingId }) };
    vi.spyOn(recovery, "tryRecoverWaitlistSlot").mockResolvedValue(undefined);
    const results = await Promise.all([cancelCustomerBooking(f.customer, cancel), cancelCustomerBooking(f.customer, cancel)]);
    expect(results.map(r => r.creditOutcome)).toEqual(["released", "released"]);
    const state = await finance(f); expect(state.count).toBe(0); expect(state.subscription).toMatchObject({ availableCredits: 8, reservedCredits: 0 });
    expect(state.ledger.filter(l => l.action === "release")).toHaveLength(1);
    expect((await f.taskRef.get()).data()).toMatchObject({ generation: 1, state: "pending" });
  });
  it("does not manufacture cancellation completion from an occupied ledger with an unresolved Booking", async () => {
    const f = await fixture(), input = await request(f), made = await createBooking(f.customer, input);
    const cancel = { bookingId: made.bookingId, operationId: await issueOperation(f.customer, "booking.cancel", { bookingId: made.bookingId }) };
    const ref = f.db.doc(`${f.root}/subscriptions/customer/ledger/cancellation-${cancel.operationId}`);
    const historical = { action: "release", referenceId: "different-booking", slotId: otherSlot, actorUid: "someone-else", amount: 1 };
    await ref.set(historical); const before = await finance(f);
    await expect(cancelCustomerBooking(f.customer, cancel)).rejects.toMatchObject({ code: "OPERATION_INTENT_CONFLICT" });
    expect(await finance(f)).toEqual(before); expect((await ref.get()).data()).toEqual(historical);
    expect((await f.db.doc(operationReceiptPath(f.customer, cancel.operationId)).get()).data()?.status).toBe("issued");
    expect((await f.taskRef.get()).exists).toBe(false);
  });
  it("blocks a paused old worker before a promotion after a replacement takes ownership", async () => {
    const f = await fixture(); await queued(f);
    const actual = waitlist.promoteOneWaitlistEntry;
    let replaced = false;
    vi.spyOn(waitlist, "promoteOneWaitlistEntry").mockImplementation(async (...args) => {
      if (!replaced && args[0] === f.studioId) {
        replaced = true;
        await f.taskRef.update({ leaseToken: "replacement-owner", dueAt: Timestamp.fromMillis(Date.now()+120000) });
        const before = await finance(f, "waiting");
        await expect(actual(...args)).rejects.toMatchObject({ code: "WAITLIST_RECOVERY_LEASE_LOST" });
        expect(await finance(f, "waiting")).toEqual(before);
      }
      return actual(...args);
    });
    await recovery.tryRecoverWaitlistSlot(f.studioId, slotId);
    expect((await f.taskRef.get()).data()).toMatchObject({ leaseToken: "replacement-owner", state: "processing", generation: 1 });
    expect((await finance(f, "waiting")).ledger).toHaveLength(0);
  });
  it("blocks an old generation and lets a new owner finish one promotion", async () => {
    const f = await fixture(); await queued(f);
    const actual = waitlist.promoteOneWaitlistEntry; let replaced = false;
    vi.spyOn(waitlist, "promoteOneWaitlistEntry").mockImplementation(async (...args) => {
      if (!replaced && args[0] === f.studioId) {
        replaced = true;
        await f.db.runTransaction(async tx => { fences.enqueueWaitlistRecovery(tx, f.studioId, slotId, "staff"); });
      }
      return actual(...args);
    });
    await recovery.tryRecoverWaitlistSlot(f.studioId, slotId);
    expect((await f.taskRef.get()).data()).toMatchObject({ state: "pending", generation: 2 });
    expect((await finance(f, "waiting")).ledger).toHaveLength(0);
    await recovery.tryRecoverWaitlistSlot(f.studioId, slotId);
    expect((await f.taskRef.get()).data()).toMatchObject({ state: "complete", generation: 2 });
    expect((await finance(f, "waiting")).ledger).toHaveLength(1);
  });
  it("rejects an expired lease and a task reference for another Slot without effects", async () => {
    const f = await fixture(); await queued(f);
    const lease = { ref: f.taskRef, token: "expired", generation: 1 };
    await f.taskRef.update({ state: "processing", leaseToken: lease.token, dueAt: Timestamp.fromMillis(Date.now()-1) });
    const before = await finance(f, "waiting");
    await expect(waitlist.promoteOneWaitlistEntry(f.studioId, slotId, "system:waitlist", lease)).rejects.toMatchObject({ code: "WAITLIST_RECOVERY_LEASE_LOST" });
    await expect(waitlist.promoteOneWaitlistEntry(f.studioId, otherSlot, "system:waitlist", lease)).rejects.toMatchObject({ code: "WAITLIST_RECOVERY_LEASE_LOST" });
    expect(await finance(f, "waiting")).toEqual(before);
  });
  it("rechecks expiry after domain reads and before any queue or accounting writes", async () => {
    const f = await fixture(); await queued(f);
    const until = Date.now()+120000, lease = { ref: f.taskRef, token: "expires-during-read", generation: 1 };
    await f.taskRef.update({ state: "processing", leaseToken: lease.token, dueAt: Timestamp.fromMillis(until) });
    const before = await finance(f, "waiting"), actual = fences.readWaitlistRecoveryLease;
    vi.spyOn(fences, "readWaitlistRecoveryLease").mockImplementation(async (...args) => {
      const check = await actual(...args);
      return () => { vi.spyOn(Date, "now").mockReturnValue(until); check(); };
    });
    await expect(waitlist.promoteOneWaitlistEntry(f.studioId, slotId, "system:waitlist", lease)).rejects.toMatchObject({ code: "WAITLIST_RECOVERY_LEASE_LOST" });
    expect(await finance(f, "waiting")).toEqual(before);
  });
  it("rechecks worker ownership on an SDK retry and rolls back the abandoned financial attempt", async () => {
    const f = await fixture(); await queued(f);
    const lease = { ref: f.taskRef, token: "old", generation: 1 };
    await f.taskRef.update({ state: "processing", leaseToken: lease.token, dueAt: Timestamp.fromMillis(Date.now()+120000) });
    const before = await finance(f, "waiting");
    const attempts = abortOnce(f.db, async () => { await f.taskRef.update({ leaseToken: "new-owner" }); });
    await expect(waitlist.promoteOneWaitlistEntry(f.studioId, slotId, "system:waitlist", lease)).rejects.toMatchObject({ code: "WAITLIST_RECOVERY_LEASE_LOST" });
    expect(attempts()).toBe(2); expect(await finance(f, "waiting")).toEqual(before);
    expect((await f.taskRef.get()).data()?.leaseToken).toBe("new-owner");
  });
  it("recovers a post-promotion/pre-settlement interruption without another reservation", async () => {
    const f = await fixture(); await queued(f);
    const actual = waitlist.promoteOneWaitlistEntry; let interrupted = false;
    vi.spyOn(waitlist, "promoteOneWaitlistEntry").mockImplementation(async (...args) => {
      const result = await actual(...args);
      if (!interrupted && result.promoted) {
        interrupted = true;
        await f.taskRef.update({ leaseToken: "interrupted-owner", dueAt: Timestamp.fromMillis(Date.now()-1) });
        throw new Error("Injected interruption after financial commit");
      }
      return result;
    });
    await recovery.tryRecoverWaitlistSlot(f.studioId, slotId);
    const before = await finance(f, "waiting"); expect(before.ledger).toHaveLength(1);
    await recovery.tryRecoverWaitlistSlot(f.studioId, slotId);
    expect((await f.taskRef.get()).data()?.state).toBe("complete"); expect(await finance(f, "waiting")).toEqual(before);
  });
  it("does not acknowledge or back off a lease that expired before settlement", async () => {
    const f = await fixture(); await queued(f);
    const actual = waitlist.promoteOneWaitlistEntry;
    vi.spyOn(waitlist, "promoteOneWaitlistEntry").mockImplementation(async (...args) => {
      const result = await actual(...args);
      const task = (await f.taskRef.get()).data()!;
      vi.spyOn(Date, "now").mockReturnValue(task.dueAt.toMillis());
      return result;
    });
    await recovery.tryRecoverWaitlistSlot(f.studioId, slotId);
    expect((await f.taskRef.get()).data()).toMatchObject({ state: "processing", generation: 1 });
    expect((await finance(f, "waiting")).ledger).toHaveLength(1);
  });
  it("does not claim malformed task generations or mutate their financial context", async () => {
    const f = await fixture(); await queued(f);
    await f.taskRef.update({ generation: 0 });
    const before = await finance(f, "waiting");
    await recovery.tryRecoverWaitlistSlot(f.studioId, slotId);
    expect((await f.taskRef.get()).data()).toMatchObject({ generation: 0, state: "pending" });
    expect(await finance(f, "waiting")).toEqual(before);
  });
  it("adopts a provable legacy receipt once under concurrent recovery without replaying finance", async () => {
    const f = await fixture(), input = await request(f); await createBooking(f.customer, input);
    const before = await finance(f), ref = f.db.doc(operationReceiptPath(f.customer, input.operationId));
    // Local fixture models a pre-receipt Booking with complete immutable proof.
    await ref.delete();
    const results = await Promise.all([createBooking(f.customer, input), createBooking(f.customer, input)]);
    expect(results[0]).toEqual(results[1]); expect(results[0].idempotent).toBe(true);
    expect((await ref.get()).data()).toMatchObject({ status: "committed", provenance: "verified_legacy" });
    expect(await finance(f)).toEqual(before);
  });
  it("does not retain opened-Slot follow-up state from an aborted cancellation attempt", async () => {
    const f = await fixture(), input = await request(f), made = await createBooking(f.customer, input);
    const move = { bookingId: made.bookingId, targetSlotId: otherSlot, operationId: await issueOperation(f.customer, "booking.reschedule", { bookingId: made.bookingId, targetSlotId: otherSlot }) };
    const cancel = { subscriptionId: "customer", mode: "immediate", reason: "Staff cancellation", operationId: await issueOperation(f.staff, "subscription.cancel", { subscriptionId: "customer", mode: "immediate", reason: "Staff cancellation" }) };
    const nudge = vi.spyOn(recovery, "tryRecoverWaitlistSlot").mockResolvedValue(undefined), original = f.db.runTransaction.bind(f.db);
    let attempts = 0;
    const spy = vi.spyOn(f.db, "runTransaction").mockImplementation(<T>(work: Work<T>, options?: Parameters<Firestore["runTransaction"]>[1]) => original(async tx => {
      attempts++;
      if (attempts === 2) {
        spy.mockRestore();
        await rescheduleCustomerBooking(f.customer, move);
        nudge.mockClear();
      }
      const result = await work(tx);
      if (attempts === 1) throw Object.assign(new Error("Injected cancellation abort"), { code: 10 });
      return result;
    }, options));
    await cancelSubscription(f.staff, cancel);
    expect(attempts).toBe(2);
    expect(nudge.mock.calls).toEqual([[f.studioId, otherSlot]]);
    expect((await finance(f)).subscription).toMatchObject({ availableCredits: 0, reservedCredits: 0, status: "inactive" });
    expect((await finance(f)).ledger.filter(l => l.action === "release")).toHaveLength(1);
    // Also close the second test task so no global worker scan sees abandoned work.
    await f.db.doc(`${f.root}/waitlistRecovery/${otherSlot}`).update({ state: "complete" });
  });
  const closedRpc = () => Object.assign(new Error("3 INVALID_ARGUMENT: Transaction is invalid or closed."), {code:3,details:"Transaction is invalid or closed."});
  it("starts a fresh receipt transaction after a closed pre-commit attempt with one financial effect", async () => {
    const f=await fixture(),input=await request(f),original=f.db.runTransaction.bind(f.db);
    let starts=0;
    vi.spyOn(f.db,"runTransaction").mockImplementation(<T>(work:Work<T>,options?:Parameters<Firestore["runTransaction"]>[1])=>{
      starts++;
      return original(async tx=>{const result=await work(tx);if(starts===1)throw closedRpc();return result;},options);
    });
    const result=await createBooking(f.customer,input);
    expect(starts).toBe(2);
    const state=await finance(f);
    expect(state.ledger).toHaveLength(1);expect(state.bookings).toHaveLength(1);expect(state.count).toBe(1);
    expect(state.subscription).toMatchObject({availableCredits:7,reservedCredits:1});
    expect((await f.db.doc(operationReceiptPath(f.customer,input.operationId)).get()).data()).toMatchObject({status:"committed",operationId:input.operationId,result:{bookingId:result.bookingId}});
  });
  it("recovers a closed post-commit response by replaying the receipt without another reservation", async () => {
    const f=await fixture(),input=await request(f),original=f.db.runTransaction.bind(f.db);
    let starts=0;
    vi.spyOn(f.db,"runTransaction").mockImplementation(async <T>(work:Work<T>,options?:Parameters<Firestore["runTransaction"]>[1])=>{
      starts++;const result=await original(work,options);if(starts===1)throw closedRpc();return result;
    });
    expect(await createBooking(f.customer,input)).toMatchObject({idempotent:true});expect(starts).toBe(2);
    const state=await finance(f);expect(state.ledger).toHaveLength(1);expect(state.bookings).toHaveLength(1);
    expect(state.subscription).toMatchObject({availableCredits:7,reservedCredits:1});
  });
  it("revalidates original funding on a fresh transaction instead of silently changing intent", async () => {
    const f=await fixture(),input=await request(f),before=await finance(f),original=f.db.runTransaction.bind(f.db);
    let starts=0;
    vi.spyOn(f.db,"runTransaction").mockImplementation(async <T>(work:Work<T>,options?:Parameters<Firestore["runTransaction"]>[1])=>{
      starts++;
      if(starts===2)await f.db.doc(`${f.root}/members/customer`).update({activeSubscriptionId:"waiting"});
      return original(async tx=>{const result=await work(tx);if(starts===1)throw closedRpc();return result;},options);
    });
    await expect(createBooking(f.customer,input)).rejects.toMatchObject({code:"OPERATION_INTENT_CONFLICT"});
    expect(starts).toBe(2);expect(await finance(f)).toEqual(before);
    expect((await f.db.doc(operationReceiptPath(f.customer,input.operationId)).get()).data()?.status).toBe("issued");
  });
  it("bounds persistent closed-transaction recovery without committing any staged finance", async () => {
    const f=await fixture(),input=await request(f),before=await finance(f),original=f.db.runTransaction.bind(f.db);
    let starts=0;
    vi.spyOn(f.db,"runTransaction").mockImplementation(<T>(work:Work<T>,options?:Parameters<Firestore["runTransaction"]>[1])=>{
      starts++;return original(async tx=>{await work(tx);throw closedRpc();},options);
    });
    await expect(createBooking(f.customer,input)).rejects.toMatchObject({code:3});
    expect(starts).toBe(3);expect(await finance(f)).toEqual(before);
    expect((await f.db.doc(operationReceiptPath(f.customer,input.operationId)).get()).data()?.status).toBe("issued");
  });
});
