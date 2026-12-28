import { randomUUID } from "node:crypto";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Principal } from "../lib/auth/server";
import { acceptTeamInvitation, updateTeamMembership } from "../lib/team";
import { getStudioMembershipUsage, prepareMembershipUsage } from "../lib/membership-usage";
import { hashInvitationSecret } from "../lib/team-logic";

vi.mock("../lib/firebase/admin", async () => {
  const { getApps } = await import("firebase-admin/app");
  const { getFirestore } = await import("firebase-admin/firestore");
  return { getAdminDb: () => getFirestore(getApps()[0]), getAdminAuth: () => ({ getUser: async (uid: string) => ({ uid, disabled: false }) }) };
});
const enabled = /^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? "");
describe.skipIf(!enabled)("Phase 2 transactional membership usage (local emulator only)", () => {
  let app: App;
  beforeAll(() => { app = initializeApp({ projectId: "demo-studioflow" }); });
  afterAll(async () => { if (app) await deleteApp(app); });
  async function fixture() {
    const db = getFirestore(app), studioId = `membership-usage-${randomUUID()}`, root = `studios/${studioId}`;
    const owner: Principal = { uid: "owner", studioId, roles: ["owner"], workspace: "/studio", superAdmin: false, email: null };
    await db.doc(root).set({ status: "active", timezone: "Asia/Kolkata", commercial: { enforcementEnabled: false, migrationState: "pending_migration", limits: { maxCustomers: 0, maxTrainers: 0, maxMonthlyBookings: 0 } } });
    await db.doc(`${root}/members/owner`).set({ status: "active", roles: ["owner"] });
    return { db, studioId, root, owner };
  }
  type Fixture = Awaited<ReturnType<typeof fixture>>;
  async function member(f: Fixture, uid: string, roles = ["customer"], status = "inactive") {
    await f.db.doc(`${f.root}/members/${uid}`).set({ status, roles, displayName: uid });
    await f.db.doc(`userMemberships/${uid}`).set({ studioId: f.studioId, status, roles });
  }
  const action = (f: Fixture, uid: string, action: string, extra = {}) => updateTeamMembership(f.owner, { uid, action, reason: "Reviewed lifecycle change", ...extra });
  async function counts(f: Fixture) { return (await f.db.doc(`${f.root}/usage/current`).get()).data(); }
  async function invite(f: Fixture, uid: string, roles = ["customer"]) {
    const id = randomUUID(), secret = randomUUID(), email = `${uid}@example.test`, tokenHash = hashInvitationSecret(secret);
    await f.db.doc(`invitationLookups/${id}`).set({ studioId: f.studioId, tokenHash });
    await f.db.doc(`${f.root}/invitations/${id}`).set({ status: "pending", roles, tokenHash, email, expiresAt: Timestamp.fromMillis(Date.now() + 86400000) });
    return { id, secret, actor: { uid, email } };
  }
  it("initializes exact legacy counts, deactivates once and reactivates above configured zero limits", async () => {
    const f = await fixture(), uid = randomUUID();
    await member(f, uid, ["customer", "trainer"], "active");
    await member(f, randomUUID(), ["customer"], "active");
    await action(f, uid, "deactivate");
    expect(await counts(f)).toMatchObject({ activeCustomers: 1, activeTrainers: 0, membershipState: "ready" });
    const before = await counts(f);
    await action(f, uid, "deactivate");
    expect(await counts(f)).toEqual(before);
    await action(f, uid, "activate");
    await action(f, uid, "activate");
    expect(await counts(f)).toMatchObject({ activeCustomers: 2, activeTrainers: 1 });
    expect(await getStudioMembershipUsage(f.owner)).toMatchObject({ activeCustomers: 2, activeTrainers: 1, source: "tracked_counter" });
    expect((await f.db.doc(f.root).get()).data()?.commercial).toMatchObject({ enforcementEnabled: false, migrationState: "pending_migration" });
  });
  it("tracks customer and trainer role additions/removals, inactive edits, revoke and profile-only edits", async () => {
    const f = await fixture(), uid = randomUUID();
    await member(f, uid, ["customer"], "active");
    await action(f, uid, "update", { roles: ["customer", "trainer", "customer"], displayName: "Both roles" });
    expect(await counts(f)).toMatchObject({ activeCustomers: 1, activeTrainers: 1 });
    await action(f, uid, "update", { roles: ["trainer"], displayName: "Trainer" });
    const trainer = await counts(f);
    expect(trainer).toMatchObject({ activeCustomers: 0, activeTrainers: 1 });
    await action(f, uid, "update", { roles: ["trainer"], displayName: "New name" });
    expect(await counts(f)).toEqual(trainer);
    await action(f, uid, "revoke");
    await action(f, uid, "update", { roles: ["customer", "trainer"] });
    expect(await counts(f)).toMatchObject({ activeCustomers: 0, activeTrainers: 0 });
    await action(f, uid, "activate");
    expect(await counts(f)).toMatchObject({ activeCustomers: 1, activeTrainers: 1 });
    expect((await f.db.doc(`userMemberships/${uid}`).get()).data()).toMatchObject({ status: "active", roles: ["customer", "trainer"] });
  });
  it("counts secure invitation acceptance and prevents double counting on retry, without email verification", async () => {
    const f = await fixture(), uid = randomUUID(), invitation = await invite(f, uid, ["customer", "trainer"]);
    expect(await counts(f)).toBeUndefined();
    await acceptTeamInvitation(invitation.actor, invitation.id, invitation.secret);
    await expect(acceptTeamInvitation(invitation.actor, invitation.id, invitation.secret)).rejects.toThrow("USED_INVITATION");
    expect(await counts(f)).toMatchObject({ activeCustomers: 1, activeTrainers: 1 });
    expect((await f.db.doc(`${f.root}/members/${uid}`).get()).data()?.commercialContribution).toEqual({ schemaVersion: 1, customer: true, trainer: true });
  });
  it("handles invitation-based reactivation from an inactive legacy membership", async () => {
    const f = await fixture(), uid = randomUUID();
    await member(f, uid, ["customer"], "inactive");
    const invitation = await invite(f, uid, ["trainer"]);
    await acceptTeamInvitation(invitation.actor, invitation.id, invitation.secret);
    expect(await counts(f)).toMatchObject({ activeCustomers: 0, activeTrainers: 1 });
  });
  it("serializes first-time concurrent customer/trainer activation without losing or duplicating usage", async () => {
    const f = await fixture(), ids = [randomUUID(), randomUUID()];
    for (const uid of ids) await member(f, uid, ["customer", "trainer"]);
    await Promise.all(ids.map(uid => action(f, uid, "activate")));
    expect(await counts(f)).toMatchObject({ activeCustomers: 2, activeTrainers: 2 });
    await Promise.all([action(f, ids[0], "activate"), action(f, ids[0], "activate")]);
    await Promise.all(ids.map(uid => action(f, uid, "deactivate")));
    expect(await counts(f)).toMatchObject({ activeCustomers: 0, activeTrainers: 0 });
  });
  it("serializes concurrent acceptance and activation into one exact initial baseline", async () => {
    const f = await fixture(), uid = randomUUID(), invitation = await invite(f, randomUUID(), ["trainer"]);
    await member(f, uid);
    await Promise.all([action(f, uid, "activate"), acceptTeamInvitation(invitation.actor, invitation.id, invitation.secret)]);
    expect(await counts(f)).toMatchObject({ activeCustomers: 1, activeTrainers: 1 });
  });
  it("initializes all active legacy memberships beyond list-page limits", async () => {
    const f = await fixture(), uid = randomUUID(), batch = f.db.batch();
    for (let i = 0; i < 205; i++) batch.set(f.db.doc(`${f.root}/members/legacy-${i}`), { status: "active", roles: ["customer"] });
    await batch.commit();
    await member(f, uid, ["customer", "trainer"], "active");
    await action(f, uid, "deactivate");
    expect(await counts(f)).toMatchObject({ activeCustomers: 205, activeTrainers: 0 });
  });
  it("recovers a lost activation response without another contribution or usage audit", async () => {
    const f = await fixture(), uid = randomUUID();
    await member(f, uid);
    const original = f.db.runTransaction.bind(f.db);
    const lostResponse = vi.spyOn(f.db, "runTransaction").mockImplementation(async (...args: Parameters<typeof f.db.runTransaction>) => {
      await original(...args); throw new Error("Lost committed response");
    });
    try { await expect(action(f, uid, "activate")).rejects.toThrow("Lost committed response"); }
    finally { lostResponse.mockRestore(); }
    const before = await counts(f);
    await action(f, uid, "activate");
    expect(await counts(f)).toEqual(before);
    expect((await f.db.collection(`${f.root}/auditEvents`).where("action", "==", "commercial.membership_usage_initialized").get()).size).toBe(1);
    expect((await f.db.collection(`${f.root}/auditEvents`).where("action", "==", "commercial.membership_usage_changed").get()).empty).toBe(true);
  });
  it("allows owner-only exact reads without silently persisting counters or changing pending migration", async () => {
    const f = await fixture();
    await member(f, randomUUID(), ["customer", "trainer"], "active");
    expect(await getStudioMembershipUsage(f.owner)).toMatchObject({ activeCustomers: 1, activeTrainers: 1, revision: null, source: "live_memberships" });
    expect(await counts(f)).toBeUndefined();
    await expect(getStudioMembershipUsage({ ...f.owner, roles: ["staff"] })).rejects.toThrow("FORBIDDEN_TEAM");
  });
  it("rejects invalid invitation/cross-studio activation and revoked actors with no usage writes", async () => {
    const f = await fixture(), uid = randomUUID(), invitation = await invite(f, randomUUID());
    await expect(acceptTeamInvitation(invitation.actor, invitation.id, "wrong-secret")).rejects.toThrow("INVALID_INVITATION");
    await member(f, uid);
    await f.db.doc(`userMemberships/${uid}`).update({ studioId: "foreign", status: "active" });
    await expect(action(f, uid, "activate")).rejects.toThrow("ACTIVE_MEMBERSHIP_IN_ANOTHER_STUDIO");
    expect(await counts(f)).toBeUndefined();
    await f.db.doc(`${f.root}/members/owner`).update({ status: "inactive" });
    await expect(action(f, uid, "deactivate")).rejects.toThrow("MEMBERSHIP_INACTIVE");
    expect(await counts(f)).toBeUndefined();
  });
  it("rolls back staged counters, marker, member and audit changes on an interrupted transaction", async () => {
    const f = await fixture(), uid = randomUUID();
    await member(f, uid);
    const ref = f.db.doc(`${f.root}/members/${uid}`), before = (await ref.get()).data();
    await expect(f.db.runTransaction(async tx => {
      const row = await tx.get(ref);
      const prepared = await prepareMembershipUsage(tx, { studioId: f.studioId, member: row, after: { status: "active", roles: ["customer"] }, actorUid: f.owner.uid });
      prepared.stage(); tx.update(ref, { status: "active" }); throw new Error("Interrupted");
    })).rejects.toThrow("Interrupted");
    expect(await counts(f)).toBeUndefined();
    expect((await ref.get()).data()).toEqual(before);
    expect((await f.db.collection(`${f.root}/auditEvents`).get()).empty).toBe(true);
  });
  it("rejects corrupt counters/markers atomically and isolates identical member IDs in different studios", async () => {
    const a = await fixture(), b = await fixture(), uid = randomUUID();
    await member(a, uid); await member(b, uid);
    await action(b, uid, "activate");
    // The fixture's shared index now belongs to b; deactivation is still scoped to a.
    await action(a, uid, "deactivate");
    expect(await counts(a)).toMatchObject({ activeCustomers: 0 });
    expect(await counts(b)).toMatchObject({ activeCustomers: 1 });
    await a.db.doc(`${a.root}/usage/current`).update({ activeCustomers: -1 });
    await expect(action(a, uid, "update", { roles: ["trainer"] })).rejects.toThrow("COMMERCIAL_MEMBERSHIP_USAGE_INVALID");
    expect((await a.db.doc(`${a.root}/members/${uid}`).get()).data()?.roles).toEqual(["customer"]);
    await b.db.doc(`${b.root}/members/${uid}`).update({ commercialContribution: { schemaVersion: 1, customer: false, trainer: false } });
    await expect(action(b, uid, "deactivate")).rejects.toThrow("COMMERCIAL_MEMBERSHIP_USAGE_INVALID");
    expect(await counts(b)).toMatchObject({ activeCustomers: 1 });
  });
});
