import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Principal } from "../lib/auth/server";
import { hashInvitationSecret } from "../lib/team-logic";

const mocks = vi.hoisted(() => ({ send: vi.fn(), close: vi.fn(), transport: vi.fn(), db: vi.fn() }));
vi.mock("nodemailer", () => ({ default: { createTransport: mocks.transport } }));
vi.mock("../lib/firebase/admin", () => ({ getAdminDb: mocks.db }));
vi.mock("../lib/firebase/reads", () => ({ withFirestoreQuota: (fn: () => unknown) => fn() }));
import { emailTeamInvitation, invitationOrigin } from "../lib/invitation-email";
import { invitationEmailTemplate } from "../lib/invitation-email-template";

const owner: Principal = { uid: "owner", studioId: "studio", roles: ["owner"], workspace: "/studio", email: "owner@example.test", superAdmin: false };
const path = "studios/studio/invitations/invite";
const secret = "test-only-high-entropy-token";
type RecordData = Record<string, unknown>;
let records: Map<string, RecordData>;
let counter: number;

beforeEach(() => {
  vi.clearAllMocks(); counter = 0;
  for (const [key, value] of Object.entries({ SMTP_HOST: "smtp.example.test", SMTP_PORT: "465", SMTP_USER: "sender@example.test", SMTP_PASSWORD: "test-only", APP_URL: "https://app.example.test" })) vi.stubEnv(key, value);
  records = new Map([
    ["studios/studio", { status: "active", name: "Sun Studio" }],
    ["studios/studio/members/owner", { status: "active", roles: ["owner"] }],
    [path, { status: "pending", email: "person@example.test", displayName: "Maya", roles: ["customer"], tokenHash: hashInvitationSecret(secret), expiresAt: { toMillis: () => Date.now() + 86400000, toDate: () => new Date("2026-12-11T00:00:00Z") } }],
  ]);
  // Apply writes only when a transaction callback succeeds; model timestamp resolution.
  mocks.db.mockReturnValue({
    doc: (id: string) => ({ path: id }),
    collection: (id: string) => ({ doc: () => ({ path: `${id}/attempt-${++counter}`, id: `attempt-${counter}` }) }),
    runTransaction: async (fn: (tx: unknown) => Promise<unknown>) => {
      const writes: (() => void)[] = [];
      const stage = (ref: { path: string }, value: RecordData) => writes.push(() => {
        const resolved = JSON.parse(JSON.stringify(value, (_key, v) => v?.constructor?.name === "ServerTimestampTransform" ? "server-time" : v));
        records.set(ref.path, { ...records.get(ref.path), ...resolved });
      });
      const result = await fn({ get: async (ref: { path: string }) => ({ exists: records.has(ref.path), data: () => records.get(ref.path) }), update: stage, set: stage });
      writes.forEach((write) => write()); return result;
    },
  });
  mocks.transport.mockReturnValue({ sendMail: mocks.send, close: mocks.close });
  mocks.send.mockResolvedValue({ accepted: ["person@example.test"] });
});
afterEach(() => vi.unstubAllEnvs());

