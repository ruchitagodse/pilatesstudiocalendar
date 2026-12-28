import { randomUUID } from "node:crypto";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, Query, Timestamp } from "firebase-admin/firestore";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Principal } from "../lib/auth/server";
import { getTrainerNextSession, getTrainerSlotsPage } from "../lib/trainer-schedule";

const enabled = /^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? "");
const now = new Date("2026-11-04T12:30:00Z");
const today = Date.parse("2026-11-03T18:30:00Z");
const tomorrow = today + 86_400_000;
const id = (index: number) => `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;

describe.skipIf(!enabled)("trainer schedule capacity and visibility", () => {
  let app: App;
  const studioId = `trainer-capacity-${randomUUID()}`;
  const root = `studios/${studioId}`;
  const principal: Principal = { uid: "trainer", email: null, studioId, roles: ["trainer"], superAdmin: false, workspace: "/trainer" };

  beforeAll(async () => {
    // Guarded localhost demo project only. No real Firebase fixture writes.
    app = initializeApp({ projectId: "demo-studioflow" });
    const db = getFirestore(app);
    const batch = db.batch();
    batch.set(db.doc(root), { status: "active", timezone: "Asia/Kolkata" });
    batch.set(db.doc(`${root}/members/trainer`), { status: "active", roles: ["trainer"], displayName: "Assigned trainer" });
    const slot = (index: number, starts: number, status = "published", trainerUid = "trainer", prefix = root) => {
      const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(starts));
      batch.set(db.doc(`${prefix}/slots/${id(index)}`), { className: `Session ${index}`, trainerUid, status, startsAt: Timestamp.fromMillis(starts), endsAt: Timestamp.fromMillis(starts + 30 * 60_000), localDate: date, timezone: "Asia/Kolkata", capacity: 8, confirmedBookingCount: 1 });
    };
    for (let index = 0; index < 150; index++) {
      slot(index, today - (400 - Math.floor(index / 3)) * 86_400_000, index % 2 ? "completed" : "published");
      slot(200 + index, tomorrow, "cancelled");
    }
    for (let index = 0; index < 65; index++) slot(1000 + index, tomorrow + Math.floor(index / 2) * 60_000);
    for (let index = 0; index < 55; index++) slot(4000 + index, today + index * 60_000);
    slot(5000, now.getTime() - 15 * 60_000); // Current class is outside today's first page.
    slot(5001, now.getTime() + 1_000, "draft");
    slot(5002, now.getTime() + 2_000, "completed");
    slot(5003, tomorrow, "published", "different-trainer");
    slot(5004, today - 1); // Exclusive midnight boundary for history.
    batch.set(db.doc(`${root}-other`), { status: "active", timezone: "Asia/Kolkata" });
    batch.set(db.doc(`${root}-other/members/trainer`), { status: "active", roles: ["trainer"], displayName: "Other tenant" });
    slot(1000, tomorrow, "published", "trainer", `${root}-other`);
    for (const [index, status] of ["confirmed", "attended", "no-show", "cancelled-free"].entries()) batch.set(db.doc(`${root}/bookings/booking-${index}`), { slotId: id(5000), status });
    await batch.commit();
  });
  afterAll(async () => { if (app) await deleteApp(app); });

  async function pages(period: "tomorrow" | "today" | "history" | "upcoming", includeDrafts = true) {
    const items = [];
    let after: string | undefined;
    for (let index = 0; index < 10; index++) {
      const page = await getTrainerSlotsPage(principal, { period, after, now, includeDrafts, includeRosterCounts: false });
      expect(page.items.length).toBeLessThanOrEqual(25);
      items.push(...page.items);
      if (!page.nextCursor) break;
      after = page.nextCursor;
    }
    return items;
  }

  it("reaches every upcoming class despite more than 100 old and cancelled records", async () => {
    const expected = Array.from({ length: 65 }, (_, index) => id(1000 + index));
    expect((await pages("tomorrow")).map(slot => slot.id)).toEqual(expected);
    expect((await pages("upcoming", false)).map(slot => slot.id)).toEqual(expected);
    const first = await getTrainerSlotsPage(principal, { period: "tomorrow", now, includeRosterCounts: false });
    const second = await getTrainerSlotsPage(principal, { period: "tomorrow", now, after: first.nextCursor!, includeRosterCounts: false });
    expect((await getTrainerSlotsPage(principal, { period: "tomorrow", now, after: first.nextCursor!, includeRosterCounts: false })).items).toEqual(second.items);
  });

  it("pages descending history with timestamp ties and no missing or duplicated slots", async () => {
    const history = await pages("history", false);
    expect(history).toHaveLength(151);
    expect(new Set(history.map(slot => slot.id)).size).toBe(151);
    expect(history[0].id).toBe(id(5004));
    expect(history.map(slot => slot.startsAt.getTime())).toEqual(history.map(slot => slot.startsAt.getTime()).sort((a, b) => b - a));
    expect(history.every(slot => slot.startsAt.getTime() < today)).toBe(true);
  });

  it("pages a busy day and filters drafts before limiting attendance results", async () => {
    const classes = await pages("today");
    const attendance = await pages("today", false);
    expect(classes).toHaveLength(58);
    expect(attendance).toHaveLength(57);
    expect(classes.some(slot => slot.id === id(5004))).toBe(false);
    expect(attendance.some(slot => slot.status === "draft")).toBe(false);
    expect(attendance.some(slot => slot.id === id(5000))).toBe(true);
  });

  it("features the live class independently of the first page and counts only roster-eligible bookings", async () => {
    const page = await getTrainerSlotsPage(principal, { period: "today", now, includeRosterCounts: false });
    expect(page.items.some(slot => slot.id === id(5000))).toBe(false);
    const featured = await getTrainerNextSession(principal, now);
    expect(featured.current).toBe(true);
    expect(featured.slot).toMatchObject({ id: id(5000), rosterBookingCount: 3, trainerName: "Assigned trainer" });
  });

  it("selects the nearest published future class and does not feature drafts or completed classes", async () => {
    const ref = getFirestore(app).doc(`${root}/slots/${id(5000)}`);
    await ref.update({ status: "completed" });
    try {
      const featured = await getTrainerNextSession(principal, now);
      expect(featured.current).toBe(false);
      expect(featured.slot?.id).toBe(id(1000));
    } finally { await ref.update({ status: "published" }); }
  });

  it("scopes cursors and records to the assigned trainer and verified tenant", async () => {
    const foreign = await getTrainerSlotsPage(principal, { period: "tomorrow", now, after: id(5003), includeRosterCounts: false });
    expect(foreign.after).toBeUndefined();
    expect(foreign.items[0].id).toBe(id(1000));
    expect(foreign.items.every(slot => slot.trainerUid === principal.uid)).toBe(true);
    const other = await getTrainerSlotsPage({ ...principal, studioId: `${studioId}-other` }, { period: "tomorrow", now, includeRosterCounts: false });
    expect(other.items).toHaveLength(1);
    expect(other.items[0].trainerName).toBe("Other tenant");
    const oldCursor = await getTrainerSlotsPage(principal, { period: "tomorrow", now, after: id(1), includeRosterCounts: false });
    expect(oldCursor.after).toBeUndefined();
  });

  it("skips redundant count queries for attendance and bounds schedule counts to the visible page", async () => {
    const count = vi.spyOn(Query.prototype, "count");
    try {
      await getTrainerSlotsPage(principal, { period: "today", now, includeRosterCounts: false });
      expect(count).not.toHaveBeenCalled();
      await getTrainerSlotsPage(principal, { period: "today", now });
      expect(count).toHaveBeenCalledTimes(25);
    } finally { count.mockRestore(); }
  });

  it("rejects absent trainer authority, revoked membership and inactive studios", async () => {
    await expect(getTrainerSlotsPage({ ...principal, roles: ["customer"] }, { period: "today", now })).rejects.toThrow("FORBIDDEN_TRAINER_SCHEDULE");
    const db = getFirestore(app);
    await db.doc(`${root}/members/trainer`).update({ status: "inactive" });
    try { await expect(getTrainerSlotsPage(principal, { period: "today", now })).rejects.toThrow("FORBIDDEN_TRAINER_SCHEDULE"); }
    finally { await db.doc(`${root}/members/trainer`).update({ status: "active" }); }
    await db.doc(root).update({ status: "deactivated" });
    try { await expect(getTrainerNextSession(principal, now)).rejects.toThrow("INACTIVE_STUDIO"); }
    finally { await db.doc(root).update({ status: "active" }); }
  });
});
