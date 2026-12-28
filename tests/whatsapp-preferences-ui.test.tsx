// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WhatsAppPreferences } from "@/app/customer/profile/whatsapp-preferences";
let host: HTMLDivElement, root: Root;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => Response.json({ phone: "", consent: false })));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
it("does not assume permission and records an explicit choice", async () => {
  await act(async () => root.render(<WhatsAppPreferences />));
  const checkbox = host.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
  expect(checkbox.checked).toBe(false);
  expect(host.textContent).toContain("reply STOP");
  await act(async () => checkbox.click());
  await act(async () => host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  expect(JSON.parse(vi.mocked(fetch).mock.calls[1][1]!.body as string).consent).toBe(true);
  expect(host.textContent).toContain("WhatsApp permission saved");
});
it("supports withdrawal and prevents editing after an uncertain save until refresh", async () => {
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ phone: "919999999999", consent: true }));
  await act(async () => root.render(<WhatsAppPreferences />));
  await act(async () => host.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
  vi.mocked(fetch).mockRejectedValueOnce(new Error("offline"));
  await act(async () => host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  expect(host.querySelector("fieldset")!.disabled).toBe(true);
  expect(host.querySelector('[role="alert"]')?.textContent).toContain("offline");
  await act(async () => [...host.querySelectorAll("button")].find(b => b.textContent === "Refresh preference")!.click());
  expect(host.querySelector("fieldset")!.disabled).toBe(false);
});
it("keeps the form editable after a definite validation error", async () => {
  await act(async () => root.render(<WhatsAppPreferences />));
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ error: "Check your number and permission choice." }, { status: 400 }));
  await act(async () => host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  expect(host.querySelector("fieldset")!.disabled).toBe(false);
  expect(host.querySelector('[role="alert"]')?.textContent).toContain("Check your number");
});
