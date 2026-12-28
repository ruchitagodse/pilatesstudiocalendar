import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ auth: vi.fn(), list: vi.fn(), view: vi.fn(), connection: vi.fn() }));
vi.mock("next/server", () => ({ connection: mocks.connection }));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(`REDIRECT:${path}`); }, notFound: () => { throw new Error("NOT_FOUND"); } }));
vi.mock("../lib/auth/server", () => ({ requireSuperAdmin: mocks.auth }));
vi.mock("../lib/commercial", () => ({ listCommercialTemplates: mocks.list }));
vi.mock("../lib/commercial-views", () => ({ getPlatformStudioCommercial: mocks.view }));
import PlanManagementPage from "../app/super-admin/plans/page";
import StudioPlanUsagePage from "../app/super-admin/studios/[studioId]/page";
import Loading from "../app/super-admin/loading";
import ErrorPage from "../app/super-admin/error";

describe("protected commercial routes and data states", () => {
  beforeEach(() => { vi.resetAllMocks(); mocks.auth.mockResolvedValue({ uid: "platform", workspace: "/super-admin", superAdmin: true }); mocks.list.mockResolvedValue([]); });
  it("redirects unsigned requests before reading any template or studio data", async () => {
    mocks.auth.mockRejectedValue(new Error("NO_ACTIVE_SESSION"));
    await expect(PlanManagementPage()).rejects.toThrow("REDIRECT:/");
    await expect(StudioPlanUsagePage({ params: Promise.resolve({ studioId: "studio-a" }), searchParams: Promise.resolve({}) })).rejects.toThrow("REDIRECT:/");
    expect(mocks.list).not.toHaveBeenCalled(); expect(mocks.view).not.toHaveBeenCalled();
  });
  it("denies normal studio authority and revoked platform access", async () => {
    for (const code of ["FORBIDDEN_SUPER_ADMIN", "INACTIVE_PLATFORM_ACCESS"]) {
      mocks.auth.mockRejectedValue(new Error(code));
      await expect(PlanManagementPage()).rejects.toThrow("REDIRECT:/access-denied");
    }
    expect(mocks.list).not.toHaveBeenCalled();
  });
  it("keeps missing studios distinct from unavailable usage data", async () => {
    const input = { params: Promise.resolve({ studioId: "missing" }), searchParams: Promise.resolve({}) };
    mocks.view.mockRejectedValueOnce(new Error("STUDIO_NOT_FOUND"));
    await expect(StudioPlanUsagePage(input)).rejects.toThrow("NOT_FOUND");
    mocks.view.mockRejectedValueOnce(new Error("COMMERCIAL_BOOKING_USAGE_INVALID"));
    await expect(StudioPlanUsagePage(input)).rejects.toThrow("COMMERCIAL_BOOKING_USAGE_INVALID");
  });
  it("provides accessible loading and retry states without fabricated usage", () => {
    const loading = renderToStaticMarkup(<Loading/>), error = renderToStaticMarkup(<ErrorPage reset={() => {}}/>);
    expect(loading).toContain('aria-busy="true"'); expect(loading).toContain('role="status"');
    expect(error).toContain('role="alert"'); expect(error).toContain("Try again"); expect(error).toContain("No usage values have been estimated");
    expect(error).not.toContain("0 / 100");
  });
});
