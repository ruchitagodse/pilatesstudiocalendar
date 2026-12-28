// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../app/components/opening-sound", () => ({ OpeningSound: () => null }));
import { PwaSupport } from "../app/components/pwa-support";

const key = "studioflow-install-dismissed";
describe("install prompt visit lifecycle", () => {
  let host: HTMLDivElement, root: Root;
  beforeEach(() => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    sessionStorage.clear(); localStorage.clear();
    vi.spyOn(window, "matchMedia").mockReturnValue({ matches: false } as MediaQueryList);
    host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  });
  afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); });
  async function render() { await act(async () => root.render(<PwaSupport />)); }
  async function offer(outcome: "accepted" | "dismissed" = "dismissed") {
    const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
      prompt: vi.fn().mockResolvedValue(undefined), userChoice: Promise.resolve({ outcome }),
    });
    await act(async () => { window.dispatchEvent(event); });
    expect(event.defaultPrevented).toBe(true);
    return event;
  }
  it("dismisses across repeat events and remounts, then permits a new visit", async () => {
    await render(); await offer(); expect(host.querySelector("aside")).not.toBeNull();
    await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Dismiss install prompt"]')!.click());
    expect(sessionStorage.getItem(key)).toBe("1"); expect(localStorage.getItem(key)).toBeNull();
    await offer(); expect(host.querySelector("aside")).toBeNull();
    await act(async () => root.render(null)); await render(); await offer();
    expect(host.querySelector("aside")).toBeNull();
    sessionStorage.clear(); await offer(); expect(host.querySelector("aside")).not.toBeNull();
  });
  it("ignores old permanent dismissals", async () => {
    localStorage.setItem(key, "1"); await render(); await offer();
    expect(host.querySelector("aside")).not.toBeNull();
  });
  it("keeps native prompt dismissal quiet for the rest of the visit", async () => {
    await render(); const event = await offer();
    await act(async () => host.querySelector<HTMLButtonElement>("button")!.click());
    expect(event.prompt).toHaveBeenCalledOnce();
    await offer(); expect(host.querySelector("aside")).toBeNull();
  });
  it("clears the prompt after installation and suppresses standalone offers", async () => {
    await render(); await offer("accepted");
    await act(async () => { window.dispatchEvent(new Event("appinstalled")); });
    await offer(); expect(host.querySelector("aside")).toBeNull();
    sessionStorage.clear(); vi.mocked(window.matchMedia).mockReturnValue({ matches: true } as MediaQueryList);
    await offer(); expect(host.querySelector("aside")).toBeNull();
  });
  it("reserves banner space above the actual fixed navigation and releases it on dismissal", async () => {
    const nav = document.createElement("nav"); nav.dataset.bottomNavigation = ""; nav.style.position = "fixed";
    nav.getBoundingClientRect = () => ({ height: 96 } as DOMRect); host.append(nav);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ height: 120 } as DOMRect);
    // Keep navigation outside React's managed host when the route mounts.
    document.body.append(nav);
    try {
      await render(); await offer();
      expect(document.body.style.getPropertyValue("--pwa-nav-height")).toBe("96px");
      expect(document.body.style.getPropertyValue("--pwa-reserved-space")).toBe("152px");
      await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Dismiss install prompt"]')!.click());
      expect(document.body.style.getPropertyValue("--pwa-reserved-space")).toBe("");
    } finally { nav.remove(); }
  });
});
