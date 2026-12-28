import { randomUUID } from "node:crypto";
import { initializeApp, deleteApp, type App } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { beforeAll, beforeEach, afterAll, describe, expect, it, vi } from "vitest";
import type { Principal } from "../lib/auth/server";
const auth = vi.hoisted(() => ({ principal: vi.fn() }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(`redirect:${path}`); }, notFound: () => { throw new Error("not-found"); } }));
vi.mock("../lib/auth/server", () => ({ requireWorkspace: auth.principal }));
import { adminWeeklyContext, weeklyClassDetail, weeklyClassPage, weeklyCustomerDetail, weeklyDashboardData, weeklyExceptionPage, weeklyReservationPage } from "../lib/admin-weekly";
const enabled = /^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? "");
describe.skipIf(!enabled)("admin Weekly tenant-scoped page reads", () => {
  let app: App, principal: Principal, root: string;
  beforeAll(() => { app = initializeApp({ projectId: "demo-studioflow-admin-weekly" }); });
  afterAll(async () => { if (app) await deleteApp(app); });
  beforeEach(async () => {
    const db = getFirestore(app), studioId = `weekly-ui-${randomUUID()}`;
    root = `studios/${studioId}`;
    principal = { uid: "staff", studioId, roles: ["staff"], workspace: "/studio", superAdmin: false, email: null };
    auth.principal.mockResolvedValue(principal);
    const batch = db.batch();
    batch.set(db.doc(root), { status: "active", timezone: "Asia/Kolkata", fixedScheduleGenerationEnabled: false });
    batch.set(db.doc(`${root}/members/staff`), { status: "active", roles: ["staff"] });
    batch.set(db.doc(`${root}/members/customer`), { status: "active", roles: ["customer"], displayName: "Asha", activeSubscriptionId: "owned" });
    batch.set(db.doc(`${root}/subscriptions/owned`), { customerUid: "customer", status: "active", endsAt: Timestamp.fromMillis(Date.now() + 86400000), historicalTerms: { planName: "8 Sessions" } });
    const version = { studioId, revision: 1, startsOn: "2020-01-01", endsOn: null, classId: "class", className: "Reformer", trainerUid: "trainer", trainerName: "Mira", weekday: 2, startTime: "18:00", endTime: "19:00", capacity: 8, status: "active" };
    batch.set(db.doc(`${root}/slotSeries/outside-page`), { revision: 1 });
    batch.set(db.doc(`${root}/slotSeries/outside-page/revisions/one`), version);
    batch.set(db.doc(`${root}/fixedSchedules/customer`), { revision: 1, status: "active", approval: { actorUid: "staff", approvedAtMs: Date.now() }, customerUid: "customer", work: { leaseToken: "private-worker-token" } });
    batch.set(db.doc(`${root}/fixedSchedules/customer/revisions/one`), { ...version, boundSubscriptionId: "owned", selections: [{ seriesId: "outside-page" }] });
    batch.set(db.doc(`${root}/fixedSchedules/customer/requests/request`), { customerUid: "customer", status: "pending", seriesIds: ["outside-page"], startsOn: "2026-12-01", createdAt: Timestamp.now() });
    await batch.commit();
  });
  it("resolves direct customer links, versioned preferences, requested choices and plain DTOs", async () => {
    const row = await weeklyCustomerDetail("customer", undefined, "request", "");
    expect(row.choice).toMatchObject({ customerName: "Asha", subscriptionId: "owned" });
    expect(row.currentDetails[0]).toMatchObject({ seriesId: "outside-page", className: "Reformer" });
    expect(row.requestDetails[0]).toMatchObject({ seriesId: "outside-page", trainerName: "Mira" });
    expect(row.history).toHaveLength(1); expect(row.selectedRequest.id).toBe("request");
    expect(JSON.parse(JSON.stringify(row))).toEqual(row);
    expect(JSON.stringify(row)).not.toContain('"work"');
    await getFirestore(app).doc(`${root}/fixedSchedules/customer`).delete();
    expect(await weeklyCustomerDetail("customer")).toMatchObject({ status: "not-set-up", revision: 0, current: null });
  });
  it("rejects customer-only authority and checks live staff revocation before page reads", async () => {
    auth.principal.mockResolvedValue({ ...principal, uid: "customer", roles: ["customer"], workspace: "/customer" });
    await expect(weeklyDashboardData()).rejects.toThrow("redirect:/access-denied");
    auth.principal.mockResolvedValue(principal); await getFirestore(app).doc(`${root}/members/staff`).update({ status: "inactive" });
    await expect(adminWeeklyContext()).rejects.toThrow("redirect:/access-denied");
  });
  it("never resolves foreign customer/class/request paths or accepts a foreign membership pointer", async () => {
    await expect(weeklyCustomerDetail("foreign-customer")).rejects.toThrow("not-found");
    await expect(weeklyClassDetail("foreign-series")).rejects.toThrow("not-found");
    await expect(weeklyCustomerDetail("../foreign")).rejects.toThrow("not-found");
    await expect(weeklyCustomerDetail("customer", undefined, "../foreign")).rejects.toThrow("not-found");
    await getFirestore(app).doc(`${root}/subscriptions/owned`).update({ customerUid: "other" });
    expect((await weeklyCustomerDetail("customer")).choice.subscriptionId).toBeNull();
  });
  it("pages all weekly classes without duplicate rows, and keeps dashboard totals independent", async () => {
    const db = getFirestore(app), batch = db.batch();
    for (let index = 0; index < 24; index++) batch.set(db.doc(`${root}/slotSeries/class-${String(index).padStart(2, "0")}`), { revision: 1, className: `Class ${index}`, status: "active" });
    await batch.commit();
    const first = await weeklyClassPage(), second = await weeklyClassPage(first.next!);
    expect(first.rows).toHaveLength(20); expect(second.rows).toHaveLength(5);
    expect(new Set([...first.rows, ...second.rows].map(row => row.id)).size).toBe(25);
    expect((await weeklyDashboardData()).counts.slice(0, 2)).toEqual([25, 1]);
  });
  it("bounds reservations by studio-local dates and ignores another tenant's matching IDs", async () => {
    const db = getFirestore(app), batch = db.batch();
    batch.set(db.doc(`${root}/slots/slot`), { capacity: 8, confirmedBookingCount: 1, trainerName: "Mira" });
    for (const [id, date] of [["inside", "2026-12-01T00:00:00+05:30"], ["before", "2026-11-30T23:59:59+05:30"], ["outside", "2026-12-08T00:00:00+05:30"]]) batch.set(db.doc(`${root}/bookings/${id}`), { customerUid: "customer", slotId: "slot", className: "Reformer", slotStartsAt: Timestamp.fromDate(new Date(date)), status: "confirmed", localDate: "2026-12-01", startTime: "18:00", endTime: "19:00" });
    batch.set(db.doc(`studios/foreign/bookings/inside`), { customerUid: "customer", slotStartsAt: Timestamp.fromDate(new Date("2026-12-01T12:00:00Z")), status: "confirmed" });
    await batch.commit();
    const page = await weeklyReservationPage("2026-12-01"); expect(page.rows.map(row => row.id)).toEqual(["inside"]);
    expect(page.rows[0]).toMatchObject({ customerName: "Asha", capacity: 8, booked: 1, trainerName: "Mira" });
    expect(page.end).toBe("2026-12-07");
  });
  it("lists only this tenant's recorded exceptions and resolves trainer scope names", async () => {
    const db = getFirestore(app);
    await db.doc(`${root}/members/trainer`).set({ displayName: "Mira", roles: ["trainer"], status: "active" });
    await db.doc(`${root}/scheduleExceptions/exception`).set({ scope: "trainer", scopeId: "trainer", localDate: "2026-12-03", reason: "Unavailable", createdAt: Timestamp.now() });
    await db.doc("studios/foreign/scheduleExceptions/exception").set({ scope: "studio", localDate: "2026-12-04", reason: "Foreign" });
    const page = await weeklyExceptionPage(); expect(page.rows).toHaveLength(1); expect(page.rows[0]).toMatchObject({ scopeName: "Mira", reason: "Unavailable" });
  });
});
