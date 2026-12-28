import { randomUUID } from "node:crypto";
import { initializeApp, deleteApp, type App } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Principal } from "../lib/auth/server";
import { createBooking, cancelCustomerBooking, rescheduleCustomerBooking } from "./issued-operation-fixtures";
import { runCommercialDryRun } from "../scripts/migrate-commercial-usage.mjs";
import { commercialSnapshot } from "../lib/commercial-logic";

const host = process.env.FIRESTORE_EMULATOR_HOST ?? "";
const enabled = /^(127\.0\.0\.1|localhost):\d+$/.test(host);
describe.skipIf(!enabled)("Phase 6 commercial rollout verification (local demo only)", () => {
  let app: App;
  beforeAll(() => { app = initializeApp({ projectId: "demo-studioflow" }); });
  afterAll(async () => { if (app) await deleteApp(app); });
  async function fixture() {
    const db = getFirestore(app), studioId = `commercial-rollout-${randomUUID()}`, root = db.doc(`studios/${studioId}`);
    const principal: Principal = { uid: "customer", studioId, roles: ["customer"], workspace: "/customer", superAdmin: false, email: null };
    const commercial = commercialSnapshot(null, { maxCustomers: 0, maxTrainers: 0, maxMonthlyBookings: 0 });
    await root.set({ status: "active", timezone: "Asia/Kolkata", commercial, bookingUsageState: { schemaVersion: 1, coverage: "complete" } });
    await root.collection("members").doc("customer").set({ status: "active", roles: ["customer", "trainer"], activeSubscriptionId: "subscription" });
    await root.collection("subscriptions").doc("subscription").set({ status: "active", customerUid: "customer", availableCredits: 5, reservedCredits: 0, endsAt: Timestamp.fromMillis(Date.now() + 90 * 86400000) });
    const slots = [randomUUID(), randomUUID()];
    for (const slot of slots) await root.collection("slots").doc(slot).set({ status: "published", capacity: 5, confirmedBookingCount: 0, timezone: "UTC", startsAt: Timestamp.fromMillis(Date.now() + 5 * 86400000), endsAt: Timestamp.fromMillis(Date.now() + 5 * 86400000 + 3600000) });
    return { db, root, principal, slots, commercial };
  }
  async function snapshot(root: FirebaseFirestore.DocumentReference) {
    const docs: Record<string, unknown> = {};
    async function walk(ref: FirebaseFirestore.DocumentReference) {
      docs[ref.path] = (await ref.get()).data();
      for (const collection of await ref.listCollections()) for (const doc of (await collection.get()).docs) await walk(doc.ref);
    }
    await walk(root);
    return docs;
  }
  const report = (studioId: string) => runCommercialDryRun(["--dry-run", "--project=demo-studioflow", `--studio=${studioId}`], { ...process.env, FIREBASE_PROJECT_ID: "demo-studioflow" });
  it("reconciles live MOVE/cancellation/rebooking with a repeatable dry run and no mutation", async () => {
    const f = await fixture();
    const original = await createBooking(f.principal, { slotId: f.slots[0], operationId: randomUUID() });
    const moved = await rescheduleCustomerBooking(f.principal, { bookingId: original.bookingId, targetSlotId: f.slots[1], operationId: randomUUID() });
    await cancelCustomerBooking(f.principal, { bookingId: moved.bookingId, operationId: randomUUID() });
    await createBooking(f.principal, { slotId: f.slots[0], operationId: randomUUID() });
    const before = await snapshot(f.root), first = await report(f.root.id), second = await report(f.root.id);
    const counters = await f.root.collection("bookingUsage").get();
    const actual = Object.fromEntries(counters.docs.map(doc => [doc.id, doc.data().activeBookings]));
    expect(first).toMatchObject({ mode: "dry-run", migrationState: "review_required", enforcementEnabled: false, activeCustomers: 1, activeTrainers: 1, monthlyActiveBookings: actual, exceptions: [] });
    expect(second.monthlyActiveBookings).toEqual(first.monthlyActiveBookings);
    expect(first.attributions).toHaveLength(2);
    expect(await snapshot(f.root)).toEqual(before);
    expect((await f.root.get()).data()?.commercial).toEqual(f.commercial);
  });
  it("refuses to publish partial migration results and preserves existing data", async () => {
    const f = await fixture();
    const booked = await createBooking(f.principal, { slotId: f.slots[0], operationId: randomUUID() });
    await f.root.collection("bookings").doc(booked.bookingId).update({ commercialAttribution: { schemaVersion: 1, confirmationMonth: "ambiguous" } });
    const before = await snapshot(f.root), result = await report(f.root.id);
    expect(result).toMatchObject({ migrationState: "pending_migration", enforcementEnabled: false, monthlyActiveBookings: null, attributions: null });
    expect(result.exceptions.length).toBeGreaterThan(0);
    expect(await snapshot(f.root)).toEqual(before);
  });
  it("denies direct browser reads and enforcement writes even with a forged tenant", async () => {
    const f = await fixture();
    const url = `http://${host}/v1/projects/demo-studioflow/databases/(default)/documents/studios/${f.root.id}`;
    expect((await fetch(url)).status).toBe(403);
    const response = await fetch(`${url}?updateMask.fieldPaths=commercial.enforcementEnabled`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fields: { commercial: { mapValue: { fields: { enforcementEnabled: { booleanValue: true } } } } } }) });
    expect(response.status).toBe(403);
    expect((await f.root.get()).data()?.commercial.enforcementEnabled).toBe(false);
  });
});
