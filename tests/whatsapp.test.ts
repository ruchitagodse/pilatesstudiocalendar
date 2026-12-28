import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import { parseAccounts } from "@/lib/whatsapp/config";
import { assertWhatsAppAuthority, deliveryState, keyFor, replyOpen } from "@/lib/whatsapp/logic";
import { inspectWhatsAppEvent, verifyWhatsAppSignature } from "@/lib/whatsapp/webhook";
import type { Principal } from "@/lib/auth/server";

const memory = vi.hoisted(() => ({ rows: new Map<string, Record<string, unknown>>(), failReservation: false, failFinalization: false }));
vi.mock("@/lib/firebase/reads", () => ({ readQuery: (q: { get: () => unknown }) => q.get(), withFirestoreQuota: (fn: () => unknown) => fn() }));
vi.mock("@/lib/firebase/admin", () => {
  type Ref = { path: string };
  const snapshot = (r: Ref) => ({ exists: memory.rows.has(r.path), data: () => memory.rows.get(r.path) });
  const ref = (path: string): object => ({ path, collection: (name: string) => ({ doc: (id: string) => ref(`${path}/${name}/${id}`) }), get: async () => snapshot({ path }) });
  const writer = (writes: (() => void)[]) => ({
    create: (r: Ref, data: Record<string, unknown>) => writes.push(() => { if (memory.rows.has(r.path)) throw new Error("Duplicate"); memory.rows.set(r.path, data); }),
    set: (r: Ref, data: Record<string, unknown>, options?: { merge: boolean }) => writes.push(() => memory.rows.set(r.path, options?.merge ? { ...memory.rows.get(r.path), ...data } : data)),
    update: (r: Ref, data: Record<string, unknown>) => writes.push(() => memory.rows.set(r.path, { ...memory.rows.get(r.path), ...data })),
  });
  return { getAdminDb: () => ({ doc: ref,
    runTransaction: async (fn: (tx: object) => Promise<unknown>) => {
      const writes: (() => void)[] = [];
      const result = await fn({ get: async (r: Ref) => snapshot(r), ...writer(writes) });
      if (memory.failReservation) throw new Error("Database unavailable");
      writes.forEach(w => w()); return result;
    },
    batch: () => { const writes: (() => void)[] = []; return { ...writer(writes), commit: async () => { if (memory.failFinalization) throw new Error("Database unavailable"); writes.forEach(w => w()); } }; },
  }) };
});
import { receiveEvent, sendMessage as realSendMessage, conversation, markRead } from "@/lib/whatsapp/service";

import { seedMemoryReceipt } from "./memory-operation-receipt";
import { changeAutomationSetting, readAutomationSettings } from "@/lib/whatsapp/automation-service";
import { automationEnabled, resolveAutomationSettings, automationKeys } from "@/lib/whatsapp/automation-settings";
import { changeAutomationAccess } from "@/lib/whatsapp/automation-access-service";
import { resolveAutomationAccess } from "@/lib/whatsapp/automation-access";
async function sendMessage(actor: Principal, raw: Parameters<typeof realSendMessage>[1]) {
  await seedMemoryReceipt(memory.rows, actor, "whatsapp.send", raw as Record<string, unknown>);
  return realSendMessage(actor, raw);
}

const account = { studioId: "studio-a", phoneNumberId: "12345", displayNumber: "+919876543210", accessToken: "fake-token", appSecret: "fake-secret", verifyToken: "fake-verify-token-1234", graphVersion: "v23.0", templates: [{ name: "studio_update", language: "en", parameters: 1 }] };
const actor: Principal = { uid: "staff-a", email: null, studioId: "studio-a", roles: ["staff"], workspace: "/studio", superAdmin: false };
const intent = { requestId: "b74347b0-9255-45e8-a706-af4f94489f74", to: "919876543210", templateName: "studio_update", parameters: ["Class update"], consent: true };
const owner: Principal = { ...actor, uid: "owner-a", roles: ["owner"] };
const change = { requestId: "d74347b0-9255-45e8-a706-af4f94489f74", revision: 0, key: "enabled", value: true };
function event(phone = "12345") { return { object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: phone }, contacts: [{ wa_id: "919876543210", profile: { name: "Customer" } }], messages: [{ id: "wamid.incoming", from: "919876543210", timestamp: String(Math.floor(Date.now() / 1000)), type: "text", text: { body: "Hello" } }] } }] }] }; }
beforeEach(() => {
  memory.rows.clear(); memory.failReservation = false; memory.failFinalization = false;
  memory.rows.set("studios/studio-a", { status: "active", whatsappAutomationAccess: { enabled: true, revision: 1, enabledSinceMs: 0 } });
  memory.rows.set("studios/studio-a/members/staff-a", { status: "active", roles: ["staff"] });
  memory.rows.set("studios/studio-a/members/owner-a", { status: "active", roles: ["owner"] });
  vi.stubEnv("WHATSAPP_STUDIO_ACCOUNTS", JSON.stringify([account]));
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ messages: [{ id: "wamid.outgoing" }] })));
});

