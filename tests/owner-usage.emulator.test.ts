import { randomUUID } from "node:crypto";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Principal } from "../lib/auth/server";
import { getOwnerUsage } from "../lib/owner-usage";
import { bookingUsageMonth } from "../lib/booking-usage-logic";
import { commercialSnapshot } from "../lib/commercial-logic";

vi.mock("../lib/firebase/admin", async () => {
  const { getApps } = await import("firebase-admin/app");
  const { getFirestore } = await import("firebase-admin/firestore");
  return { getAdminDb: () => getFirestore(getApps()[0]) };
});
const enabled = /^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? "");
describe.skipIf(!enabled)("Owner dashboard read-only authorization", () => {
  let app: App;
  beforeAll(() => { app = initializeApp({ projectId: "demo-studioflow" }); });
  afterAll(async () => { if (app) await deleteApp(app); });
  async function fixture() {
    const db = getFirestore(app), studioId = `owner-usage-${randomUUID()}`, root = db.doc(`studios/${studioId}`);
    await root.set({ status: "active", timezone: "Asia/Kolkata", bookingUsageState: { schemaVersion: 1, coverage: "complete" } });
    await root.collection("members").doc("owner").set({ status: "active", roles: ["owner", "staff"] });
    await root.collection("members").doc("both").set({ status: "active", roles: ["customer", "trainer"] });
    const owner: Principal = { uid: "owner", studioId, roles: ["owner", "staff"], workspace: "/studio", superAdmin: false, email: null };
    return { db, root, owner };
  }
  it("returns exact legacy counts and zero current usage without creating counters or audits", async () => {
    const f = await fixture(), before = (await f.root.get()).data();
    expect(await getOwnerUsage(f.owner, { history: true })).toMatchObject({ activeCustomers: 1, activeTrainers: 1, activeBookings: 0, limits: null, history: [], planName: "Plan not assigned" });
    expect((await f.root.get()).data()).toEqual(before);
    expect((await f.root.collection("usage").get()).empty).toBe(true);
    expect((await f.root.collection("auditEvents").get()).empty).toBe(true);
  });
  it("rejects staff, trainers, customers, platform authority, revocation and another studio", async () => {
    const f = await fixture();
    for (const role of ["staff", "trainer", "customer"] as const) await expect(getOwnerUsage({ ...f.owner, roles: [role] })).rejects.toThrow("FORBIDDEN_OWNER_USAGE");
    await expect(getOwnerUsage({ ...f.owner, superAdmin: true, workspace: "/super-admin" })).rejects.toThrow("FORBIDDEN_OWNER_USAGE");
    const other = await fixture();
    await other.root.collection("members").doc("owner").delete();
    await expect(getOwnerUsage({ ...f.owner, studioId: other.root.id })).rejects.toThrow("MEMBERSHIP_INACTIVE");
    await f.root.collection("members").doc("owner").update({ roles: ["staff"] });
    await expect(getOwnerUsage(f.owner)).rejects.toThrow("FORBIDDEN_OWNER_USAGE");
    await f.root.collection("members").doc("owner").update({ status: "inactive" });
    await expect(getOwnerUsage(f.owner)).rejects.toThrow("MEMBERSHIP_INACTIVE");
  });
  it("hides every partial booking total while pending migration", async () => {
    const f = await fixture();
    await f.root.update({ bookingUsageState: { schemaVersion: 1, coverage: "pending_migration" } });
    await f.root.collection("bookingUsage").doc(bookingUsageMonth(new Date(), "Asia/Kolkata")).set({ schemaVersion: 1, activeBookings: 27, revision: 1 });
    expect(await getOwnerUsage(f.owner, { history: true })).toMatchObject({ activeBookings: null, history: [], nextCursor: null });
  });
  it("reads the assigned snapshot and tracked usage without changing them", async () => {
    const f = await fixture(), limits = { maxCustomers: 1, maxTrainers: 2, maxMonthlyBookings: 50 };
    const commercial = commercialSnapshot({ schemaVersion: 1, planId: "growth", name: "Growth", status: "active", version: 2, defaults: limits });
    await f.root.update({ commercial });
    const current = f.root.collection("bookingUsage").doc(bookingUsageMonth(new Date(), "Asia/Kolkata"));
    await current.set({ schemaVersion: 1, activeBookings: 40, revision: 3 });
    const membership = f.root.collection("usage").doc("current");
    await membership.set({ schemaVersion: 1, membershipState: "ready", activeCustomers: 1, activeTrainers: 1, revision: 2 });
    const before = await f.db.getAll(f.root, current, membership);
    expect(await getOwnerUsage(f.owner)).toMatchObject({ planName: "Growth", limits, activeBookings: 40, activeCustomers: 1, activeTrainers: 1, enforcementEnabled: false });
    expect((await f.db.getAll(f.root, current, membership)).map(doc => doc.data())).toEqual(before.map(doc => doc.data()));
    expect((await f.root.collection("auditEvents").get()).empty).toBe(true);
    await f.root.update({ status: "inactive" });
    await expect(getOwnerUsage(f.owner)).rejects.toThrow("INACTIVE_STUDIO");
  });
  it("pages monthly history by tenant, without duplicates or invented historical limits", async () => {
    const f = await fixture();
    for (let index = 1; index <= 12; index++) await f.root.collection("bookingUsage").doc(`2025-${String(index).padStart(2, "0")}`).set({ schemaVersion: 1, activeBookings: index, revision: 1 });
    await f.root.collection("bookingUsage").doc("2024-12").set({ schemaVersion: 1, activeBookings: 99, revision: 1 });
    const first = await getOwnerUsage(f.owner, { history: true });
    expect(first.history).toHaveLength(12);
    expect(first.history[0]).toEqual({ month: "2024-12", activeBookings: 99 });
    expect(first.nextCursor).toBe("2025-11");
    expect((await getOwnerUsage(f.owner, { history: true, after: first.nextCursor! })).history).toEqual([{ month: "2025-12", activeBookings: 12 }]);
    expect((await getOwnerUsage(f.owner, { history: true, after: "../../foreign" })).history).toEqual(first.history);
  });
});
