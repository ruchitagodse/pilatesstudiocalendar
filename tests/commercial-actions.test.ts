import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ auth: vi.fn(), save: vi.fn(), assign: vi.fn(), revalidate: vi.fn() }));
vi.mock("../lib/auth/server", () => ({ requireSuperAdmin: mocks.auth }));
vi.mock("../lib/commercial", () => ({ saveCommercialTemplate: mocks.save, assignStudioCommercialPlan: mocks.assign }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
import { saveCommercialTemplateFormAction, assignCommercialPlanFormAction } from "../app/super-admin/actions";
const principal = { uid: "platform", superAdmin: true, workspace: "/super-admin", studioId: null, roles: [], email: null };
function form(assignment = false) {
  const value = new FormData();
  for (const [key, field] of Object.entries({ planId: "growth", expectedVersion: "0", expectedRevision: "1", expectedTemplateVersion: "2", studioId: "studio-a", status: "draft", maxCustomers: "", maxTrainers: "", maxMonthlyBookings: "", reason: "Reviewed capacity", reviewed: "on", operationId: "11111111-1111-4111-8111-111111111111" })) value.set(key, field);
  if (assignment) value.set("maxTrainers", "4");
  return value;
}
describe("Super Admin commercial form actions", () => {
  beforeEach(() => { vi.resetAllMocks(); mocks.auth.mockResolvedValue(principal); mocks.save.mockResolvedValue({ planId: "growth", version: 1 }); mocks.assign.mockResolvedValue({ studioId: "studio-a", revision: 2 }); });
  it("saves reviewed drafts with null defaults through the existing receipt-backed service", async () => {
    expect(await saveCommercialTemplateFormAction({}, form())).toHaveProperty("success");
    expect(mocks.save).toHaveBeenCalledWith(principal, expect.objectContaining({ defaults: null, expectedVersion: 0 }));
    expect(mocks.revalidate).toHaveBeenCalledWith("/super-admin/plans");
  });
  it("preserves explicit overrides and revalidates the selected studio", async () => {
    expect(await assignCommercialPlanFormAction({}, form(true))).toHaveProperty("success");
    expect(mocks.assign).toHaveBeenCalledWith(principal, expect.objectContaining({ studioId: "studio-a", expectedRevision: 1, expectedTemplateVersion: 2, overrides: { maxCustomers: null, maxTrainers: 4, maxMonthlyBookings: null } }));
    expect(mocks.revalidate).toHaveBeenCalledWith("/super-admin/studios/studio-a");
  });
  it("requires fresh platform authority and review confirmation before any mutation", async () => {
    mocks.auth.mockRejectedValueOnce(new Error("FORBIDDEN_SUPER_ADMIN"));
    expect(await saveCommercialTemplateFormAction({}, form())).toHaveProperty("error");
    const unreviewed = form(true); unreviewed.delete("reviewed");
    expect(await assignCommercialPlanFormAction({}, unreviewed)).toHaveProperty("error");
    expect(mocks.save).not.toHaveBeenCalled(); expect(mocks.assign).not.toHaveBeenCalled();
  });
  it("returns useful validation and stale-version errors without enabling enforcement", async () => {
    const invalid = form(); invalid.set("status", "active");
    expect(await saveCommercialTemplateFormAction({}, invalid)).toHaveProperty("error"); expect(mocks.save).not.toHaveBeenCalled();
    const missingReason = form(true); missingReason.set("reason", "");
    expect((await assignCommercialPlanFormAction({}, missingReason)).error).toContain("reason");
    expect(mocks.assign).not.toHaveBeenCalled();
    mocks.assign.mockRejectedValueOnce(new Error("COMMERCIAL_STALE_VERSION"));
    expect((await assignCommercialPlanFormAction({}, form(true))).error).toContain("Refresh and review");
    expect(mocks.assign.mock.calls[0][1]).not.toHaveProperty("enforcementEnabled");
  });
});