describe("invitation SMTP delivery", () => {
  it.each(["customer", "staff", "trainer"])("emails the persisted %s recipient after claiming the committed invitation", async (role) => {
    records.get(path)!.roles = [role];
    mocks.send.mockImplementation(async () => {
      expect(records.get(path)?.emailDelivery).toMatchObject({ status: "attempting" });
      return { accepted: ["person@example.test"] };
    });
    expect(await emailTeamInvitation(owner, "invite", secret)).toBe(true);
    expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({ to: "person@example.test", html: expect.stringContaining("Accept Invitation"), text: expect.stringContaining("https://app.example.test/invite/invite?token="), disableFileAccess: true, disableUrlAccess: true }));
    expect(mocks.transport).toHaveBeenCalledWith(expect.objectContaining({ secure: true }));
    expect(records.get(path)?.emailDelivery).toMatchObject({ status: "submitted" });
    expect(mocks.close).toHaveBeenCalledOnce();
    expect(JSON.stringify([...records])).not.toContain(secret);
  });
  it.each(["reject", "timeout", "not-accepted", "missing-config"])("retains the invitation and records unconfirmed on %s", async (failure) => {
    if (failure === "missing-config") vi.stubEnv("SMTP_PASSWORD", "");
    else if (failure === "not-accepted") mocks.send.mockResolvedValue({ accepted: ["wrong@example.test"] });
    else mocks.send.mockRejectedValue(new Error(`private provider details ${secret}`));
    expect(await emailTeamInvitation(owner, "invite", secret)).toBe(false);
    expect(records.get(path)).toMatchObject({ status: "pending", emailDelivery: { status: "unconfirmed" } });
    expect(JSON.stringify([...records])).not.toContain("private provider details");
    expect(JSON.stringify([...records])).not.toContain(secret);
    expect([...records.keys()].filter((key) => key.includes("/invitations/"))).toHaveLength(1);
  });
  it("does not resend an already attempted token, including an uncertain attempt", async () => {
    expect(await emailTeamInvitation(owner, "invite", secret)).toBe(true);
    expect(await emailTeamInvitation(owner, "invite", secret)).toBe(true);
    expect(mocks.send).toHaveBeenCalledOnce();
    records.get(path)!.emailDelivery = { status: "unconfirmed" };
    expect(await emailTeamInvitation(owner, "invite", secret)).toBe(false);
    expect(mocks.send).toHaveBeenCalledOnce();
  });
  it.each(["missing", "expired", "revoked", "accepted", "wrong-token", "inactive-owner", "inactive-studio"])("does not send or change delivery state for %s", async (state) => {
    if (state === "missing") records.delete(path);
    else if (state === "expired") records.get(path)!.expiresAt = { toMillis: () => Date.now() };
    else if (state === "wrong-token") records.get(path)!.tokenHash = "wrong";
    else if (state === "inactive-owner") records.get("studios/studio/members/owner")!.status = "inactive";
    else if (state === "inactive-studio") records.get("studios/studio")!.status = "inactive";
    else records.get(path)!.status = state;
    expect(await emailTeamInvitation(owner, "invite", secret)).toBe(false);
    expect(mocks.send).not.toHaveBeenCalled();
    expect(records.get(path)?.emailDelivery).toBeUndefined();
  });
  it("preserves a resend's status when the original SMTP attempt finishes late", async () => {
    const replacement = "replacement-test-token";
    mocks.send.mockImplementationOnce(async () => {
      records.get(path)!.tokenHash = hashInvitationSecret(replacement);
      records.get(path)!.emailDelivery = { status: "not_attempted" };
      expect(await emailTeamInvitation(owner, "invite", replacement)).toBe(true);
      throw new Error("original send timed out");
    });
    expect(await emailTeamInvitation(owner, "invite", secret)).toBe(false);
    expect(records.get(path)?.emailDelivery).toMatchObject({ status: "submitted", attemptId: "attempt-2" });
    expect([...records.values()].filter((data) => data.action === "membership.invitation_email").map((data) => data.result)).toEqual(["unconfirmed", "submitted"]);
  });
  it("uses STARTTLS on submission ports", async () => {
    vi.stubEnv("SMTP_PORT", "587");
    await emailTeamInvitation(owner, "invite", secret);
    expect(mocks.transport).toHaveBeenCalledWith(expect.objectContaining({ secure: false, requireTLS: true }));
  });
  it("rejects insecure application origins", () => {
    vi.stubEnv("APP_URL", "http://app.example.test");
    expect(() => invitationOrigin()).toThrow("HTTPS");
  });
});

describe("role-specific invitation templates", () => {
  const input = { studioName: "Sun Studio", name: "Maya", email: "person@example.test", roles: ["customer"], applicationUrl: "https://app.example.test", invitationUrl: "https://app.example.test/invite/id?token=test", expiresAt: new Date("2026-12-11T00:00:00Z") };
  it.each([["customer", "Customer", "book sessions"], ["staff", "Staff", "daily operations"], ["trainer", "Trainer", "assigned classes"]])("personalizes the %s welcome", (role, label, welcome) => {
    const mail = invitationEmailTemplate({ ...input, roles: [role] });
    for (const content of [mail.text, mail.html]) {
      for (const value of ["Hi Maya,", "Sun Studio", label, welcome, "Accept Invitation", input.applicationUrl, "2026-12-11", input.email]) expect(content).toContain(value);
    }
  });
  it("includes every assigned role in one email and escapes untrusted content", () => {
    const mail = invitationEmailTemplate({ ...input, name: '<script>"Maya"</script>', studioName: "<Studio>\r\nHeader", roles: ["customer", "trainer", "staff"] });
    expect(mail.html).not.toContain("<script>");
    expect(mail.html).toContain("&lt;script&gt;");
    expect(mail.text).toContain("Customer, Trainer, Staff");
    expect(mail.subject).not.toMatch(/[\r\n]/);
    expect(invitationEmailTemplate({ ...input, name: " " }).text).toMatch(/^Hello,/);
  });
});
