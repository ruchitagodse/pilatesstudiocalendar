import { randomUUID } from "node:crypto";
import { initializeApp, deleteApp, type App } from "firebase-admin/app";
import { getFirestore, FieldValue, Timestamp } from "firebase-admin/firestore";
import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import { startCommercialMigration, stepCommercialMigration, getCommercialMigrationStatus, restartCommercialMigration, cancelCommercialMigration } from "../scripts/lib/commercial-migration.mjs";
import { runMigrationCommand } from "../scripts/reconcile-commercial-usage.mjs";
import { commercialSnapshot } from "../lib/commercial-logic";
import type { Principal } from "../lib/auth/server";
import { createBooking, cancelCustomerBooking, rescheduleCustomerBooking } from "./issued-operation-fixtures";
import { updateTeamMembership } from "../lib/team";
import { getOwnerUsage } from "../lib/owner-usage";
import { readCommercialUsageGuard, stageCommercialUsageGuard } from "../lib/commercial-usage-guard.mjs";

const enabled = /^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? "");
const environment = { ...process.env, FIREBASE_PROJECT_ID: "demo-studioflow" };
describe.skipIf(!enabled)("resumable commercial migration (local demo only)", () => {
  let app: App;
  beforeAll(() => { app = initializeApp({ projectId: "demo-studioflow" }); });
  afterAll(async () => { await deleteApp(app); });
  async function fixture() {
    const db = getFirestore(app), studioId = `migration-${randomUUID()}`, root = db.doc(`studios/${studioId}`), actorUid = `operator-${randomUUID()}`;
    const input = { studioId, actorUid, runId: randomUUID(), reason: "Reviewed local migration evidence", confirmWriters: true };
    await db.doc(`platformAdmins/${actorUid}`).set({ status: "active" });
    const commercial = commercialSnapshot(null);
    await root.set({ status: "active", timezone: "Asia/Kolkata", commercial, bookingUsageState: { schemaVersion: 1, coverage: "pending_migration" } });
    await root.collection("members").doc("owner").set({ status: "active", roles: ["owner"] });
    await root.collection("members").doc("customer").set({ status: "active", roles: ["customer"], activeSubscriptionId: "sub" });
    await db.doc("userMemberships/customer").set({ status: "active", studioId, roles: ["customer"] });
    await root.collection("subscriptions").doc("sub").set({ status: "active", customerUid: "customer", availableCredits: 10, reservedCredits: 0, endsAt: Timestamp.fromMillis(Date.now() + 90 * 86400000) });
    const slots = [randomUUID(), randomUUID()];
    for (const slot of slots) await root.collection("slots").doc(slot).set({ status: "published", capacity: 20, confirmedBookingCount: 0, timezone: "Asia/Kolkata", startsAt: Timestamp.fromMillis(Date.now() + 5 * 86400000), endsAt: Timestamp.fromMillis(Date.now() + 5 * 86400000 + 3600000) });
    const owner: Principal = { uid: "owner", studioId, roles: ["owner"], superAdmin: false, email: null, workspace: "/studio" };
    const customer: Principal = { ...owner, uid: "customer", roles: ["customer"], workspace: "/customer" };
    return { db, root, input, commercial, owner, customer, slots };
  }
  type Fixture = Awaited<ReturnType<typeof fixture>>;
  const status = (f: Fixture) => getCommercialMigrationStatus(f.db, f.input, environment);
  const step = (f: Fixture) => stepCommercialMigration(f.db, f.input, environment);
  const start = (f: Fixture) => startCommercialMigration(f.db, f.input, environment);
  async function finish(f: Fixture, maximum = 150) {
    for (let index = 0; index < maximum; index++) {
      const result = await step(f);
      if (["ready_for_review", "needs_review"].includes(result.state)) return status(f);
    }
    throw new Error("Migration did not finish within its bounded fixture budget");
  }
  async function legacy(f: Fixture, bookingId = "a-root", outcome = "confirmed") {
    const confirmedAt = Timestamp.fromDate(new Date("2025-01-31T20:00:00Z"));
    await f.root.collection("bookings").doc(bookingId).set({ status: outcome, customerUid: "customer", subscriptionId: "sub", reservationLedgerId: `reservation-${bookingId}`, slotId: f.slots[0], timezone: "Asia/Kolkata", confirmedAt });
    await f.root.collection("subscriptions").doc("sub").collection("ledger").doc(`reservation-${bookingId}`).set({ action: "reservation", amount: -1, referenceId: bookingId, customerUid: "customer", subscriptionId: "sub", studioId: f.root.id, slotId: f.slots[0] });
  }
  async function financialSnapshot(f: Fixture) {
    const sub = f.root.collection("subscriptions").doc("sub");
    return { subscription: (await sub.get()).data(), ledger: (await sub.collection("ledger").get()).docs.map(doc => ({ id: doc.id, ...doc.data() })), slots: (await f.root.collection("slots").get()).docs.map(doc => ({ id: doc.id, ...doc.data() })) };
  }
  async function stripTracking(f: Fixture) {
    const batch = f.db.batch();
    for (const doc of (await f.root.collection("bookings").get()).docs) batch.update(doc.ref, { commercialAttribution: FieldValue.delete(), commercialContribution: FieldValue.delete() });
    for (const doc of (await f.root.collection("bookingUsage").get()).docs) batch.delete(doc.ref);
    batch.update(f.root, { "bookingUsageState.coverage": "pending_migration" });
    await batch.commit();
  }
  it("resumes checkpoints, meters each lineage once, repairs drift and preserves all financial records", async () => {
    const f = await fixture();
    await legacy(f); await legacy(f, "b-attended", "attended"); await legacy(f, "c-no-show", "no-show");
    for (const outcome of ["cancelled-free", "cancelled-late", "voided"]) await legacy(f, `d-${outcome}`, outcome);
    await f.root.collection("bookingUsage").doc("2025-02").set({ schemaVersion: 1, activeBookings: 99, revision: 4 });
    await f.root.collection("bookingUsage").doc("2024-01").set({ schemaVersion: 1, activeBookings: 7, revision: 2 });
    const before = await financialSnapshot(f);
    expect(await start(f)).toEqual({ state: "backfill", resumed: false });
    await step(f);
    const checkpoint = (await status(f)).cursor;
    expect(checkpoint).toBe("a-root");
    expect(await start(f)).toMatchObject({ resumed: true });
    expect((await status(f)).cursor).toBe(checkpoint);
    const result = await finish(f);
    expect(result).toMatchObject({ state: "ready_for_review", readyForReview: true, backfilledRoots: 6, enforcementEnabled: false, productionApplyEnabled: false, coveragePublicationEnabled: false });
    expect((await f.root.collection("bookingUsage").doc("2025-02").get()).data()?.activeBookings).toBe(3);
    expect((await f.root.collection("bookingUsage").doc("2024-01").get()).data()?.activeBookings).toBe(0);
    expect(await financialSnapshot(f)).toEqual(before);
    expect((await f.root.get()).data()).toMatchObject({ commercial: f.commercial, bookingUsageState: { coverage: "pending_migration" } });
    expect((await getOwnerUsage(f.owner)).activeBookings).toBeNull();
    await restartCommercialMigration(f.db, f.input, environment); await finish(f);
    expect((await status(f)).backfilledRoots).toBe(6);
    expect((await f.root.collection("bookingUsage").doc("2025-02").get()).data()?.activeBookings).toBe(3);
  }, 60000);
  it("serializes a historical backfill with a real live cancellation without double release", async () => {
    const f = await fixture(), booking = await createBooking(f.customer, { slotId: f.slots[0], operationId: randomUUID() });
    await stripTracking(f); await start(f);
    await Promise.all([step(f), cancelCustomerBooking(f.customer, { bookingId: booking.bookingId, operationId: randomUUID() })]);
    expect(await finish(f)).toMatchObject({ readyForReview: true });
    const rows = await f.root.collection("bookingUsage").get();
    expect(rows.docs.every(doc => doc.data().activeBookings === 0)).toBe(true);
    expect((await f.root.collection("subscriptions").doc("sub").get()).data()?.availableCredits).toBe(10);
  }, 30000);
  it("backfills an existing MOVE once and remains compatible with a later live MOVE and cancellation", async () => {
    const f = await fixture(), original = await createBooking(f.customer, { slotId: f.slots[0], operationId: randomUUID() });
    const moved = await rescheduleCustomerBooking(f.customer, { bookingId: original.bookingId, targetSlotId: f.slots[1], operationId: randomUUID() });
    await stripTracking(f); await start(f); expect(await finish(f)).toMatchObject({ backfilledRoots: 1, readyForReview: true });
    const again = await rescheduleCustomerBooking(f.customer, { bookingId: moved.bookingId, targetSlotId: f.slots[0], operationId: randomUUID() });
    expect((await status(f)).readyForReview).toBe(false);
    await cancelCustomerBooking(f.customer, { bookingId: again.bookingId, operationId: randomUUID() });
    expect(await finish(f)).toMatchObject({ readyForReview: true, cycle: 2 });
    expect((await f.root.collection("bookingUsage").get()).docs.every(doc => doc.data().activeBookings === 0)).toBe(true);
  }, 30000);
  it("restarts a stale verification pass on an SDK retry instead of overwriting a new booking", async () => {
    const f = await fixture(); await legacy(f); await start(f);
    while ((await status(f)).state !== "reconcile_expected") await step(f);
    const original = f.db.runTransaction.bind(f.db); let attempts = 0;
    let firstAttempt!: () => void, releaseRetry!: () => void;
    const reached = new Promise<void>(resolve => { firstAttempt = resolve; });
    const changed = new Promise<void>(resolve => { releaseRetry = resolve; });
    const spy = vi.spyOn(f.db, "runTransaction").mockImplementation((work, options) => original(async tx => {
      attempts++;
      if (attempts > 1) await changed;
      const result = await work(tx);
      if (attempts === 1) { firstAttempt(); throw Object.assign(new Error("Injected ABORTED"), { code: 10 }); }
      return result;
    }, options));
    const pending = step(f);
    await reached;
    spy.mockRestore();
    // The abandoned attempt's writes roll back; the next callback must see
    // this committed live booking before it can repair a monthly counter.
    try { await createBooking(f.customer, { slotId: f.slots[1], operationId: randomUUID() }); }
    finally { releaseRetry(); }
    expect(await pending).toMatchObject({ state: "backfill", stale: true });
    expect(attempts).toBeGreaterThanOrEqual(2);
    expect(await finish(f)).toMatchObject({ readyForReview: true, cycle: 2 });
    expect((await f.root.collection("bookingUsage").get()).docs.reduce((sum, doc) => sum + doc.data().activeBookings, 0)).toBe(2);
  }, 30000);
  it("does not publish or reconcile partial totals when funding, attribution or lineage is ambiguous", async () => {
    const f = await fixture(); await legacy(f); await legacy(f, "z-invalid");
    await f.root.collection("bookings").doc("z-invalid").update({ timezone: "Invalid/Zone" });
    await start(f); const result = await finish(f);
    expect(result).toMatchObject({ state: "needs_review", readyForReview: false, coverage: "pending_migration" });
    expect(result.exceptions.length).toBeGreaterThan(0);
    const counter = (await f.root.collection("bookingUsage").doc("2025-02").get()).data();
    await f.root.collection("bookings").doc("z-invalid").update({ timezone: "Asia/Kolkata" });
    await restartCommercialMigration(f.db, f.input, environment);
    expect(await finish(f)).toMatchObject({ readyForReview: true });
    expect((await f.root.collection("bookingUsage").doc("2025-02").get()).data()?.activeBookings).toBe(2);
    expect(counter?.activeBookings).toBe(1); // Partial tracked data was retained, never exposed as a full total.
    const evidence = await f.root.collection("commercialMigrations").doc(`run-${f.input.runId}`).collection("exceptions").get();
    expect(evidence.docs.some(doc => doc.data().status === "resolved")).toBe(true);
  }, 30000);
  it("repairs membership counters from complete aggregates and fences a concurrent role change", async () => {
    const f = await fixture(), batch = f.db.batch();
    for (let index = 0; index < 205; index++) batch.set(f.root.collection("members").doc(`extra-${String(index).padStart(3, "0")}`), { status: "active", roles: ["customer", "trainer"] });
    batch.set(f.root.collection("usage").doc("current"), { schemaVersion: 1, membershipState: "ready", activeCustomers: 99, activeTrainers: 99, revision: 5 });
    await batch.commit(); await start(f); await step(f); // Empty booking page -> memberships.
    await step(f);
    expect((await f.root.collection("usage").doc("current").get()).data()).toMatchObject({ activeCustomers: 206, activeTrainers: 205 });
    await Promise.all([step(f), updateTeamMembership(f.owner, { uid: "customer", action: "deactivate", reason: "Reviewed local membership change" })]);
    expect((await f.root.collection("usage").doc("current").get()).data()).toMatchObject({ activeCustomers: 205, activeTrainers: 205 });
  }, 30000);
  it("rejects revoked actors, competing runs, changed intent and already enforced studios", async () => {
    const f = await fixture();
    await expect(startCommercialMigration(f.db, { ...f.input, actorUid: "owner" }, environment)).rejects.toThrow("FORBIDDEN_SUPER_ADMIN");
    await start(f);
    await expect(startCommercialMigration(f.db, { ...f.input, runId: randomUUID() }, environment)).rejects.toThrow("MIGRATION_ANOTHER_RUN_ACTIVE");
    await expect(startCommercialMigration(f.db, { ...f.input, reason: "Changed approved local intent" }, environment)).rejects.toThrow("MIGRATION_RUN_CONFLICT");
    await f.db.doc(`platformAdmins/${f.input.actorUid}`).update({ status: "inactive" });
    await expect(step(f)).rejects.toThrow("FORBIDDEN_SUPER_ADMIN");
    await f.db.doc(`platformAdmins/${f.input.actorUid}`).update({ status: "active" });
    await f.root.update({ "commercial.enforcementEnabled": true });
    await expect(step(f)).rejects.toThrow("MIGRATION_REQUIRES_DISABLED_ENFORCEMENT");
    expect((await f.root.get()).data()?.commercial.enforcementEnabled).toBe(true); // Refuse rather than silently changing an enforced studio.
  });
  it("retains counters on cancellation and supports idempotent cancellation replay", async () => {
    const f = await fixture(); await legacy(f); await start(f); await step(f);
    const before = (await f.root.collection("bookingUsage").doc("2025-02").get()).data();
    await cancelCommercialMigration(f.db, f.input, environment);
    expect(await cancelCommercialMigration(f.db, f.input, environment)).toMatchObject({ state: "cancelled", countersPreserved: true });
    expect((await f.root.collection("bookingUsage").doc("2025-02").get()).data()).toEqual(before);
    expect((await f.root.get()).data()?.bookingUsageState.coverage).toBe("pending_migration");
    await expect(step(f)).rejects.toThrow("MIGRATION_RUN_NOT_ACTIVE");
  });
  it("rolls back a lost pre-commit attempt and resumes after a lost post-commit response", async () => {
    const f = await fixture(); await legacy(f); await start(f);
    const original = f.db.runTransaction.bind(f.db);
    const before = vi.spyOn(f.db, "runTransaction").mockImplementation((work, options) => original(async tx => { await work(tx); throw new Error("Interrupted before commit"); }, options));
    await expect(step(f)).rejects.toThrow("Interrupted before commit"); before.mockRestore();
    expect((await f.root.collection("bookings").doc("a-root").get()).data()?.commercialContribution).toBeUndefined();
    const after = vi.spyOn(f.db, "runTransaction").mockImplementation(async (work, options) => { await original(work, options); throw new Error("Response lost after commit"); });
    await expect(step(f)).rejects.toThrow("Response lost after commit"); after.mockRestore();
    expect((await status(f)).cursor).toBe("a-root");
    expect(await finish(f)).toMatchObject({ backfilledRoots: 1, readyForReview: true });
    expect((await f.root.collection("bookingUsage").doc("2025-02").get()).data()?.activeBookings).toBe(1);
  }, 30000);
  it("runs the guarded CLI against one explicit local studio and returns before deleting its SDK app", async () => {
    const f = await fixture(); await legacy(f);
    const args = ["--emulator-only", "--project=demo-studioflow", `--studio=${f.root.id}`, `--run=${f.input.runId}`, `--actor=${f.input.actorUid}`, "--command=start", "--confirm-writers", `--reason=${f.input.reason}`];
    expect(await runMigrationCommand(args, environment)).toMatchObject({ state: "backfill", studioId: f.root.id });
    expect(await runMigrationCommand(args.filter(value => !value.startsWith("--command=")).concat("--command=step", "--steps=1"), environment)).toMatchObject({ cursor: "a-root" });
  });
  it("shares one monotonic guard across retry-safe live writer contexts", async () => {
    const f = await fixture();
    await f.db.runTransaction(async tx => {
      const a = await readCommercialUsageGuard(tx, f.db, f.root.id), b = await readCommercialUsageGuard(tx, f.db, f.root.id);
      stageCommercialUsageGuard(tx, a, "bookings"); stageCommercialUsageGuard(tx, a, "bookings"); stageCommercialUsageGuard(tx, b, "memberships");
    });
    expect((await f.root.collection("usage").doc("migrationGuard").get()).data()).toMatchObject({ schemaVersion: 1, bookingRevision: 1, membershipRevision: 1 });
  });
  it("serializes concurrent resumptions and isolates identical run IDs in different studios", async () => {
    const f = await fixture(), other = await fixture();
    await legacy(f); await legacy(f, "b-root"); await legacy(other);
    other.input.runId = f.input.runId;
    await Promise.all([start(f), start(other)]);
    await Promise.all([step(f), step(f)]);
    expect((await status(f)).processedBookings).toBe(2);
    expect((await status(other)).processedBookings).toBe(0);
    expect((await f.root.collection("bookingUsage").doc("2025-02").get()).data()?.activeBookings).toBe(2);
    expect((await other.root.collection("bookingUsage").get()).empty).toBe(true);
    await expect(getCommercialMigrationStatus(f.db, { ...f.input, studioId: other.root.id, runId: "absent-run" }, environment)).rejects.toThrow("MIGRATION_RUN_NOT_FOUND");
  });
  it("preserves pending coverage when an existing complete baseline has missing contribution evidence", async () => {
    const f = await fixture(); await legacy(f);
    await f.root.update({ "bookingUsageState.coverage": "complete" });
    await f.root.collection("bookingUsage").doc("2025-02").set({ schemaVersion: 1, activeBookings: 1, revision: 1 });
    await start(f);
    const result = await finish(f);
    expect(result).toMatchObject({ state: "needs_review", readyForReview: false });
    expect(result.exceptions.some((row: { code: string }) => row.code === "MISSING_CONTRIBUTION_EVIDENCE")).toBe(true);
    expect((await f.root.collection("bookings").doc("a-root").get()).data()?.commercialContribution).toBeUndefined();
    expect((await f.root.collection("bookingUsage").doc("2025-02").get()).data()?.activeBookings).toBe(1);
  });
  it("records malformed markers and unsupported month keys without losing checkpoints or evidence", async () => {
    const f = await fixture(), bad = await fixture();
    await legacy(f); await f.root.collection("bookings").doc("a-root").update({ commercialContribution: null });
    await start(f); expect(await finish(f)).toMatchObject({ state: "needs_review" });
    await start(bad);
    await bad.root.collection("bookingUsage").doc(".invalid-month").set({ schemaVersion: 1, activeBookings: 7, revision: 1 });
    const result = await finish(bad);
    expect(result).toMatchObject({ state: "needs_review", readyForReview: false });
    expect(result.exceptions.some((row: { code: string }) => row.code === "MIGRATION_MONTH_ID_INVALID")).toBe(true);
    expect((await bad.root.collection("bookingUsage").doc(".invalid-month").get()).data()?.activeBookings).toBe(7);
  });
  it("repairs malformed numeric snapshots only from a complete verified marker baseline", async () => {
    const f = await fixture(), booking = await createBooking(f.customer, { slotId: f.slots[0], operationId: randomUUID() });
    const month = (await f.root.collection("bookings").doc(booking.bookingId).get()).data()!.commercialAttribution.confirmationMonth;
    await f.root.collection("bookingUsage").doc(month).update({ activeBookings: -1, revision: 0 });
    await f.root.collection("usage").doc("current").set({ schemaVersion: 1, membershipState: "broken", activeCustomers: -1, activeTrainers: 99, revision: 0 });
    await f.root.collection("members").doc("customer").update({ commercialContribution: { schemaVersion: 1, customer: false, trainer: true } });
    await start(f); expect(await finish(f)).toMatchObject({ readyForReview: true });
    expect((await f.root.collection("bookingUsage").doc(month).get()).data()).toMatchObject({ activeBookings: 1, revision: 1 });
    expect((await f.root.collection("usage").doc("current").get()).data()).toMatchObject({ activeCustomers: 1, activeTrainers: 0, membershipState: "ready" });
    expect((await f.root.collection("members").doc("customer").get()).data()?.commercialContribution).toEqual({ schemaVersion: 1, customer: true, trainer: false });
  });
  it("marks a completed review stale when membership changes and refuses a corrupt guard", async () => {
    const f = await fixture(); await start(f); expect(await finish(f)).toMatchObject({ readyForReview: true });
    await updateTeamMembership(f.owner, { uid: "customer", action: "update", roles: ["customer", "trainer"], displayName: "Dual role", reason: "Reviewed local dual role" });
    expect((await status(f)).readyForReview).toBe(false);
    expect(await step(f)).toMatchObject({ state: "backfill", stale: true });
    expect(await finish(f)).toMatchObject({ readyForReview: true });
    await f.root.collection("usage").doc("migrationGuard").update({ bookingRevision: -1 });
    await expect(step(f)).rejects.toThrow("COMMERCIAL_MIGRATION_GUARD_INVALID");
    await expect(cancelCommercialMigration(f.db, f.input, environment)).rejects.toThrow("COMMERCIAL_MIGRATION_GUARD_INVALID");
  });
  it("retains foreign funding and orphan lineage as review exceptions instead of adopting them", async () => {
    const f = await fixture(); await legacy(f, "root-one"); await legacy(f, "root-two");
    await f.root.collection("subscriptions").doc("sub").collection("ledger").doc("reservation-root-one").update({ studioId: "foreign-studio" });
    await f.root.collection("bookings").doc("root-two").update({ rescheduledFromBookingId: "missing-parent" });
    await start(f); const result = await finish(f);
    expect(result).toMatchObject({ state: "needs_review", backfilledRoots: 0 });
    expect(result.exceptions).toHaveLength(2);
    expect((await f.root.collection("bookingUsage").get()).empty).toBe(true);
  });
  it("keeps unusually long booking IDs resumable and requires review for an excessive lineage", async () => {
    const f = await fixture(); await legacy(f, `root-${"x".repeat(160)}`);
    await start(f); expect(await finish(f)).toMatchObject({ readyForReview: true, backfilledRoots: 1 });
    const big = await fixture(), batch = big.db.batch();
    await legacy(big);
    for (let index = 0; index < 128; index++) batch.set(big.root.collection("bookings").doc(`extra-${index}`), { subscriptionId: "sub", reservationLedgerId: "reservation-a-root", customerUid: "customer", slotId: big.slots[0], status: "confirmed" });
    await batch.commit(); await start(big); await step(big);
    expect((await status(big)).exceptions[0].code).toBe("LINEAGE_REQUIRES_MANUAL_REVIEW");
    expect((await big.root.collection("bookingUsage").get()).empty).toBe(true);
  }, 30000);
});
