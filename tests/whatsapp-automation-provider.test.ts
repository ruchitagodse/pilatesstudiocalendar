import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { sendAutomationTemplate } from "@/lib/whatsapp/automation-provider";
import { accounts, type WhatsAppAccount } from "@/lib/whatsapp/config";

const account: WhatsAppAccount = { studioId: "a", phoneNumberId: "123", accessToken: "test-secret", appSecret: "test", verifyToken: "test-verify-token-long", graphVersion: "v27.0", displayNumber: "test", templates: [{ name: "auto_temp", language: "en", parameters: 2 }] };
beforeEach(() => { vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => Response.json({ messages: [{ id: "wamid.test" }] }))); vi.stubEnv("WHATSAPP_AUTOMATION_TEMPLATE", "auto_temp"); vi.stubEnv("WHATSAPP_STUDIO_ID", ""); vi.stubEnv("WHATSAPP_STUDIO_ACCOUNTS", "[]"); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
it("sends exactly two positional body parameters using the configured account", async () => {
  expect(await sendAutomationTemplate(account, "919999999999", "Ananya", "Your class starts soon.")).toEqual({ state: "accepted", providerMessageId: "wamid.test" });
  const [url, init] = vi.mocked(fetch).mock.calls[0];
  expect(url).toBe("https://graph.facebook.com/v27.0/123/messages");
  expect(JSON.parse(init!.body as string).template.components[0].parameters).toEqual([{ type: "text", text: "Ananya" }, { type: "text", text: "Your class starts soon." }]);
});
it("never retries ambiguous, rejected or malformed provider responses", async () => {
  for (const response of [new Response("error", { status: 503 }), Response.json({ error: { message: "sensitive" } }, { status: 429 }), Response.json({})]) {
    vi.mocked(fetch).mockResolvedValueOnce(response);
    const result = await sendAutomationTemplate(account, "919999999999", "A", "B");
    expect(result.state).toBe(response.status === 429 ? "failed" : "unknown");
    expect(JSON.stringify(result)).not.toContain("sensitive");
  }
  expect(fetch).toHaveBeenCalledTimes(3);
});
it("does not contact Meta for an unconfigured template", async () => {
  expect((await sendAutomationTemplate({ ...account, templates: [] }, "919999999999", "A", "B")).code).toBe("template_not_configured");
  expect(fetch).not.toHaveBeenCalled();
});
it("does not make flat credentials a global studio fallback", () => {
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "123");
  expect(accounts()).toEqual([]);
  vi.stubEnv("WHATSAPP_STUDIO_ID", "studio-a");
  vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "fake"); vi.stubEnv("WHATSAPP_APP_SECRET", "fake");
  vi.stubEnv("WHATSAPP_WEBHOOK_VERIFY_TOKEN", "fake-verify-token-long"); vi.stubEnv("WHATSAPP_GRAPH_VERSION", "v27.0");
  expect(accounts().map(value => value.studioId)).toEqual(["studio-a"]);
  vi.stubEnv("WHATSAPP_STUDIO_ACCOUNTS", JSON.stringify([{ ...account, studioId: "studio-a" }]));
  expect(() => accounts()).toThrow("Duplicate WhatsApp account mapping");
});
