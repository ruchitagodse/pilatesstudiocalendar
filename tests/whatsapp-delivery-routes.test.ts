import { beforeEach, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ session: true, contact: vi.fn(), save: vi.fn(), process: vi.fn(), expiry: vi.fn() }));
vi.mock("@/lib/auth/server", () => ({ requireWorkspace: async (workspace: string) => {
  if (!state.session) throw new Error("No session");
  return { uid: "customer", studioId: "studio-a", roles: ["customer"], workspace };
} }));
vi.mock("@/lib/whatsapp/contact-service", () => ({ customerWhatsAppContact: state.contact, saveCustomerWhatsAppContact: state.save }));
vi.mock("@/lib/whatsapp/automation-worker", () => ({ processAutomationStudio: state.process }));
vi.mock("@/lib/whatsapp/expiry-worker", () => ({ processExpiryStudio: state.expiry }));
vi.mock("@/lib/whatsapp/config", () => ({ accounts: () => [{ studioId: "studio-a" }, { studioId: "studio-b" }] }));
import { GET as contact, PUT as save } from "@/app/api/customer/whatsapp/route";
import { GET as worker } from "@/app/api/internal/whatsapp-automations/route";
import { GET as expiry } from "@/app/api/internal/whatsapp-expiry/route";
beforeEach(() => { vi.clearAllMocks(); state.session = true; state.process.mockResolvedValue({ processed: 1, failed: 0 }); state.expiry.mockResolvedValue({ scanned: 1, queued: 0, processed: 0, failed: 0, complete: true }); vi.stubEnv("CRON_SECRET", "test-secret-long-enough-for-worker-123456789"); });
const request = (body = "{}", origin = "https://studio.test") => new Request("https://studio.test/api/customer/whatsapp", { method: "PUT", headers: { origin }, body });
it("requires customer authentication and same-origin permission changes", async () => {
  state.session = false;
  expect((await contact()).status).toBe(403); expect((await save(request())).status).toBe(403);
  state.session = true;
  expect((await save(request("{}", "https://other.test"))).status).toBe(403);
  expect(state.save).not.toHaveBeenCalled(); expect(state.contact).not.toHaveBeenCalled();
});
it("rejects malformed and oversized contact updates", async () => {
  expect((await save(request("{"))).status).toBe(400);
  expect((await save(request("x".repeat(2049)))).status).toBe(413);
  expect(state.save).not.toHaveBeenCalled();
});
it("requires a strong matching scheduler secret before accessing any studio", async () => {
  expect((await worker(new Request("https://studio.test/api/internal/whatsapp-automations"))).status).toBe(401);
  vi.stubEnv("CRON_SECRET", "short");
  expect((await worker(new Request("https://studio.test/api/internal/whatsapp-automations", { headers: { authorization: "Bearer short" } }))).status).toBe(401);
  expect(state.process).not.toHaveBeenCalled();
});
it("continues to the next configured studio when one studio fails", async () => {
  state.process.mockRejectedValueOnce(new Error("unavailable"));
  const response = await worker(new Request("https://studio.test/api/internal/whatsapp-automations", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }));
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({ processed: 1, failed: 1 });
  expect(state.process).toHaveBeenCalledTimes(2);
});
it("authenticates the daily pass and reports incomplete scans without claiming success", async () => {
  expect((await expiry(new Request("https://studio.test/api/internal/whatsapp-expiry"))).status).toBe(401);
  expect(state.expiry).not.toHaveBeenCalled();
  state.expiry.mockResolvedValueOnce({ scanned: 10, queued: 2, processed: 1, failed: 0, complete: false });
  const response = await expiry(new Request("https://studio.test/api/internal/whatsapp-expiry", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }));
  expect(response.status).toBe(503);
  expect((await response.json()).complete).toBe(false);
  expect(state.expiry.mock.calls.map(call => call[0])).toEqual(["studio-a", "studio-b"]);
  expect(state.process.mock.calls.every(call => call[2] === "event")).toBe(true);
});
