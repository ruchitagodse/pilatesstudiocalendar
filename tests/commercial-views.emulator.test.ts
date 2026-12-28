import { randomUUID } from "node:crypto";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Principal } from "../lib/auth/server";
import { commercialSnapshot } from "../lib/commercial-logic";
import { getPlatformStudioCommercial } from "../lib/commercial-views";
import { bookingUsageMonth } from "../lib/booking-usage-logic";

const enabled = /^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? "");
describe.skipIf(!enabled)("Phase 4 per-studio platform reads (local emulator only)", () => {
  let app: App;
  beforeAll(() => { app = initializeApp({ projectId: "demo-studioflow" }); });
  afterAll(async () => { if (app) await deleteApp(app); });
  async function fixture() {
    const db = getFirestore(app), studioId = `commercial-view-${randomUUID()}`, uid = `platform-${randomUUID()}`;
    const principal: Principal = { uid, studioId: null, roles: [], workspace: "/super-admin", superAdmin: true, email: null };
    await db.doc(`platformAdmins/${uid}`).set({ status: "active" });
    const root = db.doc(`studios/${studioId}`);
    await root.set({ name: "Studio view", timezone: "Asia/Kolkata", status: "active", commercial: commercialSnapshot(null), bookingUsageState: { schemaVersion: 1, coverage: "complete" } });
    return { db, studioId, principal, root };
  }
  it("uses complete membership counts beyond directory limits and does not seed counters on read", async () => {
    const f = await fixture(), batch = f.db.batch();
    for (let index = 0; index < 205; index++) batch.set(f.root.collection("members").doc(`member-${index}`), { status: "active", roles: index === 0 ? ["customer", "trainer"] : ["customer"] });
    batch.set(f.root.collection("members").doc("inactive"), { status: "inactive", roles: ["customer", "trainer"] });
    await batch.commit();
    const view = await getPlatformStudioCommercial(f.principal, f.studioId);
    expect(view).toMatchObject({ activeCustomers: 205, activeTrainers: 1, activeBookings: 0, membershipSource: "live_memberships", configuration: { planId: null, enforcementEnabled: false, limits: { maxCustomers: null } } });
    expect((await f.root.collection("usage").get()).empty).toBe(true);
    expect(JSON.parse(JSON.stringify(view))).toEqual(view);
  });
  it("reads persisted usage and assigned defaults without needing current template data", async () => {
    const f = await fixture();
    const template = { schemaVersion: 1 as const, planId: "growth" as const, name: "Growth", status: "active" as const, version: 1, defaults: { maxCustomers: 100, maxTrainers: 5, maxMonthlyBookings: 1000 } };
    await f.root.update({ commercial: commercialSnapshot(template, { maxCustomers: 120, maxTrainers: null, maxMonthlyBookings: null }) });
    await f.root.collection("usage").doc("current").set({ schemaVersion: 1, membershipState: "ready", revision: 1, activeCustomers: 96, activeTrainers: 4 });
    const month = bookingUsageMonth(new Date(), "Asia/Kolkata");
    await f.root.collection("bookingUsage").doc(month).set({ schemaVersion: 1, revision: 1, activeBookings: 800, updatedAt: Timestamp.now() });
    const view = await getPlatformStudioCommercial(f.principal, f.studioId);
    expect(view).toMatchObject({ activeCustomers: 96, activeTrainers: 4, activeBookings: 800, configuration: { templateVersion: 1, limits: { maxCustomers: 120, maxTrainers: 5, maxMonthlyBookings: 1000 } } });
    expect(view.history[0]).toMatchObject({ month, activeBookings: 800 });
  });
  it("never publishes partial historical totals while coverage is pending", async () => {
    const f = await fixture(), month = bookingUsageMonth(new Date(), "Asia/Kolkata");
    await f.root.update({ bookingUsageState: { schemaVersion: 1, coverage: "pending_migration" } });
    await f.root.collection("bookingUsage").doc(month).set({ schemaVersion: 1, revision: 1, activeBookings: 987 });
    const view = await getPlatformStudioCommercial(f.principal, f.studioId);
    expect(view.activeBookings).toBeNull(); expect(view.history[0].activeBookings).toBeNull();
    expect(JSON.stringify(view)).not.toContain('"activeBookings":987');
  });
  it("paginates monthly history with no missing or duplicate rows", async () => {
    const f = await fixture(), batch = f.db.batch(), months: string[] = [];
    for (let index = 0; index < 27; index++) {
      const month = new Date(Date.UTC(2022, index, 1)).toISOString().slice(0, 7); months.push(month);
      batch.set(f.root.collection("bookingUsage").doc(month), { schemaVersion: 1, revision: 1, activeBookings: index });
    }
    await batch.commit();
    const first = await getPlatformStudioCommercial(f.principal, f.studioId), second = await getPlatformStudioCommercial(f.principal, f.studioId, first.nextCursor!);
    expect(first.history).toHaveLength(20); expect(second.history).toHaveLength(7); expect(second.nextCursor).toBeNull();
    expect([...first.history, ...second.history].map(row => row.month)).toEqual(months);
  });
  it("uses platform authority for inactive studios and denies owners/staff/revoked admins", async () => {
    const f = await fixture(); await f.root.update({ status: "archived" });
    expect((await getPlatformStudioCommercial(f.principal, f.studioId)).studio.status).toBe("archived");
    for (const role of ["owner", "staff"] as const) await expect(getPlatformStudioCommercial({ ...f.principal, studioId: f.studioId, roles: [role], superAdmin: false, workspace: "/studio" }, f.studioId)).rejects.toThrow("FORBIDDEN_SUPER_ADMIN");
    await f.db.doc(`platformAdmins/${f.principal.uid}`).update({ status: "inactive" });
    await expect(getPlatformStudioCommercial(f.principal, f.studioId)).rejects.toThrow("FORBIDDEN_SUPER_ADMIN");
  });
  it("validates targets/cursors and keeps the selected studio's usage isolated", async () => {
    const a = await fixture(), b = await fixture();
    await a.root.collection("usage").doc("current").set({ schemaVersion: 1, membershipState: "ready", revision: 1, activeCustomers: 20, activeTrainers: 2 });
    expect((await getPlatformStudioCommercial(a.principal, b.studioId)).activeCustomers).toBe(0);
    await expect(getPlatformStudioCommercial(a.principal, "a/b")).rejects.toThrow("COMMERCIAL_VIEW_INPUT_INVALID");
    await expect(getPlatformStudioCommercial(a.principal, a.studioId, "2026-13")).rejects.toThrow("COMMERCIAL_VIEW_INPUT_INVALID");
    await expect(getPlatformStudioCommercial(a.principal, "missing-studio")).rejects.toThrow("STUDIO_NOT_FOUND");
  });
});
