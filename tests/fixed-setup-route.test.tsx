import { describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ authorize: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(`redirect:${path}`); } }));
vi.mock("../lib/admin-weekly", () => ({ adminWeeklyContext: state.authorize }));
vi.mock("../app/studio/fixed-schedules/weekly-pages", () => ({ WeeklyDashboard: () => null }));
import FixedSchedulesPage from "../app/studio/fixed-schedules/page";

describe("weekly route migration", () => {
  it("opens the focused dashboard without loading the old combined panel", async () => {
    state.authorize.mockResolvedValue({});
    const page = await FixedSchedulesPage({ searchParams: Promise.resolve({}) });
    expect(page).toBeDefined(); expect(state.authorize).toHaveBeenCalled();
  });
  it.each([
    [{ section: "classes", after: "later" }, "/classes?after=later"],
    [{ section: "customers", afterSchedules: "later" }, "/customers?after=later"],
    [{ section: "exceptions" }, "/exceptions"],
    [{ requestCustomer: "customer", requestAfter: "request" }, "/customers/customer/requests?after=request"],
    [{ occurrenceCustomer: "later-customer", occurrenceAfter: "later" }, "/reservations/later-customer?after=later"],
    [{ slot: "11111111-1111-4111-8111-111111111111" }, "/sessions/11111111-1111-4111-8111-111111111111"],
  ])("retains legacy deep links and cursors: %j", async (query, destination) => {
    state.authorize.mockResolvedValue({});
    await expect(FixedSchedulesPage({ searchParams: Promise.resolve(query) })).rejects.toThrow(`redirect:/studio/fixed-schedules${destination}`);
  });
  it("authorizes before following a legacy link", async () => {
    state.authorize.mockRejectedValueOnce(new Error("denied"));
    await expect(FixedSchedulesPage({ searchParams: Promise.resolve({ slot: "foreign" }) })).rejects.toThrow("denied");
  });
});
