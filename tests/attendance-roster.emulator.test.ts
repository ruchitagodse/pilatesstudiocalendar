import { correctAttendance, markAttendance } from "./issued-operation-fixtures";
import { randomUUID } from "node:crypto";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, Query, Timestamp, type DocumentReference } from "firebase-admin/firestore";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Principal } from "../lib/auth/server";
import { getAttendanceRoster } from "../lib/attendance";

const enabled = /^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? "");
const slotA = "11111111-1111-4111-8111-111111111111";
const slotB = "22222222-2222-4222-8222-222222222222";
const bookingId = (index: number) => `z-roster-${String(index).padStart(3, "0")}`;

describe.skipIf(!enabled)("attendance roster completeness", () => {
  let app: App;
  const studioId = `attendance-roster-${randomUUID()}`;
  const root = `studios/${studioId}`;
  const owner: Principal = { uid: "owner", studioId, roles: ["owner"], workspace: "/studio", email: null, superAdmin: false };
  const trainer: Principal = { ...owner, uid: "trainer", roles: ["trainer"], workspace: "/trainer" };
  const base = Date.now();

  beforeAll(async () => {
    // Fixture writes are enabled only for a localhost demo Firestore emulator.
    app = initializeApp({ projectId: "demo-studioflow" });
    const db = getFirestore(app);
    const records: [DocumentReference, Record<string, unknown>][] = [];
    const add = (path: string, data: Record<string, unknown>) => records.push([db.doc(path), data]);
    const slot = { status: "published", className: "Pilates", trainerUid: "trainer", capacity: 100, confirmedBookingCount: 29, startsAt: Timestamp.fromMillis(base - 60_000), endsAt: Timestamp.fromMillis(base + 3_600_000), localDate: "2026-11-04", startTime: "10:00", endTime: "11:00", timezone: "Asia/Kolkata" };
    add(root, { status: "active", timezone: "Asia/Kolkata" });
    for (const [uid, roles] of [["owner", ["owner"]], ["staff", ["staff"]], ["trainer", ["trainer"]], ["other-trainer", ["trainer"]], ["customer", ["customer"]]] as const) add(`${root}/members/${uid}`, { studioId, roles: [...roles], status: "active", displayName: uid });
    add(`${root}/slots/${slotA}`, slot);
    add(`${root}/slots/${slotB}`, { ...slot, capacity: 8, confirmedBookingCount: 1 });
    for (let index = 0; index < 250; index++) add(`${root}/bookings/a-history-${String(index).padStart(3, "0")}`, { slotId: slotA, customerUid: "customer", status: ["cancelled-free", "cancelled-late", "voided"][index % 3] });
    for (let index = 0; index < 85; index++) {
      const uid = `client-${index}`;
      const status = ["confirmed", "attended", "no-show"][index % 3];
      add(`${root}/members/${uid}`, { studioId, status: "active", roles: ["customer"], displayName: `Client ${String(85 - index).padStart(3, "0")}`, email: `${uid}@studio.test` });
      add(`${root}/subscriptions/${uid}`, { customerUid: uid, status: "active", availableCredits: 7, reservedCredits: status === "confirmed" ? 1 : 0 });
      add(`${root}/subscriptions/${uid}/ledger/reservation`, { action: "reservation", amount: -1, referenceId: bookingId(index), slotId: slotA, balanceBefore: 8, balanceAfter: 7 });
      add(`${root}/bookings/${bookingId(index)}`, { slotId: slotA, customerUid: uid, subscriptionId: uid, reservationLedgerId: "reservation", status });
    }
    for (let index = 0; index < 3; index++) add(`${root}/bookings/b-other-slot-${index}`, { slotId: slotB, customerUid: `client-${index}`, status: ["confirmed", "attended", "no-show"][index] });
    add(`${root}-other`, { status: "active" });
    add(`${root}-other/members/owner`, { roles: ["owner"], status: "active" });
    add(`${root}-other/members/trainer`, { roles: ["trainer"], status: "active", displayName: "Other studio trainer" });
    add(`${root}-other/members/foreign`, { displayName: "Other studio customer", email: "private@other.test" });
    add(`${root}-other/slots/${slotA}`, slot);
    add(`${root}-other/bookings/${bookingId(0)}`, { slotId: slotA, customerUid: "foreign", status: "confirmed" });
    for (let index = 0; index < records.length; index += 400) {
      const batch = db.batch();
      for (const [ref, data] of records.slice(index, index + 400)) batch.set(ref, data);
      await batch.commit();
    }
  });
  afterAll(async () => { if (app) await deleteApp(app); });

  it("reaches all roster entries beyond 250 cancellations without duplicate or missing customers", async () => {
    const first = await getAttendanceRoster(owner, slotA);
    expect(first.entries).toHaveLength(50);
    expect(first.nextCursor).toBe(bookingId(49));
    expect(first.totalCount).toBe(85);
    expect(first.statusCounts).toEqual({ confirmed: 29, attended: 28, "no-show": 28 });
    const second = await getAttendanceRoster(owner, slotA, { after: first.nextCursor! });
    expect(second.entries).toHaveLength(35);
    expect(second.nextCursor).toBeNull();
    expect(second.confirmedBookingCount).toBe(85);
    expect(second.statusCounts).toEqual(first.statusCounts);
    const ids = [...first.entries, ...second.entries].map(entry => entry.bookingId);
    expect(new Set(ids)).toEqual(new Set(Array.from({ length: 85 }, (_, index) => bookingId(index))));
    expect((await getAttendanceRoster(owner, slotA, { after: first.nextCursor! })).entries).toEqual(second.entries);
    expect((await getAttendanceRoster(owner, slotA)).entries).toEqual(first.entries);
    expect(first.entries.map(entry => entry.customerName)).toEqual(first.entries.map(entry => entry.customerName).sort((a, b) => a.localeCompare(b)));
  });

  it("derives complete totals without redundant aggregation queries for a small class", async () => {
    const count = vi.spyOn(Query.prototype, "count");
    try {
      const roster = await getAttendanceRoster(owner, slotB);
      expect(roster.entries).toHaveLength(3);
      expect(roster.nextCursor).toBeNull();
      expect(roster.statusCounts).toEqual({ confirmed: 1, attended: 1, "no-show": 1 });
      expect(count).not.toHaveBeenCalled();
      await getAttendanceRoster(owner, slotA);
      expect(count).toHaveBeenCalledTimes(3);
    } finally { count.mockRestore(); }
  });

  it("resets a foreign-class or invalid cursor and retains totals on an empty last page", async () => {
    for (const after of ["b-other-slot-0", "../foreign", "missing-record"]) {
      const result = await getAttendanceRoster(owner, slotA, { after });
      expect(result.after).toBeUndefined();
      expect(result.nextCursor).toBe(bookingId(49));
    }
    const empty = await getAttendanceRoster(owner, slotA, { after: bookingId(84) });
    expect(empty.entries).toEqual([]);
    expect(empty.totalCount).toBe(85);
    expect(empty.after).toBe(bookingId(84));
  });

  it("keeps trainer rosters assigned-only, redacts email and isolates identical IDs across studios", async () => {
    const assigned = await getAttendanceRoster(trainer, slotA);
    expect(assigned.entries.every(entry => entry.customerEmail === "")).toBe(true);
    expect((await getAttendanceRoster(owner, slotA)).entries.every(entry => entry.customerEmail.endsWith("@studio.test"))).toBe(true);
    // A forged principal role does not override the current tenant member record.
    await expect(getAttendanceRoster({ ...owner, uid: "other-trainer" }, slotA)).rejects.toThrow("FORBIDDEN_ATTENDANCE");
    await expect(getAttendanceRoster({ ...owner, uid: "customer" }, slotA)).rejects.toThrow("FORBIDDEN_ATTENDANCE");
    const foreign = await getAttendanceRoster({ ...owner, studioId: `${studioId}-other` }, slotA);
    expect(foreign.entries.map(entry => entry.customerName)).toEqual(["Other studio customer"]);
    expect(assigned.entries.some(entry => entry.customerName === "Other studio customer")).toBe(false);
  });

  it("rejects revoked membership and an inactive studio before returning roster data", async () => {
    const db = getFirestore(app);
    await db.doc(`${root}/members/trainer`).update({ status: "inactive" });
    try { await expect(getAttendanceRoster(trainer, slotA)).rejects.toThrow("MEMBERSHIP_INACTIVE"); }
    finally { await db.doc(`${root}/members/trainer`).update({ status: "active" }); }
    await db.doc(root).update({ status: "deactivated" });
    try { await expect(getAttendanceRoster(owner, slotA)).rejects.toThrow("INACTIVE_STUDIO"); }
    finally { await db.doc(root).update({ status: "active" }); }
  });

  it("marks a later-page customer once while keeping the full roster and immutable reservation", async () => {
    const db = getFirestore(app);
    const booking = db.doc(`${root}/bookings/${bookingId(84)}`);
    const subscription = db.doc(`${root}/subscriptions/client-84`);
    const slot = db.doc(`${root}/slots/${slotA}`);
    const originals = await Promise.all([booking.get(), subscription.get(), slot.get()]);
    const reservation = db.doc(`${root}/subscriptions/client-84/ledger/reservation`);
    const before = JSON.stringify((await reservation.get()).data());
    const operationId = randomUUID();
    const input = { slotId: slotA, bookingId: bookingId(84), outcome: "attended", operationId };
    try {
      expect((await markAttendance(trainer, input)).idempotent).toBe(false);
      expect((await markAttendance(trainer, input)).idempotent).toBe(true);
      const roster = await getAttendanceRoster(owner, slotA, { after: bookingId(49) });
      expect(roster.entries.find(entry => entry.bookingId === bookingId(84))?.status).toBe("attended");
      expect(roster.totalCount).toBe(85);
      expect(roster.statusCounts).toEqual({ confirmed: 28, attended: 29, "no-show": 28 });
      expect((await subscription.get()).data()).toMatchObject({ availableCredits: 7, reservedCredits: 0 });
      expect((await db.collection(`${subscription.path}/ledger`).where("action", "==", "consumption").get()).size).toBe(1);
      expect(JSON.stringify((await reservation.get()).data())).toBe(before);
    } finally {
      await Promise.all(originals.map(snapshot => snapshot.ref.set(snapshot.data()!)));
    }
  });

  it("allows a reasoned staff correction on a later page without a second credit movement", async () => {
    const db = getFirestore(app);
    const booking = db.doc(`${root}/bookings/${bookingId(83)}`);
    const original = (await booking.get()).data()!;
    const subscription = db.doc(`${root}/subscriptions/client-83`);
    const before = JSON.stringify((await subscription.get()).data());
    const staff: Principal = { ...owner, uid: "staff", roles: ["staff"] };
    const input = { slotId: slotA, bookingId: bookingId(83), outcome: "attended", operationId: randomUUID(), reason: "Verified attendance with the trainer." };
    try {
      await expect(correctAttendance(trainer, input)).rejects.toThrow("FORBIDDEN_ATTENDANCE_CORRECTION");
      expect((await correctAttendance(staff, input)).idempotent).toBe(false);
      expect((await correctAttendance(staff, input)).idempotent).toBe(true);
      const page = await getAttendanceRoster(staff, slotA, { after: bookingId(49) });
      expect(page.entries.find(entry => entry.bookingId === bookingId(83))?.status).toBe("attended");
      expect(JSON.stringify((await subscription.get()).data())).toBe(before);
      expect((await db.doc(`${root}/auditEvents/attendance-correction-${input.operationId}`).get()).data()).toMatchObject({ reason: input.reason, before: { outcome: "no-show" }, after: { outcome: "attended" } });
    } finally { await booking.set(original); }
  });
});
