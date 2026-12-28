import { randomUUID } from "node:crypto";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Principal } from "../lib/auth/server";
import { readStudioMemberships } from "../lib/studio-memberships";
import { getEntitlementData } from "../app/studio/entitlements/data";

const access = vi.hoisted(() => ({ principal: null as Principal | null }));
vi.mock("../lib/auth/server", () => ({ requireWorkspace: async () => {
  if (!access.principal) throw new Error("NO_ACTIVE_SESSION");
  return access.principal;
} }));

const enabled = /^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? "");

describe.skipIf(!enabled)("studio membership capacity", () => {
  let app: App;
  let principal: Principal;
  const studioId = `membership-capacity-${randomUUID()}`;
  const root = `studios/${studioId}`;
  const uid = (index: number) => `customer-${String(index).padStart(3, "0")}`;
  const id = (index: number) => `current-${String(index).padStart(3, "0")}`;
  const base = Date.now();
  const day = 86_400_000;

  beforeAll(async () => {
    // These fixture writes must never reach a real Firebase project.
    app = initializeApp({ projectId: "demo-studioflow" });
    principal = { uid: "owner", email: null, superAdmin: false, studioId, roles: ["owner"], workspace: "/studio" };
    access.principal = principal;
    const db = getFirestore(app);
    const batch = db.batch();
    batch.set(db.doc(root), { status: "active", timezone: "Asia/Kolkata" });
    for (let index = 1; index <= 200; index++) {
      batch.set(db.doc(`${root}/members/${uid(index)}`), {
        studioId, roles: ["customer"], status: index === 200 ? "inactive" : "active",
        displayName: `Member ${index}`, email: `member${index}@example.invalid`,
        activeSubscriptionId: id(index), latestSubscriptionId: id(index),
      });
      batch.set(db.doc(`${root}/subscriptions/${id(index)}`), {
        customerUid: uid(index), status: index === 200 ? "paused" : "active",
        startsAt: Timestamp.fromMillis(base), endsAt: Timestamp.fromMillis(base + 30 * day),
        effectiveEndsAt: Timestamp.fromMillis(base + 35 * day), pauseEndsAt: Timestamp.fromMillis(base + 5 * day),
        availableCredits: 8, reservedCredits: 0,
        historicalTerms: { planName: index === 200 ? "Extended Pilates" : "Pilates", durationMonths: 1, creditAllocation: 8 },
      });
    }
    await batch.commit();
    const history = db.batch();
    for (let index = 0; index < 61; index++) history.set(db.doc(`${root}/subscriptions/old-${String(index).padStart(3, "0")}`), {
      customerUid: uid(1), status: "inactive", startsAt: Timestamp.fromMillis(base - (Math.floor(index / 2) + 1) * day),
      endsAt: Timestamp.fromMillis(base - day), availableCredits: 0, reservedCredits: 0,
      historicalTerms: { planName: `Old plan ${index}`, durationMonths: 1, creditAllocation: 8 },
    });
    // Same local IDs in another studio must never supply names or balances.
    history.set(db.doc(`${root}-other/members/${uid(200)}`), { displayName: "Other studio member", roles: ["customer"], activeSubscriptionId: id(200) });
    history.set(db.doc(`${root}-other/subscriptions/${id(200)}`), { customerUid: uid(200), status: "active", startsAt: Timestamp.fromMillis(base), endsAt: Timestamp.fromMillis(base + day), availableCredits: 99, historicalTerms: { planName: "Other studio" } });
    for (let index = 0; index < 61; index++) history.set(db.doc(`${root}/subscriptions/old-060/ledger/entry-${String(index).padStart(3, "0")}`), {
      action: "adjustment", amount: 1, balanceBefore: index, balanceAfter: index + 1, reason: "Historical test entry",
      createdAt: Timestamp.fromMillis(base - Math.floor(index / 2) * 1000),
    });
    await history.commit();
  });
  afterAll(async () => { if (app) await deleteApp(app); });

  it("reaches all 200 customers exactly once despite many renewals for the first customer", async () => {
    const seen: string[] = [];
    let after: string | undefined;
    for (let page = 0; page < 9; page++) {
      const result = await readStudioMemberships(principal, null, "subscriptions", { after });
      expect(result.subscriptions).toHaveLength(25);
      seen.push(...result.subscriptions.map(record => record.customerUid));
      if (!result.nextCursor) break;
      after = result.nextCursor;
    }
    expect(seen).toEqual(Array.from({ length: 200 }, (_, index) => uid(index + 1)));
    expect(new Set(seen).size).toBe(200);
    expect((await readStudioMemberships(principal, null, "credits")).subscriptions.map(record => record.customerUid)).toEqual(seen.slice(0, 25));
  });

  it("continues search after an empty section and finds member 200 by name, email and plan", async () => {
    for (const query of ["Member 200", "member200@example.invalid", "Extended Pilates"]) {
      const first = await readStudioMemberships(principal, null, "subscriptions", { query });
      expect(first.subscriptions).toEqual([]);
      expect(first.nextCursor).toBe(uid(100));
      const second = await readStudioMemberships(principal, null, "subscriptions", { query, after: first.nextCursor! });
      expect(second.nextCursor).toBeNull();
      expect(second.subscriptions.map(record => record.customerName)).toEqual(["Member 200"]);
      expect(second.subscriptions[0].availableCredits).toBe(8);
    }
  });

  it("keeps a paused membership beyond the former 50-record window reachable", async () => {
    const page = await readStudioMemberships(principal, null, "pauses", { query: "Extended Pilates", after: uid(100) });
    expect(page.subscriptions).toHaveLength(1);
    expect(page.subscriptions[0]).toMatchObject({ customerUid: uid(200), customerName: "Member 200", status: "paused", pauseAllowanceDays: 5 });
  });

  it("paginates all historical subscriptions, including timestamp ties, without replacing the current membership", async () => {
    const ids: string[] = [];
    let after: string | undefined;
    for (let index = 0; index < 4; index++) {
      const page = await readStudioMemberships(principal, uid(1), "subscriptions", { history: true, after });
      ids.push(...page.subscriptions.map(record => record.id));
      if (!page.nextCursor) break;
      after = page.nextCursor;
    }
    expect(ids).toHaveLength(62);
    expect(new Set(ids).size).toBe(62);
    expect(ids[0]).toBe(id(1));
    const current = await readStudioMemberships(principal, uid(1), "subscriptions");
    expect(current.subscriptions.map(record => record.id)).toEqual([id(1)]);
  });

  it("opens a historical ledger outside the current board and enforces customer and tenant scope", async () => {
    const selected = await readStudioMemberships(principal, null, "credits", { selectedSubscriptionId: "old-060", after: uid(175) });
    expect(selected.subscriptions.some(record => record.id === "old-060")).toBe(false);
    expect(selected.selectedRecord).toMatchObject({ id: "old-060", customerUid: uid(1), customerName: "Member 1" });
    const mismatched = await readStudioMemberships(principal, uid(200), "credits", { selectedSubscriptionId: "old-060" });
    expect(mismatched.selectedRecord).toBeNull();
    await expect(readStudioMemberships({ ...principal, roles: ["customer"] }, null, "subscriptions")).rejects.toThrow("FORBIDDEN_ENTITLEMENTS");
    await expect(readStudioMemberships(principal, "../other", "credits")).rejects.toThrow("INVALID_MEMBERSHIP_REFERENCE");
  });

  it("resolves legacy members without pointers from complete history rather than an arbitrary 50 records", async () => {
    const db = getFirestore(app);
    const legacy = "legacy-customer";
    await db.doc(`${root}/members/${legacy}`).set({ roles: ["customer"], displayName: "Legacy customer" });
    const batch = db.batch();
    for (let index = 0; index < 60; index++) batch.set(db.doc(`${root}/subscriptions/legacy-${index}`), {
      customerUid: legacy, status: "inactive", startsAt: Timestamp.fromMillis(base - (60 - index) * day), endsAt: Timestamp.fromMillis(base - day), availableCredits: 0, historicalTerms: { planName: `Legacy ${index}` },
    });
    await batch.commit();
    const result = await readStudioMemberships(principal, legacy, "subscriptions");
    expect(result.subscriptions[0].planName).toBe("Legacy 59");
  });

  it("pages a selected historical ledger independently and retains the board search and cursor", async () => {
    const entries: string[] = [];
    let ledgerAfter: string | undefined;
    for (let index = 0; index < 4; index++) {
      const page = await getEntitlementData("old-060", null, "credits", { after: uid(100), query: "Member 200", ledgerAfter });
      expect(page.selectedRecord?.customerName).toBe("Member 1");
      expect(page.ledgerPagination.params).toMatchObject({ subscription: "old-060", after: uid(100), q: "Member 200" });
      expect(page.returnHref).toContain("after=customer-100");
      entries.push(...page.ledger.map(entry => entry.id));
      if (!page.ledgerPagination.nextCursor) break;
      ledgerAfter = page.ledgerPagination.nextCursor;
    }
    expect(entries).toHaveLength(61);
    expect(new Set(entries).size).toBe(61);
  });
});
