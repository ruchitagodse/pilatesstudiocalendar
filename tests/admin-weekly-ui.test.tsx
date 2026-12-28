// @vitest-environment happy-dom
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ prepare: vi.fn(), save: vi.fn(), push: vi.fn(), refresh: vi.fn(), preview: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: state.push, refresh: state.refresh }) }));
vi.mock("next/link", () => ({ default: ({ href, children, prefetch, ...props }: { href: string; children: ReactNode; prefetch?: boolean }) => { void prefetch; return createElement("a", { href, ...props }, children); } }));
vi.mock("../app/fixed-actions", () => ({ fixedSetupAction: state.save, prepareFixedSetupAction: state.prepare, loadFixedSeriesAction: vi.fn(), loadFixedCustomersAction: vi.fn(), loadFixedCustomerApprovalAction: vi.fn(), materializeFixedAction: vi.fn(), previewFixedExceptionAction: state.preview }));
import { WeeklyApprovalEditor, WeeklyClassEditor, WeeklyClassList, WeeklyCustomerDirectory, WeeklyExceptionEditor, WeeklyReservations, WeeklyScheduleControls } from "../app/components/admin-weekly-controls";
const series = { id: "friday", revision: 2, latest: { classId: "reformer", className: "Reformer", trainerUid: "mira", trainerName: "Mira", weekday: 5, startTime: "18:00", endTime: "19:00", capacity: 8, status: "active", startsOn: "2026-11-01" } };
const options = { classes: [{ id: "reformer", name: "Reformer" }], trainers: [{ id: "mira", name: "Mira" }] };
const request = { id: "request", status: "pending", startsOn: "2026-12-01", seriesIds: ["friday"], createdAt: "2026-11-27T10:00:00Z" };
const row = { id: "customer", revision: 4, approval: {}, status: "active", choice: { customerName: "Asha", subscriptionId: "owned", subscriptionName: "8 Sessions" }, latest: { selections: [{ seriesId: "friday" }] }, latestDetails: [{ ...series.latest, seriesId: "friday" }], requests: [request] };
describe("separate admin Weekly tasks", () => {
  let host: HTMLDivElement, root: Root;
  beforeEach(() => {
    vi.resetAllMocks();
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement("div"); document.body.append(host); root = createRoot(host);
    HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
    HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
    state.prepare.mockResolvedValue({ operationId: "issued" }); state.save.mockResolvedValue({ success: "Recorded successfully" });
  });
  afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
  async function render(node: ReactNode) { await act(async () => root.render(node)); }
  async function click(text: string) { await act(async () => [...host.querySelectorAll<HTMLButtonElement>("button")].find(button => button.textContent === text)!.click()); }
  async function submit(form = host.querySelector("form")!) { await act(async () => { form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); }); }
  it("keeps the class list free of creation/edit forms and routes each task separately", async () => {
    await render(<WeeklyClassList rows={[series, { ...series, id: "paused", latest: { ...series.latest, className: "Mat", status: "paused" } }]} />);
    expect(host.querySelector("form")).toBeNull(); expect(host.querySelector('a[href$="/classes/new"]')).not.toBeNull(); expect(host.querySelector('a[href$="/classes/friday/edit"]')).not.toBeNull();
    await act(async () => { const select = host.querySelector("select")!; select.value = "paused"; select.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(host.textContent).toContain("Mat"); expect(host.textContent).not.toContain("Reformer");
  });
  it("submits one weekly class with the existing fields and routes to success feedback", async () => {
    await render(<WeeklyClassEditor options={options} today="2026-11-27" timezone="Asia/Kolkata" />);
    expect(host.querySelectorAll('[name="weekday"]')).toHaveLength(1);
    await act(async () => { host.querySelector<HTMLSelectElement>('[name="classId"]')!.value = "reformer"; host.querySelector<HTMLSelectElement>('[name="trainerUid"]')!.value = "mira"; });
    await submit(); expect(state.prepare.mock.calls[0][0]).toBe("fixed.series.save");
    const payload = state.save.mock.calls[0][2] as FormData;
    expect(payload.get("expectedRevision")).toBe("0"); expect(payload.get("weekday")).toBe("2"); expect(payload.get("capacity")).toBe("8"); expect(payload.has("studioId")).toBe(false);
    expect(state.push).toHaveBeenCalledWith("/studio/fixed-schedules/classes?saved=1");
  });
  it("separates request filters, routes approval to review and confirms rejection", async () => {
    await render(<WeeklyCustomerDirectory schedules={[row]} series={[series]} timezone="Asia/Kolkata" />);
    expect(host.querySelector('a[href$="/customers/customer/edit?request=request"]')).not.toBeNull();
    expect(state.save).not.toHaveBeenCalled(); await click("Reject");
    const dialog = host.querySelector<HTMLDialogElement>("dialog[open]")!; expect(dialog.textContent).toContain("existing bookings remain unchanged");
    await submit(dialog.querySelector("form")!); const payload = state.save.mock.calls[0][2] as FormData;
    expect(payload.get("requestId")).toBe("request"); expect(payload.get("status")).toBe("rejected");
    await click("Patterns (1)"); expect(host.querySelector('a[href$="/customers/customer"]')).not.toBeNull();
    expect(host.textContent).not.toContain("Review & Approve");
  });
  it("preserves complete requested selections beyond the first class page and explicit membership binding", async () => {
    const outside = { ...series.latest, seriesId: "outside", className: "Outside Page" };
    await render(<WeeklyApprovalEditor row={{ ...row, selectedRequest: { ...request, seriesIds: ["friday", "outside"] }, requestDetails: [{ ...series.latest, seriesId: "friday" }, outside] }} series={[series]} cursor={null} today="2026-11-27" timezone="Asia/Kolkata" />);
    expect(host.textContent).toContain("Outside Page"); expect(host.querySelector<HTMLInputElement>('[name="effectiveFrom"]')!.min).toBe("2026-11-28");
    await act(async () => { host.querySelector<HTMLSelectElement>('[name="boundSubscriptionId"]')!.value = "owned"; });
    await submit(); const payload = state.save.mock.calls[0][2] as FormData;
    expect(payload.getAll("seriesIds")).toEqual(["friday", "outside"]); expect(payload.get("requestId")).toBe("request"); expect(payload.get("expectedRevision")).toBe("4"); expect(payload.get("boundSubscriptionId")).toBe("owned");
    expect(host.textContent).toContain("Existing confirmed bookings remain unchanged");
  });
  it("never offers approval with no eligible membership or for an already reviewed request", async () => {
    await render(<WeeklyApprovalEditor row={{ ...row, choice: { subscriptionId: null } }} series={[series]} cursor={null} today="2026-11-27" timezone="Asia/Kolkata" />);
    expect(host.querySelector("form")).toBeNull(); expect(host.textContent).toContain("No eligible active membership");
    await render(<WeeklyApprovalEditor row={{ ...row, selectedRequest: { ...request, status: "approved" } }} series={[series]} cursor={null} today="2026-11-27" timezone="Asia/Kolkata" />);
    expect(host.textContent).toContain("already reviewed"); expect(host.querySelector("form")).toBeNull();
  });
  it("confirms schedule changes and preserves server revision, customer and independent membership policy", async () => {
    await render(<WeeklyScheduleControls schedule={row} />); await click("Pause Schedule");
    const dialog = host.querySelector<HTMLDialogElement>("dialog[open]")!;
    expect(dialog.textContent).toContain("does not pause the customer’s membership"); expect(state.save).not.toHaveBeenCalled();
    await submit(dialog.querySelector("form")!);
    const payload = state.save.mock.calls[0][2] as FormData;
    expect(payload.get("status")).toBe("paused"); expect(payload.get("expectedRevision")).toBe("4"); expect(payload.get("customerUid")).toBe("customer");
    expect(dialog.open).toBe(false);
  });
  it("invalidates an exception preview when its date changes and requires a reason at confirmation", async () => {
    state.preview.mockResolvedValue({ impact: { localDate: "2026-12-01", scope: "studio", scopeId: null, fingerprint: "proof", slots: [] } });
    await render(<WeeklyExceptionEditor series={[series]} trainers={options.trainers} />);
    const date = host.querySelector<HTMLInputElement>('[name="localDate"]')!; date.value = "2026-12-01"; await submit();
    expect(host.querySelector<HTMLInputElement>('[name="reason"]')!.required).toBe(true);
    expect(host.querySelector('[name="fingerprint"]')).not.toBeNull();
    await act(async () => { date.value = "2026-12-02"; date.dispatchEvent(new Event("input", { bubbles: true })); });
    expect(host.querySelector('[name="fingerprint"]')).toBeNull(); expect(state.save).not.toHaveBeenCalled();
  });
  it("lists real booking states, leaves waitlists separate and links to existing roster management", async () => {
    await render(<WeeklyReservations rows={[{ id: "booking", customerUid: "customer", slotId: "slot", customerName: "Asha", className: "Reformer", trainerName: "Mira", localDate: "2026-12-01", startTime: "18:00", endTime: "19:00", status: "confirmed", capacity: 8, booked: 3 }]} timezone="Asia/Kolkata" />);
    expect(host.textContent).toContain("Confirmed"); expect(host.querySelector('a[href="/studio/waitlist"]')).not.toBeNull(); expect(host.querySelector('a[href="/studio/attendance/slot"]')).not.toBeNull();
    expect(host.querySelector("form")).toBeNull(); expect(host.textContent).not.toContain("Waitlisted booking");
  });
});
