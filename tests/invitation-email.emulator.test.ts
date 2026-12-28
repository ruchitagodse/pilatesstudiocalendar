import { randomUUID } from "node:crypto";
import { initializeApp, deleteApp, type App } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Principal } from "../lib/auth/server";
import * as admin from "../lib/firebase/admin";
import { issueOperation } from "../lib/operation-receipts";
import { acceptTeamInvitation, createTeamInvitation, getInvitationPreview, reissueTeamInvitation } from "../lib/team";
import { emailTeamInvitation } from "../lib/invitation-email";
import { invitationTokenMatches } from "../lib/team-logic";
const smtp = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("nodemailer", () => ({ default: { createTransport: () => ({ sendMail: smtp.send, close: vi.fn() }) } }));
const enabled = /^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? "");

describe.skipIf(!enabled)("invitation creation and SMTP integration (local emulator only)", () => {
  let app: App;
  beforeAll(() => { app = initializeApp({ projectId: "demo-studioflow" }, `invitation-email-${randomUUID()}`); });
  afterAll(async () => { if (app) await deleteApp(app); });
  beforeEach(() => {
    vi.stubEnv("SMTP_HOST", "smtp.example.test"); vi.stubEnv("SMTP_USER", "sender@example.test"); vi.stubEnv("SMTP_PASSWORD", "test-only"); vi.stubEnv("APP_URL", "https://app.example.test");
    smtp.send.mockReset().mockResolvedValue({ accepted: ["maya@example.test"] });
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });
  async function fixture(role: string) {
    const db = getFirestore(app), studioId = `email-${randomUUID()}`, root = `studios/${studioId}`;
    vi.spyOn(admin, "getAdminDb").mockReturnValue(db);
    vi.spyOn(admin, "getAdminAuth").mockReturnValue({ getUserByEmail: vi.fn().mockRejectedValue({ code: "auth/user-not-found" }) } as unknown as ReturnType<typeof admin.getAdminAuth>);
    const owner: Principal = { uid: "owner", studioId, roles: ["owner"], workspace: "/studio", email: "owner@example.test", superAdmin: false };
    await db.doc(root).set({ status: "active", name: "Sun Studio" });
    await db.doc(`${root}/members/owner`).set({ status: "active", roles: ["owner"] });
    const request = { email: "maya@example.test", displayName: "Maya", roles: [role] };
    const operationId = await issueOperation(owner, "invitation.create", request);
    const input = { ...request, operationId };
    const made = await createTeamInvitation(owner, input);
    return { db, root, owner, input, made, ref: db.doc(`${root}/invitations/${made.invitationId}`) };
  }
  it.each(["customer", "staff", "trainer"])("creates and emails one %s invitation without persisting its secret", async (role) => {
    const f = await fixture(role);
    expect((await f.ref.get()).data()?.status).toBe("pending");
    expect(await emailTeamInvitation(f.owner, f.made.invitationId, f.made.secret!)).toBe(true);
    expect((await f.ref.get()).data()?.emailDelivery.status).toBe("submitted");
    expect(await createTeamInvitation(f.owner, f.input)).toMatchObject({ secret: null });
    expect(smtp.send).toHaveBeenCalledOnce();
    expect((await f.db.collection(`${f.root}/invitations`).get()).size).toBe(1);
    expect(JSON.stringify((await f.ref.get()).data())).not.toContain(f.made.secret!);
    const duplicate = { ...f.input, operationId: await issueOperation(f.owner, "invitation.create", f.input) };
    await expect(createTeamInvitation(f.owner, duplicate)).rejects.toThrow("DUPLICATE_ACTIVE_INVITATION");
  });
  it("recovers from SMTP failure by reissuing the same invitation and invalidating the old token", async () => {
    const f = await fixture("trainer");
    smtp.send.mockRejectedValueOnce(new Error("test SMTP failure"));
    expect(await emailTeamInvitation(f.owner, f.made.invitationId, f.made.secret!)).toBe(false);
    expect((await f.ref.get()).data()).toMatchObject({ status: "pending", emailDelivery: { status: "unconfirmed" } });
    const request = { invitationId: f.made.invitationId };
    const input = { ...request, operationId: await issueOperation(f.owner, "invitation.reissue", request) };
    const replacement = await reissueTeamInvitation(f.owner, input);
    expect((await f.ref.get()).data()?.emailDelivery.status).toBe("not_attempted");
    expect(invitationTokenMatches(f.made.secret!, (await f.ref.get()).data()!.tokenHash)).toBe(false);
    expect(await emailTeamInvitation(f.owner, replacement.invitationId, replacement.secret!)).toBe(true);
    expect(await reissueTeamInvitation(f.owner, input)).toMatchObject({ secret: null });
    expect(smtp.send).toHaveBeenCalledTimes(2);
    expect((await f.db.collection(`${f.root}/invitations`).get()).size).toBe(1);
    expect((await f.db.collection(`${f.root}/auditEvents`).where("action", "==", "membership.invitation_email").get()).docs.map((doc) => doc.data().result).sort()).toEqual(["submitted", "unconfirmed"]);
  });
  it("claims concurrent send requests transactionally and contacts SMTP once", async () => {
    const f = await fixture("customer");
    await Promise.all([emailTeamInvitation(f.owner, f.made.invitationId, f.made.secret!), emailTeamInvitation(f.owner, f.made.invitationId, f.made.secret!)]);
    expect(smtp.send).toHaveBeenCalledOnce();
    expect((await f.ref.get()).data()?.emailDelivery.status).toBe("submitted");
  });
  it.each(["customer", "staff", "trainer"])("accepts only the resent email-bound %s invitation and accounts for its membership once", async (role) => {
    const f = await fixture(role), actor = { uid: `invitee-${randomUUID()}`, email: "maya@example.test" };
    expect(await emailTeamInvitation(f.owner, f.made.invitationId, f.made.secret!)).toBe(true);
    await expect(acceptTeamInvitation({ ...actor, email: "wrong@example.test" }, f.made.invitationId, f.made.secret!)).rejects.toThrow("INVITATION_RECIPIENT_MISMATCH");
    expect((await f.db.doc(`${f.root}/members/${actor.uid}`).get()).exists).toBe(false);
    const request = { invitationId: f.made.invitationId };
    const replacement = await reissueTeamInvitation(f.owner, { ...request, operationId: await issueOperation(f.owner, "invitation.reissue", request) });
    expect(await emailTeamInvitation(f.owner, replacement.invitationId, replacement.secret!)).toBe(true);
    expect(await getInvitationPreview(f.made.invitationId, f.made.secret!)).toBeNull();
    await expect(acceptTeamInvitation(actor, f.made.invitationId, f.made.secret!)).rejects.toThrow("INVALID_INVITATION");
    expect(await acceptTeamInvitation(actor, replacement.invitationId, replacement.secret!)).toBe(f.owner.studioId);
    expect((await f.ref.get()).data()).toMatchObject({ status: "accepted", acceptedBy: actor.uid });
    expect((await f.db.doc(`${f.root}/members/${actor.uid}`).get()).data()).toMatchObject({ status: "active", email: actor.email, roles: [role] });
    expect((await f.db.doc(`userMemberships/${actor.uid}`).get()).data()).toMatchObject({ studioId: f.owner.studioId, status: "active", roles: [role] });
    const usage = f.db.doc(`${f.root}/usage/current`), before = (await usage.get()).data();
    expect(before).toMatchObject({ activeCustomers: role === "customer" ? 1 : 0, activeTrainers: role === "trainer" ? 1 : 0 });
    await expect(acceptTeamInvitation(actor, replacement.invitationId, replacement.secret!)).rejects.toThrow("USED_INVITATION");
    expect((await usage.get()).data()).toEqual(before);
    expect((await f.db.collection(`${f.root}/invitations`).get()).size).toBe(1);
    expect(smtp.send).toHaveBeenCalledTimes(2);
  });
});
