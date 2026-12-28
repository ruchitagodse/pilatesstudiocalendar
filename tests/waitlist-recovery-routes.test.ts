import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const processTasks = vi.hoisted(() => vi.fn());
vi.mock("../lib/waitlist-recovery", () => ({ processWaitlistRecovery: processTasks }));
import { GET } from "../app/api/internal/waitlist-recovery/route";

const request = (token?: string) => new Request("https://studio.test/api/internal/waitlist-recovery?studioId=foreign", { headers: token ? { authorization: `Bearer ${token}` } : {} });
beforeEach(() => { vi.clearAllMocks(); vi.stubEnv("CRON_SECRET", "recovery-test-secret-".repeat(3)); processTasks.mockResolvedValue({ processed: 1, failed: 0, pending: 0 }); });
afterEach(() => vi.unstubAllEnvs());

describe("waitlist recovery worker authority", () => {
  it("rejects missing, incorrect and weak worker secrets before processing tasks", async () => {
    expect((await GET(request())).status).toBe(401);
    expect((await GET(request("incorrect"))).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "short");
    expect((await GET(request("short"))).status).toBe(401);
    expect(processTasks).not.toHaveBeenCalled();
  });

  it("accepts the scheduler credential and ignores browser tenant parameters", async () => {
    const response = await GET(request(process.env.CRON_SECRET));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(processTasks).toHaveBeenCalledWith();
    expect(await response.json()).toEqual({ processed: 1, failed: 0, pending: 0 });
  });

  it("reports worker failures without exposing internal error details", async () => {
    processTasks.mockRejectedValueOnce(new Error("private-database-detail"));
    const response = await GET(request(process.env.CRON_SECRET));
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("private-database-detail");
    processTasks.mockResolvedValueOnce({ processed: 1, failed: 1, pending: 0 });
    expect((await GET(request(process.env.CRON_SECRET))).status).toBe(503);
  });
});
