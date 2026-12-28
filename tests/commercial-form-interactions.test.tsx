// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ issue: vi.fn(), save: vi.fn(), assign: vi.fn() }));
vi.mock("../app/operation-actions", () => ({ prepareOperationAction: mocks.issue }));
vi.mock("../app/super-admin/actions", () => ({ saveCommercialTemplateFormAction: mocks.save, assignCommercialPlanFormAction: mocks.assign }));
import { CommercialTemplateForm, StudioCommercialForm } from "../app/components/commercial-forms";
import type { CommercialConfigurationView, CommercialTemplateView } from "../lib/commercial-presentation";
const configuration: CommercialConfigurationView = { revision: 4, planId: "growth", planName: "Growth", templateVersion: 1, templateLimits: null, overrides: { maxCustomers: null, maxTrainers: null, maxMonthlyBookings: null }, limits: { maxCustomers: null, maxTrainers: null, maxMonthlyBookings: null }, enforcementEnabled: false };
const templates: CommercialTemplateView[] = [{ schemaVersion: 1, planId: "growth", name: "Growth", version: 2, status: "active", defaults: { maxCustomers: 100, maxTrainers: 5, maxMonthlyBookings: 1000 } }, { schemaVersion: 1, planId: "pro", name: "Pro", version: 1, status: "draft", defaults: null }];
describe("commercial form interactions", () => {
  let host: HTMLDivElement, root: Root;
  beforeEach(() => { vi.resetAllMocks(); (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true; host = document.createElement("div"); document.body.append(host); root = createRoot(host); mocks.issue.mockResolvedValue({ operationId: "11111111-1111-4111-8111-111111111111" }); mocks.save.mockResolvedValue({ success: "Template saved." }); });
  afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
  it("updates the effective preview and clears review when the chosen template changes", async () => {
    await act(async () => root.render(<StudioCommercialForm studioId="studio-a" configuration={configuration} templates={templates}/>));
    const review = host.querySelector<HTMLInputElement>('[name="reviewed"]')!;
    await act(async () => review.click()); expect(review.checked).toBe(true);
    const select = host.querySelector<HTMLSelectElement>('[name="planId"]')!;
    await act(async () => { select.value = "pro"; select.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(review.checked).toBe(false);
    expect(host.querySelector('input[name="expectedTemplateVersion"]')?.getAttribute("value")).toBe("1");
    expect(host.querySelector('[aria-label="Proposed effective limits"]')?.textContent).toContain("Not configured");
  });
  it("retains an issued receipt on an uncertain save response and exposes retry feedback", async () => {
    mocks.save.mockRejectedValueOnce(new Error("Lost response")).mockResolvedValueOnce({ success: "Template saved." });
    await act(async () => root.render(<CommercialTemplateForm planId="growth" template={templates[0]}/>));
    const form = host.querySelector("form")!;
    const customers = host.querySelector<HTMLInputElement>('[name="maxCustomers"]')!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(customers, "123"); customers.dispatchEvent(new Event("input", { bubbles: true })); });
    await act(async () => host.querySelector<HTMLInputElement>('[name="reviewed"]')!.click());
    await act(async () => { form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("could not be confirmed");
    expect(customers.value).toBe("123");
    const review = host.querySelector<HTMLInputElement>('[name="reviewed"]')!;
    if (!review.checked) await act(async () => review.click());
    await act(async () => { form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    expect(mocks.issue).toHaveBeenCalledTimes(1); expect(mocks.save).toHaveBeenCalledTimes(2);
    expect((mocks.save.mock.calls[0][1] as FormData).get("operationId")).toBe((mocks.save.mock.calls[1][1] as FormData).get("operationId"));
    expect((mocks.save.mock.calls[1][1] as FormData).get("maxCustomers")).toBe("123");
    expect(host.textContent).toContain("Template saved.");
  });
});
