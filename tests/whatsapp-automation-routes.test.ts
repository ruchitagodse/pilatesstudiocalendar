import { beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ authenticated: true, read: vi.fn(), change: vi.fn() }));
vi.mock("@/lib/auth/server", () => ({ requireWorkspace: async () => {
  if (!state.authenticated) throw new Error("No session");
  return { uid: "owner-a", studioId: "studio-a", roles: ["owner"], workspace: "/studio" };
} }));
vi.mock("@/lib/whatsapp/automation-service", () => ({ readAutomationSettings: state.read, changeAutomationSetting: state.change }));
import { GET, PATCH } from "@/app/api/studio/whatsapp/automations/route";
beforeEach(() => { vi.clearAllMocks(); state.authenticated = true; state.read.mockResolvedValue({ settings: {}, revision: 0 }); });
const request = (body = "{}", origin = "https://studio.test") => new Request("https://studio.test/api/studio/whatsapp/automations", { method: "PATCH", headers: { origin }, body });

it("requires authentication and same-origin mutations before accessing storage", async () => {
  state.authenticated = false;
  expect((await GET()).status).toBe(403);
  expect((await PATCH(request())).status).toBe(403);
  state.authenticated = true;
  expect((await PATCH(request("{}", "https://foreign.test"))).status).toBe(403);
  expect(state.read).not.toHaveBeenCalled(); expect(state.change).not.toHaveBeenCalled();
});
it("returns uncached settings and uses the session studio", async () => {
  const response = await GET();
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(state.read.mock.calls[0][0].studioId).toBe("studio-a");
});
it("rejects oversized/malformed input and distinguishes stale settings from denied access", async () => {
  expect((await PATCH(request("x".repeat(2049)))).status).toBe(413);
  expect((await PATCH(request("{"))).status).toBe(400);
  expect(state.change).not.toHaveBeenCalled();
  state.change.mockRejectedValueOnce(new Error("Settings changed. Refresh before making another change."));
  expect((await PATCH(request())).status).toBe(409);
  state.change.mockRejectedValueOnce(new Error("Access denied."));
  expect((await PATCH(request())).status).toBe(403);
  state.change.mockRejectedValueOnce(new Error("WhatsApp automation access is disabled by Super Admin."));
  const denied = await PATCH(request());
  expect(denied.status).toBe(403);
  expect((await denied.json()).error).toContain("disabled by Super Admin");
});
