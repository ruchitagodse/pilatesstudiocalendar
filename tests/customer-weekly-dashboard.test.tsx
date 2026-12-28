// @vitest-environment happy-dom
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
const actions = vi.hoisted(() => ({ refresh: vi.fn(), prepare: vi.fn(), save: vi.fn(), more: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: actions.refresh }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...props }: { href: string; children: ReactNode }) => createElement("a", { href, ...props }, children) }));
vi.mock("../app/fixed-actions", () => ({ fixedSetupAction: actions.save, prepareFixedSetupAction: actions.prepare, loadFixedSeriesAction: actions.more, loadFixedCustomersAction: vi.fn(), loadFixedCustomerApprovalAction: vi.fn(), materializeFixedAction: vi.fn(), previewFixedExceptionAction: vi.fn() }));
import { CustomerWeeklyDashboard } from "../app/components/customer-weekly-dashboard";
import type { CustomerBookingView } from "../lib/bookings";
const item = { seriesId: "friday", className: "Reformer", trainerName: "Mira", weekday: 5, startTime: "18:00", endTime: "19:00", status: "active", startsOn: "2026-11-01" };
const request = { id: "request", seriesIds: ["friday"], startsOn: "2026-11-28", endsOn: null, createdAt: { _seconds: 1795737600 }, status: "pending" };
const schedule = { id: "customer", revision: 4, status: "active", current: { startsOn: "2026-11-01", revision: 4 }, latest: { revision: 4, selections: [{ seriesId: "friday" }] }, currentDetails: [item], latestDetails: [item], requests: [request], nextRequests: "more" };
const data = { series: [{ id: "friday", latest: item }], schedules: [schedule], nextSeries: null, generationEnabled: true };
const booking: CustomerBookingView = { id: "booking", slotId: "slot", className: "Confirmed Flow", trainerName: "Anya", localDate: "2026-11-27", startTime: "19:00", endTime: "20:00", startsAt: "2026-11-27T13:30:00Z", timezone: "Asia/Kolkata", status: "confirmed", isUpcoming: true, cancellationState: "free", reschedulable: true };
describe("customer weekly dashboard", () => {
  let host: HTMLDivElement, root: Root;
  beforeEach(() => {
    vi.resetAllMocks();
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    Element.prototype.scrollIntoView = vi.fn();
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
    HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
    host = document.createElement("div"); document.body.append(host); root = createRoot(host);
    actions.prepare.mockResolvedValue({ operationId: "issued" }); actions.save.mockResolvedValue({ success: "Saved; bookings unchanged." });
  });
  afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
  async function render(props: Partial<Parameters<typeof CustomerWeeklyDashboard>[0]> = {}) { await act(async () => root.render(<CustomerWeeklyDashboard data={data} today="2026-11-27" timezone="Asia/Kolkata" bookings={[booking]} moreBookings={false} {...props}><p>Existing alternatives workflow</p></CustomerWeeklyDashboard>)); }
  function panel() { return host.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden])')!; }
  async function tab(label: string) { await act(async () => [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(button => button.getAttribute("aria-label")?.startsWith(label))!.click()); }
  async function click(label: string) { await act(async () => [...panel().querySelectorAll<HTMLButtonElement>("button")].find(button => button.textContent === label)!.click()); }
  async function submit(form: HTMLFormElement) { await act(async () => { form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); }); }
  it("shows one panel, keeps preferences distinct from real bookings, and filters days", async () => {
    await render(); expect(host.querySelectorAll('[role="tabpanel"]:not([hidden])')).toHaveLength(1);
    expect(panel().textContent).toContain("1 active weekly preference"); expect(panel().textContent).toContain("Confirmed Flow");
    expect(panel().textContent).toContain("Preference"); expect(panel().textContent).toContain("Confirmed booking");
    expect([...panel().querySelectorAll('[aria-label="Monday to Sunday calendar"] button')]).toHaveLength(7);
    await act(async () => panel().querySelector<HTMLButtonElement>('[aria-label^="Monday,"]')!.click());
    expect(panel().textContent).toContain("No listed bookings or weekly preferences for this day.");
    expect(panel().textContent).toContain("Existing alternatives workflow");
  });
  it("switches all sections and supports keyboard tabs and persistent draft choices", async () => {
    await render(); await tab("Pattern");
    const checkbox = panel().querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    expect(checkbox.checked).toBe(true); await act(async () => checkbox.click());
    await tab("Requests"); expect(panel().textContent).toContain("Awaiting staff approval");
    await tab("Manage"); expect(panel().textContent).toContain("Pause schedule");
    await tab("Pattern"); expect(panel().querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(false);
    await act(async () => host.querySelector('[role="tablist"]')!.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true })));
    expect(panel().textContent).toContain("Manage Schedule");
  });
  it("submits a complete pattern with the existing revision and validates dates", async () => {
    await render(); await tab("Pattern"); const form = panel().querySelector("form")!;
    const end = form.querySelector<HTMLInputElement>('[name="endsOn"]')!;
    end.value = "2026-11-01"; await submit(form); expect(actions.prepare).not.toHaveBeenCalled();
    expect(panel().textContent).toContain("Choose a final date"); end.value = "2026-12-01";
    await submit(form); expect(actions.prepare.mock.calls[0][0]).toBe("fixed.request");
    const sent = actions.save.mock.calls[0][2] as FormData;
    expect(sent.get("expectedRevision")).toBe("4"); expect(sent.getAll("seriesIds")).toEqual(["friday"]);
    expect(panel().textContent).toContain("Saved; bookings unchanged."); expect(actions.refresh).toHaveBeenCalledOnce();
  });
  it("tracks statuses, dates and selections, withdraws pending requests, and preserves pagination", async () => {
    await render({ initialSection: "requests", data: { ...data, schedules: [{ ...schedule, requests: [request, { ...request, id: "approved", status: "approved" }, { ...request, id: "rejected", status: "rejected" }] }] } });
    expect(panel().textContent).toContain("Approved"); expect(panel().textContent).toContain("Rejected"); expect(panel().textContent).toContain("Mira");
    expect(panel().querySelector('a[href*="section=requests&requestAfter=more"]')).not.toBeNull();
    await submit(panel().querySelector("form")!); expect(actions.prepare.mock.calls[0][0]).toBe("fixed.request.state");
    expect((actions.save.mock.calls[0][2] as FormData).get("status")).toBe("withdrawn");
  });
  it("requires a confirmation dialog before pause/cancel and submits only the schedule state", async () => {
    await render({ initialSection: "manage" }); await click("Cancel schedule");
    const dialog = panel().querySelector<HTMLDialogElement>("dialog[open]")!;
    expect(dialog.textContent).toContain("Existing bookings stay confirmed"); expect(actions.save).not.toHaveBeenCalled();
    await submit(dialog.querySelector("form")!);
    expect(actions.prepare.mock.calls[0][0]).toBe("fixed.state");
    const sent = actions.save.mock.calls[0][2] as FormData;
    expect(sent.get("status")).toBe("cancelled"); expect(sent.get("customerUid")).toBe("customer"); expect(sent.get("expectedRevision")).toBe("4");
    expect(dialog.open).toBe(false);
  });
  it("shows resume only when paused, restart guidance when cancelled, and useful empty states", async () => {
    await render({ initialSection: "manage", data: { ...data, schedules: [{ ...schedule, status: "paused" }] } });
    expect(panel().textContent).toContain("Resume schedule"); expect(panel().textContent).not.toContain("Pause schedule");
    await render({ data: { ...data, schedules: [{ ...schedule, status: "cancelled" }] } }); expect(panel().textContent).toContain("new request and staff approval");
    await render({ data: { series: [], schedules: [], nextSeries: null }, bookings: [] }); await tab("Overview");
    expect(panel().textContent).toContain("No upcoming confirmed reservation"); await tab("Pattern");
    expect(panel().textContent).toContain("No weekly classes are available");
  });
  it("retains the same operation ID after an uncertain result and shows action errors", async () => {
    actions.save.mockRejectedValueOnce(new Error("offline"));
    await render({ initialSection: "pattern" }); await submit(panel().querySelector("form")!);
    expect(panel().textContent).toContain("result could not be confirmed");
    await submit(panel().querySelector("form")!); expect(actions.prepare).toHaveBeenCalledOnce();
    expect(actions.save).toHaveBeenCalledTimes(2);
  });
});
