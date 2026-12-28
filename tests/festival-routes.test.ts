import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ authenticated: true, config: vi.fn(), page: vi.fn(), save: vi.fn(), preview: vi.fn(), upload: vi.fn(), process: vi.fn() }));
vi.mock("@/lib/auth/server", () => ({ requireWorkspace: async () => { if (!state.authenticated) throw new Error("No session"); return { uid: "staff-a", studioId: "studio-a", roles: ["staff"], workspace: "/studio" }; } }));
vi.mock("@/lib/festivals/service", () => ({ festivalConfig: state.config, festivalPage: state.page, campaignAudience: vi.fn(), exportRun: vi.fn(), runDetail: vi.fn(), saveList: state.save, saveCampaign: state.save, saveRecipient: state.save, campaignAction: state.save, runAction: state.save, createRun: state.save, commitImport: state.save, previewImport: state.preview, uploadCreative: state.upload }));
vi.mock("@/lib/festivals/excel", () => ({ recipientTemplate: async () => new Uint8Array([1, 2]) }));
vi.mock("@/lib/festivals/worker", () => ({ processFestivalStudio: state.process }));
import { GET, POST } from "@/app/api/studio/festivals/route";
import { GET as tick } from "@/app/api/internal/festivals/route";

const url = "https://studio.test/api/studio/festivals";
const post = (body: string, origin = "https://studio.test") => new Request(url, { method: "POST", headers: { origin, "content-type": "application/json" }, body });
beforeEach(() => {
  vi.clearAllMocks(); state.authenticated = true; state.page.mockResolvedValue({ rows: [], nextCursor: null }); state.save.mockResolvedValue("saved-id");
  vi.stubEnv("CRON_SECRET", "test-cron-secret-".repeat(3)); vi.stubEnv("WHATSAPP_STUDIO_ACCOUNTS", "[]");
});
afterEach(() => vi.unstubAllEnvs());
describe("Festival HTTP authority and limits", () => {
  it("blocks anonymous reads, downloads and mutations", async () => {
    state.authenticated = false;
    for (const kind of ["campaigns", "template", "report"]) expect((await GET(new Request(`${url}?kind=${kind}`))).status).toBe(403);
    expect((await POST(post('{"action":"saveList"}'))).status).toBe(403);
    expect(state.page).not.toHaveBeenCalled(); expect(state.save).not.toHaveBeenCalled();
  });
  it("rejects missing or foreign origins before a write", async () => {
    expect((await POST(post("{}", "https://foreign.test"))).status).toBe(403);
    expect((await POST(new Request(url, { method: "POST", body: "{}" }))).status).toBe(403);
    expect(state.save).not.toHaveBeenCalled();
  });
  it("bounds the actual request body without trusting content length", async () => {
    expect((await POST(post("x".repeat(20001)))).status).toBe(413); expect(state.save).not.toHaveBeenCalled();
  });
  it("uses only the server-resolved principal for directory access", async () => {
    expect((await GET(new Request(`${url}?kind=recipients&studioId=foreign`))).status).toBe(200);
    expect(state.page).toHaveBeenCalledWith(expect.objectContaining({ studioId: "studio-a" }), "recipients", undefined);
  });
  it("does not leak unexpected storage errors", async () => {
    state.save.mockRejectedValueOnce(new Error("Database token=secret-value"));
    const response = await POST(post('{"action":"saveList"}'));
    expect(response.status).toBe(400); expect(await response.text()).not.toContain("secret-value");
  });
  it("provides an authenticated Excel template attachment", async () => {
    const response = await GET(new Request(`${url}?kind=template`));
    expect(response.status).toBe(200); expect(response.headers.get("content-disposition")).toContain("festival-recipients.xlsx");
  });
  it("requires a strong configured worker secret and exact bearer header", async () => {
    expect((await tick(new Request("https://studio.test/api/internal/festivals"))).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "short");
    expect((await tick(new Request("https://studio.test/api/internal/festivals", { headers: { authorization: "Bearer short" } }))).status).toBe(401);
    expect(state.process).not.toHaveBeenCalled();
  });
  it("accepts authenticated worker ticks without using a browser studio ID", async () => {
    const response = await tick(new Request("https://studio.test/api/internal/festivals?studioId=foreign", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }));
    expect(response.status).toBe(200); expect(state.process).not.toHaveBeenCalled();
  });
});
