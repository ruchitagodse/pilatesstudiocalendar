// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const change = vi.hoisted(() => vi.fn());
vi.mock("@/app/super-admin/actions", () => ({ whatsappAutomationAccessAction: change }));
import { WhatsAppAutomationAccessControl } from "@/app/components/whatsapp-automation-access-control";
let host: HTMLDivElement, root: Root;
beforeEach(() => { Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }); host = document.createElement("div"); document.body.append(host); root = createRoot(host); change.mockReset(); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
async function render() { await act(async () => root.render(<WhatsAppAutomationAccessControl studioId="studio-a" studioName="Sheetal" access={{ enabled: false, revision: 0 }} />)); }
const button = () => host.querySelector<HTMLButtonElement>('[role="switch"]')!;
it("saves a scoped platform grant and reports the returned state", async () => {
  await render();
  expect(button().getAttribute("aria-checked")).toBe("false");
  change.mockResolvedValueOnce({ result: { access: { enabled: true, revision: 1 } } });
  await act(async () => button().click());
  expect(change.mock.calls[0][0]).toMatchObject({ studioId: "studio-a", revision: 0, enabled: true });
  expect(button().getAttribute("aria-checked")).toBe("true");
  expect(host.textContent).toContain("Access granted");
  change.mockResolvedValueOnce({ result: { access: { enabled: false, revision: 2 } } });
  await act(async () => button().click());
  expect(host.textContent).toContain("All automatic WhatsApp messages are stopped");
});
it("retains state on errors and reuses an uncertain operation rather than issuing a new toggle", async () => {
  await render(); change.mockRejectedValueOnce(new Error("Network lost"));
  await act(async () => button().click());
  expect(button().getAttribute("aria-checked")).toBe("false");
  expect(host.querySelector('[role="alert"]')).not.toBeNull();
  change.mockResolvedValueOnce({ result: { access: { enabled: true, revision: 1 } } });
  await act(async () => button().click());
  expect(change.mock.calls[1][0]).toEqual(change.mock.calls[0][0]);
});
