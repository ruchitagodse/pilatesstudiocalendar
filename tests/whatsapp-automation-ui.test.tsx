// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AutomationSettingsPanel } from "@/app/studio/whatsapp/automations/settings-panel";
import { automationKeys } from "@/lib/whatsapp/automation-settings";

let host: HTMLDivElement;
let root: Root;
const defaults = Object.fromEntries(automationKeys.map(key => [key, false]));
const view = (canEdit = true) => ({ settings: { ...defaults }, revision: 0, canEdit, accessGranted: true, isOwner: canEdit });
const switches = () => [...host.querySelectorAll<HTMLButtonElement>('[role="switch"]')];
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => Response.json(view())));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
async function render() { await act(async () => root.render(<AutomationSettingsPanel />)); }

it("shows all saved switches Off, accessible descriptions and delivery availability", async () => {
  await render();
  expect(switches()).toHaveLength(automationKeys.length);
  for (const button of switches()) {
    expect(button.getAttribute("aria-checked")).toBe("false");
    expect(host.querySelector(`#${button.getAttribute("aria-labelledby")}`)).not.toBeNull();
    expect(host.querySelector(`#${button.getAttribute("aria-describedby")}`)).not.toBeNull();
  }
  expect(host.textContent).toContain("Customers must save their number");
  expect(host.textContent).toContain("Master switch is Off");
});
it("saves immediately and only changes displayed state after success", async () => {
  await render();
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ ...view(), settings: { ...defaults, bookingReminders: true }, revision: 1 }));
  await act(async () => switches()[1].click());
  const payload = JSON.parse(vi.mocked(fetch).mock.calls[1][1]!.body as string);
  expect(payload).toMatchObject({ key: "bookingReminders", value: true, revision: 0 });
  expect(switches()[1].getAttribute("aria-checked")).toBe("true");
  expect(host.textContent).toContain("Booking reminders saved On");
  expect(host.textContent).toContain("Paused by the master switch");
});
it("keeps Staff read-only", async () => {
  vi.mocked(fetch).mockResolvedValueOnce(Response.json(view(false)));
  await render();
  expect(switches().every(button => button.disabled)).toBe(true);
  expect(host.textContent).toContain("Only the studio Owner");
});
it("locks Owner switches when platform access is absent while retaining saved preferences", async () => {
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ ...view(), canEdit: false, accessGranted: false, settings: { ...defaults, enabled: true } }));
  await render();
  expect(switches().every(button => button.disabled)).toBe(true);
  expect(switches()[0].getAttribute("aria-checked")).toBe("true");
  expect(host.textContent).toContain("disabled by Super Admin");
  expect(host.textContent).not.toContain("Only the studio Owner");
});
it("keeps prior state on an uncertain save and requires a successful refresh", async () => {
  await render();
  vi.mocked(fetch).mockRejectedValueOnce(new Error("Connection lost"));
  await act(async () => switches()[0].click());
  expect(host.querySelector('[role="alert"]')?.textContent).toContain("Connection lost");
  expect(switches()[0].getAttribute("aria-checked")).toBe("false");
  expect(switches().every(button => button.disabled)).toBe(true);
  await act(async () => [...host.querySelectorAll("button")].find(button => button.textContent === "Refresh settings")!.click());
  expect(host.querySelector('[role="alert"]')).toBeNull();
  expect(switches()[0].disabled).toBe(false);
});
