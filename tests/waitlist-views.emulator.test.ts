import { removeWaitlistEntry, withdrawWaitlist } from "./issued-operation-fixtures";
import { randomUUID } from "node:crypto";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Principal } from "../lib/auth/server";
import { getStudioWaitlistPage } from "../lib/studio-waitlist";
import { getCustomerWaitlist } from "../lib/waitlist";
import { waitlistEntryId } from "../lib/waitlist-logic";

const enabled = /^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? "");
const slotA = "11111111-1111-4111-8111-111111111111";
const slotB = "22222222-2222-4222-8222-222222222222";
describe.skipIf(!enabled)("complete waitlist views", () => {
  let app: App;
  beforeAll(() => { app = initializeApp({ projectId: "demo-studioflow" }); });
  afterAll(async () => { if (app) await deleteApp(app); });

  async function fixture(count = 130, interleave = false) {
    const db = getFirestore(app);
    const studioId = `waitlist-views-${randomUUID()}`;
    const root = `studios/${studioId}`;
    const owner: Principal = { uid: "owner", studioId, roles: ["owner"], workspace: "/studio", superAdmin: false, email: null };
    const customer = (index: number): Principal => ({ ...owner, uid: `customer-${String(index).padStart(3, "0")}`, roles: ["customer"], workspace: "/customer" });
    const id = (index: number, slot = slotA) => waitlistEntryId(slot, customer(index).uid);
    const batch = db.batch();
    batch.set(db.doc(root), { status: "active", timezone: "Asia/Kolkata" });
    batch.set(db.doc(`${root}/members/owner`), { status: "active", roles: ["owner"] });
    const startsAt = Timestamp.fromMillis(Date.now() + 86_400_000);
    for (const slot of [slotA, slotB]) batch.set(db.doc(`${root}/slots/${slot}`), { status: "published", className: slot, startsAt, capacity: 1, confirmedBookingCount: 1, localDate: "2026-11-05", startTime: "10:00" });
    for (let index = 0; index < count; index++) {
      batch.set(db.doc(`${root}/members/${customer(index).uid}`), { status: "active", roles: ["customer"], displayName: `Customer ${index}`, email: `customer-${index}@example.test` });
      // Each group of three shares a nanosecond-exact timestamp; ID is the tie-breaker.
      const createdAt = new Timestamp(1_700_000_000 + Math.floor(index / 3), 123456789);
      batch.set(db.doc(`${root}/waitlists/${id(index)}`), { slotId: slotA, customerUid: customer(index).uid, status: "active", createdAt, operationId: randomUUID() });
      if (interleave && index < 35) batch.set(db.doc(`${root}/waitlists/${id(index, slotB)}`), { slotId: slotB, customerUid: customer(index).uid, status: "active", createdAt, operationId: randomUUID() });
    }
    // Old terminal history must not displace active rows or contribute to ranks.
    for (let index = 0; index < 60; index++) batch.set(db.doc(`${root}/waitlists/terminal-${index}`), { slotId: slotA, customerUid: "historical", status: "withdrawn", createdAt: Timestamp.fromMillis(1) });
    await batch.commit();
    return { db, root, studioId, owner, customer, id };
  }

  it("reaches every entry across pages with full per-session positions and timestamp ties", async () => {
    const f = await fixture(130, true);
    let after: string | undefined;
    const entries: Awaited<ReturnType<typeof getStudioWaitlistPage>>["entries"] = [];
    for (let pageNumber = 0; pageNumber < 10; pageNumber++) {
      const page = await getStudioWaitlistPage(f.owner, { after });
      expect(page.entries.length).toBeLessThanOrEqual(25);
      entries.push(...page.entries);
      if (!page.nextCursor) break;
      after = page.nextCursor;
    }
    expect(entries).toHaveLength(165);
    expect(new Set(entries.map(entry => entry.id)).size).toBe(165);
    for (const slotId of [slotA, slotB]) {
      const queue = entries.filter(entry => entry.slotId === slotId);
      expect(queue.map(entry => entry.position)).toEqual(queue.map((_, index) => index + 1));
    }
    expect(entries.find(entry => entry.id === f.id(129))?.position).toBe(130);
  });

  it("returns only the customer's status and true rank beyond 100, and updates after withdrawal", async () => {
    const f = await fixture();
    expect(await getCustomerWaitlist(f.customer(129), slotA)).toEqual({ status: "active", position: 130 });
    await withdrawWaitlist(f.customer(0), { slotId: slotA, operationId: randomUUID() });
    expect(await getCustomerWaitlist(f.customer(129), slotA)).toEqual({ status: "active", position: 129 });
    await expect(getCustomerWaitlist({ ...f.customer(129), uid: "missing" }, slotA)).rejects.toThrow("FORBIDDEN_CUSTOMER");
  });

  it("continues after its cursor entry is removed and preserves reason/audit without credit changes", async () => {
    const f = await fixture();
    const first = await getStudioWaitlistPage(f.owner);
    const last = first.entries.at(-1)!;
    const operationId = randomUUID();
    await removeWaitlistEntry(f.owner, { entryId: last.id, operationId, reason: "Customer requested removal" });
    const second = await getStudioWaitlistPage(f.owner, { after: first.nextCursor! });
    expect(second.entries[0].id).toBe(f.id(25));
    expect(second.entries[0].position).toBe(25);
    await removeWaitlistEntry(f.owner, { entryId: last.id, operationId, reason: "Customer requested removal" });
    expect((await f.db.doc(`${f.root}/auditEvents/waitlist-removed-${operationId}`).get()).data()?.reason).toBe("Customer requested removal");
    expect((await f.db.collection(`${f.root}/subscriptions`).get()).empty).toBe(true);
    let fifth = second;
    for (let page = 0; page < 3; page++) fifth = await getStudioWaitlistPage(f.owner, { after: fifth.nextCursor! });
    expect(fifth.entries.some(entry => entry.position > 100)).toBe(true);
    await removeWaitlistEntry(f.owner, { entryId: fifth.entries.at(-1)!.id, operationId: randomUUID(), reason: "Later page removal" });
    expect((await f.db.doc(`${f.root}/waitlists/${fifth.entries.at(-1)!.id}`).get()).data()?.status).toBe("withdrawn");
  });

  it("resets malformed, foreign-tenant and recreated-entry cursors instead of skipping unseen entries", async () => {
    const f = await fixture(30);
    const other = await fixture(30);
    const first = await getStudioWaitlistPage(f.owner);
    for (const after of ["../bad", "invalid", (await getStudioWaitlistPage(other.owner)).nextCursor!]) {
      expect((await getStudioWaitlistPage(f.owner, { after })).after).toBeUndefined();
    }
    await f.db.doc(`${f.root}/waitlists/${first.entries.at(-1)!.id}`).update({ createdAt: Timestamp.now() });
    const reset = await getStudioWaitlistPage(f.owner, { after: first.nextCursor! });
    expect(reset.after).toBeUndefined();
    expect(reset.entries[0].id).toBe(f.id(0));
  });

  it("closes the customer's own entry beyond 100 once, without expiring earlier customers or reserving credits", async () => {
    const f = await fixture();
    await f.db.doc(`${f.root}/slots/${slotA}`).update({ startsAt: Timestamp.fromMillis(Date.now() - 1) });
    expect(await getCustomerWaitlist(f.customer(129), slotA)).toMatchObject({ status: "expired-at-class-start", position: 0 });
    await getCustomerWaitlist(f.customer(129), slotA);
    expect((await f.db.doc(`${f.root}/waitlists/${f.id(0)}`).get()).data()?.status).toBe("active");
    expect((await f.db.collection(`${f.root}/auditEvents`).where("targetId", "==", f.id(129)).get()).size).toBe(1);
    expect((await f.db.collection(`${f.root}/bookings`).get()).empty).toBe(true);
  });

  it("continues through closed-only sections to a later live queue and does not duplicate closure audits", async () => {
    const f = await fixture(130, true);
    await f.db.doc(`${f.root}/slots/${slotA}`).update({ startsAt: Timestamp.fromMillis(Date.now() - 1) });
    await f.db.doc(`${f.root}/waitlists/${f.id(129, slotB)}`).set({ slotId: slotB, customerUid: f.customer(129).uid, status: "active", createdAt: Timestamp.now() });
    let after: string | undefined;
    const live: string[] = [];
    let closedPages = 0;
    for (let pageNumber = 0; pageNumber < 10; pageNumber++) {
      const page = await getStudioWaitlistPage(f.owner, { after });
      if (page.sectionClosed) closedPages++;
      expect(page.entries.every(entry => entry.slotId === slotB)).toBe(true);
      live.push(...page.entries.map(entry => entry.id));
      if (!page.nextCursor) break;
      after = page.nextCursor;
    }
    expect(closedPages).toBeGreaterThan(1);
    expect(live).toHaveLength(36);
    expect(live.at(-1)).toBe(f.id(129, slotB));
    expect((await f.db.collection(`${f.root}/waitlists`).where("status", "==", "active").get()).size).toBe(36);
    await getStudioWaitlistPage(f.owner);
    expect((await f.db.collection(`${f.root}/auditEvents`).get()).size).toBe(130);
  });

  it("rejects revoked roles and inactive studio/member access before exposing queue data", async () => {
    const f = await fixture(2);
    await f.db.doc(`${f.root}/members/owner`).update({ roles: ["customer"] });
    await expect(getStudioWaitlistPage(f.owner)).rejects.toThrow("FORBIDDEN_WAITLIST");
    await expect(removeWaitlistEntry(f.owner, { entryId: f.id(0), operationId: randomUUID(), reason: "Unauthorized" })).rejects.toThrow("FORBIDDEN_WAITLIST");
    await f.db.doc(`${f.root}/members/${f.customer(1).uid}`).update({ status: "inactive" });
    await expect(getCustomerWaitlist(f.customer(1), slotA)).rejects.toThrow("FORBIDDEN_CUSTOMER");
    await f.db.doc(f.root).update({ status: "inactive" });
    await expect(getCustomerWaitlist(f.customer(0), slotA)).rejects.toThrow("INACTIVE_STUDIO");
    await expect(getStudioWaitlistPage(f.owner)).rejects.toThrow("INACTIVE_STUDIO");
    await expect(getCustomerWaitlist(f.customer(0), "../slot")).rejects.toThrow("WAITLIST_NOT_FOUND");
  });

  it("keeps identical record IDs independent across tenant roots", async () => {
    const a = await fixture(2);
    const b = await fixture(2);
    await removeWaitlistEntry(a.owner, { entryId: a.id(0), operationId: randomUUID(), reason: "Studio A only" });
    expect(await getCustomerWaitlist(a.customer(1), slotA)).toEqual({ status: "active", position: 1 });
    expect(await getCustomerWaitlist(b.customer(1), slotA)).toEqual({ status: "active", position: 2 });
    expect((await getStudioWaitlistPage(b.owner)).entries).toHaveLength(2);
  });
});
