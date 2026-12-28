import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";

const state = vi.hoisted(() => ({ authenticated: true, inbox: vi.fn(), conversation: vi.fn(), send: vi.fn(), read: vi.fn(), receive: vi.fn() }));
vi.mock("@/lib/auth/server", () => ({ requireWorkspace: async () => { if (!state.authenticated) throw new Error("No session"); return { uid: "staff-a", studioId: "studio-a", roles: ["staff"], workspace: "/studio" }; } }));
vi.mock("@/lib/whatsapp/service", () => ({ inbox: state.inbox, conversation: state.conversation, sendMessage: state.send, markRead: state.read, receiveEvent: state.receive }));
import { GET, POST } from "@/app/api/studio/whatsapp/route";
import { GET as verify, POST as webhook } from "@/app/api/webhooks/whatsapp/route";

const account = { studioId: "studio-a", phoneNumberId: "123", displayNumber: "+911234567890", accessToken: "fake-token", appSecret: "fake-secret", verifyToken: "fake-verify-token-1234", graphVersion: "v23.0" };
beforeEach(() => { vi.clearAllMocks(); state.authenticated = true; vi.stubEnv("WHATSAPP_STUDIO_ACCOUNTS", JSON.stringify([account])); state.receive.mockResolvedValue({ messages: 0 }); });
describe("WhatsApp HTTP boundaries", () => {
  it("denies anonymous inbox and sending before touching storage or Meta", async () => {
    state.authenticated = false;
    expect((await GET(new Request("https://studio.test/api/studio/whatsapp"))).status).toBe(403);
    expect((await POST(new Request("https://studio.test/api/studio/whatsapp", { method: "POST", headers: { origin: "https://studio.test" }, body: "{}" }))).status).toBe(403);
    expect(state.inbox).not.toHaveBeenCalled(); expect(state.send).not.toHaveBeenCalled();
  });
  it("rejects cross-origin sends and malformed conversation paths", async () => {
    expect((await POST(new Request("https://studio.test/api/studio/whatsapp", { method: "POST", headers: { origin: "https://other.test" }, body: "{}" }))).status).toBe(403);
    expect((await GET(new Request("https://studio.test/api/studio/whatsapp?conversation=../../studio-b"))).status).toBe(400);
    expect(state.send).not.toHaveBeenCalled(); expect(state.conversation).not.toHaveBeenCalled();
  });
  it("verifies Meta challenges with the configured token", async () => {
    expect((await verify(new Request(`https://studio.test/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=${account.verifyToken}&hub.challenge=challenge`))).status).toBe(200);
    expect((await verify(new Request("https://studio.test/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=challenge"))).status).toBe(403);
  });
  it("rejects invalid signatures before persistence", async () => {
    const response = await webhook(new Request("https://studio.test/api/webhooks/whatsapp", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }));
    expect(response.status).toBe(401); expect(state.receive).not.toHaveBeenCalled();
  });
  it("acknowledges only after signed-event persistence and returns failure for retries", async () => {
    const body = JSON.stringify({ object: "whatsapp_business_account" });
    const headers = { "Content-Type": "application/json", "x-hub-signature-256": `sha256=${createHmac("sha256", account.appSecret).update(body).digest("hex")}` };
    const request = () => new Request("https://studio.test/api/webhooks/whatsapp", { method: "POST", headers, body });
    expect((await webhook(request())).status).toBe(200); expect(state.receive).toHaveBeenCalledTimes(1);
    state.receive.mockRejectedValueOnce(new Error("Database unavailable"));
    expect((await webhook(request())).status).toBe(500);
  });
  it("routes a signed event only to accounts for that app secret", async () => {
    vi.stubEnv("WHATSAPP_STUDIO_ACCOUNTS", JSON.stringify([account, { ...account, studioId: "studio-b", phoneNumberId: "456", appSecret: "another-secret" }]));
    const body = "{}";
    await webhook(new Request("https://studio.test/api/webhooks/whatsapp", { method: "POST", headers: { "Content-Type": "application/json", "x-hub-signature-256": `sha256=${createHmac("sha256", account.appSecret).update(body).digest("hex")}` }, body }));
    expect(state.receive).toHaveBeenCalledTimes(1);
    expect(state.receive.mock.calls[0][0].studioId).toBe("studio-a");
  });
});