describe("studio WhatsApp automation settings", () => {
  it("defaults platform access off and blocks owners without access, including replay", async () => {
    expect(resolveAutomationAccess(undefined).enabled).toBe(false);
    expect(resolveAutomationAccess({ whatsappAutomationAccess: { enabled: "true" } }).enabled).toBe(false);
    await changeAutomationSetting(owner, change);
    memory.rows.set("studios/studio-a", { status: "active" });
    expect(await readAutomationSettings(owner)).toMatchObject({ accessGranted: false, canEdit: false, isOwner: true });
    await expect(changeAutomationSetting(owner, change)).rejects.toThrow("disabled by Super Admin");
    await expect(changeAutomationSetting(owner, { ...change, requestId: crypto.randomUUID(), revision: 1, value: false })).rejects.toThrow("disabled by Super Admin");
  });
  it("requires current platform authority, isolates studios and audits versioned access changes", async () => {
    const platform: Principal = { ...owner, uid: "platform", studioId: null, workspace: "/super-admin", superAdmin: true };
    const input = { studioId: "studio-a", requestId: crypto.randomUUID(), revision: 1, enabled: false };
    await expect(changeAutomationAccess(owner, input)).rejects.toThrow("FORBIDDEN_SUPER_ADMIN");
    await expect(changeAutomationAccess(platform, input)).rejects.toThrow("FORBIDDEN_SUPER_ADMIN");
    memory.rows.set("platformAdmins/platform", { status: "active" });
    memory.rows.set("studios/studio-b", { status: "active" });
    const settings = { enabled: true, membershipRenewals: true };
    memory.rows.set("studios/studio-a/settings/whatsappAutomation", settings);
    const result = await changeAutomationAccess(platform, input);
    expect(result.access).toMatchObject({ enabled: false, revision: 2 });
    expect(memory.rows.get("studios/studio-a/settings/whatsappAutomation")).toEqual(settings);
    expect(resolveAutomationAccess(memory.rows.get("studios/studio-b")).enabled).toBe(false);
    expect(memory.rows.get(`platformAuditEvents/whatsapp-access-${input.requestId}`)?.actorUid).toBe("platform");
    expect((await changeAutomationAccess(platform, input)).access.revision).toBe(2);
    await expect(changeAutomationAccess(platform, { ...input, enabled: true })).rejects.toThrow("Request ID already used");
    await expect(changeAutomationAccess(platform, { ...input, requestId: crypto.randomUUID() })).rejects.toThrow("Settings changed");
    const grant = await changeAutomationAccess(platform, { ...input, requestId: crypto.randomUUID(), revision: 2, enabled: true });
    expect(grant.access.enabledSinceMs).toBeGreaterThan(0);
    expect((await readAutomationSettings(owner)).canEdit).toBe(true);
    memory.rows.set("platformAdmins/platform", { status: "inactive" });
    await expect(changeAutomationAccess(platform, input)).rejects.toThrow("FORBIDDEN_SUPER_ADMIN");
  });
  it("defaults missing and malformed flags to Off; both switches must be true", async () => {
    const defaults = Object.fromEntries(automationKeys.map(key => [key, false]));
    expect((await readAutomationSettings(actor))).toEqual({ settings: defaults, revision: 0, canEdit: false, accessGranted: true, isOwner: false });
    expect(resolveAutomationSettings({ enabled: "true", bookingReminders: 1 })).toEqual(defaults);
    for (const kind of ["bookingReminders", "waitlistConfirmations", "classCancellationAlerts"] as const) {
      expect(automationEnabled({ [kind]: true }, kind)).toBe(false);
      expect(automationEnabled({ enabled: true }, kind)).toBe(false);
      expect(automationEnabled({ enabled: true, [kind]: true }, kind)).toBe(true);
    }
  });
  it("saves studio-owned switches and audit atomically, preserving individual preferences when master is off", async () => {
    await changeAutomationSetting(owner, { ...change, key: "bookingReminders" });
    await changeAutomationSetting(owner, { ...change, requestId: "e74347b0-9255-45e8-a706-af4f94489f74", revision: 1 });
    await changeAutomationSetting(owner, { ...change, requestId: "f74347b0-9255-45e8-a706-af4f94489f74", revision: 2, value: false });
    const current = await readAutomationSettings(owner);
    expect(current.settings).toMatchObject({ enabled: false, bookingReminders: true });
    expect(automationEnabled(current.settings, "bookingReminders")).toBe(false);
    expect([...memory.rows.keys()].filter(key => key.includes("/auditEvents/whatsapp-automation-"))).toHaveLength(3);
    expect([...memory.rows.keys()].some(key => key.startsWith("studios/studio-b/"))).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("rejects staff edits, revoked owners, inactive studios and platform authority alone", async () => {
    await expect(changeAutomationSetting(actor, change)).rejects.toThrow("Access denied");
    memory.rows.set("studios/studio-a/members/owner-a", { status: "active", roles: ["staff"] });
    await expect(changeAutomationSetting(owner, change)).rejects.toThrow("Access denied");
    memory.rows.set("studios/studio-a", { status: "inactive" });
    await expect(readAutomationSettings(actor)).rejects.toThrow("INACTIVE_STUDIO");
    await expect(readAutomationSettings({ ...owner, studioId: null, workspace: "/super-admin", superAdmin: true })).rejects.toThrow();
  });
  it("rejects cross-tenant authority and client-supplied tenant IDs", async () => {
    await expect(readAutomationSettings({ ...owner, studioId: "studio-b" })).rejects.toThrow();
    await expect(changeAutomationSetting(owner, { ...change, studioId: "studio-b" })).rejects.toThrow();
  });
  it("deduplicates retries and rejects stale or conflicting changes", async () => {
    await changeAutomationSetting(owner, change);
    await changeAutomationSetting(owner, change);
    expect((await readAutomationSettings(owner)).revision).toBe(1);
    await expect(changeAutomationSetting(owner, { ...change, value: false })).rejects.toThrow("Request ID already used");
    await expect(changeAutomationSetting(owner, { ...change, requestId: "e74347b0-9255-45e8-a706-af4f94489f74" })).rejects.toThrow("Settings changed");
    await changeAutomationSetting(owner, { ...change, requestId: "e74347b0-9255-45e8-a706-af4f94489f74", revision: 1, value: false });
    expect((await changeAutomationSetting(owner, change)).settings.enabled).toBe(false);
  });
  it("persists neither settings nor audit when the transaction fails", async () => {
    memory.failReservation = true;
    await expect(changeAutomationSetting(owner, change)).rejects.toThrow("Database unavailable");
    expect(memory.rows.has("studios/studio-a/settings/whatsappAutomation")).toBe(false);
    expect([...memory.rows.keys()].some(key => key.includes("whatsapp-automation-"))).toBe(false);
  });
});
describe("WhatsApp tenant and provider boundaries", () => {
  it("rejects duplicate studio or phone mappings and invalid versions", () => {
    expect(() => parseAccounts(JSON.stringify([account, { ...account, studioId: "studio-b" }]))).toThrow();
    expect(() => parseAccounts(JSON.stringify([account, { ...account, phoneNumberId: "999" }]))).toThrow();
    expect(() => parseAccounts(JSON.stringify([{ ...account, graphVersion: "https://bad" }]))).toThrow();
  });
  it("allows staff/owner only and blocks inactive access and platform authority alone", () => {
    expect(assertWhatsAppAuthority(actor)).toBe("studio-a");
    for (const candidate of [{ ...actor, roles: ["customer"] }, { ...actor, roles: ["trainer"] }, { ...actor, roles: [], studioId: null }, { ...actor, workspace: "/access-denied" }]) expect(() => assertWhatsAppAuthority(candidate)).toThrow();
  });
  it("cannot read another studio's conversation using its identifier", async () => {
    const id = keyFor("foreign-chat"); memory.rows.set(`studios/studio-b/whatsappConversations/${id}`, { to: intent.to });
    await expect(conversation(actor, id)).rejects.toThrow("Conversation not found");
  });
  it("closes the reply window at exactly 24 hours and rejects future timestamps", () => {
    expect(replyOpen(1000, 86400999)).toBe(true);
    expect(replyOpen(1000, 86401000)).toBe(false);
    expect(replyOpen(2000, 1000)).toBe(false);
  });
  it("verifies the exact body and rejects another app signature", () => {
    const body = Buffer.from(JSON.stringify(event()));
    const signature = `sha256=${createHmac("sha256", account.appSecret).update(body).digest("hex")}`;
    expect(verifyWhatsAppSignature(body, signature, account.appSecret)).toBe(true);
    expect(verifyWhatsAppSignature(Buffer.from("{}"), signature, account.appSecret)).toBe(false);
    expect(verifyWhatsAppSignature(body, signature, "another-app")).toBe(false);
  });
  it("routes only the configured phone and deduplicates inbound events without resetting read state", async () => {
    expect(inspectWhatsAppEvent(event("99999"), account.phoneNumberId).messages).toHaveLength(0);
    const payload = event(); await receiveEvent(account, payload);
    const path = `studios/studio-a/whatsappConversations/${keyFor(`${account.phoneNumberId}:${intent.to}`)}`;
    expect(memory.rows.get(path)?.unread).toBe(1);
    memory.rows.set(path, { ...memory.rows.get(path), unread: 0 });
    await receiveEvent(account, payload);
    expect(memory.rows.get(path)?.unread).toBe(0);
    expect([...memory.rows.keys()].some(p => p.startsWith("studios/studio-b/"))).toBe(false);
  });
  it("does not persist incoming events for an inactive studio", async () => {
    memory.rows.set("studios/studio-a", { status: "deactivated" }); await receiveEvent(account, event());
    expect([...memory.rows.keys()].some(p => p.includes("whatsappConversations"))).toBe(false);
  });
  it("does not clear unread for a delayed arrival after the loaded snapshot", async () => {
    const id = keyFor(`${account.phoneNumberId}:${intent.to}`);
    const path = `studios/studio-a/whatsappConversations/${id}`;
    await receiveEvent(account, event());
    const loaded = memory.rows.get(path)!;
    const delayed = event(); delayed.entry[0].changes[0].value.messages[0].id = "wamid.delayed";
    delayed.entry[0].changes[0].value.messages[0].timestamp = String(Math.floor(Date.now() / 1000) - 60);
    await receiveEvent(account, delayed);
    await markRead(actor, id, loaded.lastInboundId as string, loaded.readVersion as number);
    expect(memory.rows.get(path)?.unread).toBe(2);
    await markRead(actor, id, loaded.lastInboundId as string, memory.rows.get(path)?.readVersion as number);
    expect(memory.rows.get(path)?.unread).toBe(0);
  });
  it("preserves delivered/read evidence across delayed failure callbacks", () => {
    expect(deliveryState("read", "failed")).toBe("read");
    expect(deliveryState("delivered", "sent")).toBe("delivered");
    expect(deliveryState("failed", "delivered")).toBe("delivered");
  });
});
describe("durable WhatsApp send intent", () => {
  it("sends once for a retried template and rejects a changed intent", async () => {
    expect((await sendMessage(actor, intent)).message).toBe("accepted");
    await sendMessage(actor, intent);
    expect(fetch).toHaveBeenCalledTimes(1);
    await expect(sendMessage(actor, { ...intent, to: "919876543211" })).rejects.toThrow("OPERATION_INTENT_CONFLICT");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("never sends if durable reservation fails", async () => {
    memory.failReservation = true;
    await expect(sendMessage(actor, intent)).rejects.toThrow("Database unavailable");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("never sends again when Meta accepts but finalization fails", async () => {
    memory.failFinalization = true;
    expect((await sendMessage(actor, intent)).message).toBe("unknown");
    memory.failFinalization = false;
    expect((await sendMessage(actor, intent)).message).toBe("sending");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("does not resend a timeout or server-error outcome", async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new Error("Timeout"));
    expect((await sendMessage(actor, intent)).message).toBe("unknown");
    expect((await sendMessage(actor, intent)).message).toBe("unknown");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("rechecks active membership before sending, even with an old principal", async () => {
    memory.rows.set("studios/studio-a/members/staff-a", { status: "inactive", roles: ["staff"] });
    await expect(sendMessage(actor, intent)).rejects.toThrow("Access denied"); expect(fetch).not.toHaveBeenCalled();
  });
  it("requires configured templates, consent, and a live reply window", async () => {
    await expect(sendMessage(actor, { ...intent, consent: false })).rejects.toThrow();
    await expect(sendMessage(actor, { ...intent, templateName: "unknown" })).rejects.toThrow("configured template");
    await expect(sendMessage(actor, { ...intent, requestId: "c74347b0-9255-45e8-a706-af4f94489f74", templateName: undefined, parameters: [], body: "Hello" })).rejects.toThrow("reply window");
    expect(fetch).not.toHaveBeenCalled();
    const path = `studios/studio-a/whatsappConversations/${keyFor(`${account.phoneNumberId}:${intent.to}`)}`;
    memory.rows.set(path, { phoneNumberId: account.phoneNumberId, lastInboundAt: Timestamp.now() });
    expect((await sendMessage(actor, { ...intent, requestId: "c74347b0-9255-45e8-a706-af4f94489f74", templateName: undefined, parameters: [], body: "Hello" })).message).toBe("accepted");
  });
});
