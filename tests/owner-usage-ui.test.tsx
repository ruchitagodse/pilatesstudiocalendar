import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { OwnerUsageCard, OwnerUsagePanel, UsageMeter } from "../app/components/owner-usage";
import { capacityContact, capacityMessage } from "../lib/owner-usage-logic";
import { commercialUsageStatus } from "../lib/commercial-presentation";
import type { OwnerUsage } from "../lib/owner-usage";
import type { Principal } from "../lib/auth/server";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import styles from "../app/components/owner-usage.module.css";

vi.mock("../lib/owner-usage", () => ({ getOwnerUsage: vi.fn() }));
const usage: OwnerUsage = { planName: "Starter", timezone: "Asia/Kolkata", month: "2026-12", limits: { maxCustomers: 100, maxTrainers: 5, maxMonthlyBookings: 1000 }, activeCustomers: 80, activeTrainers: 1, activeBookings: 1000, history: [], nextCursor: null, enforcementEnabled: false, contact: null };

describe("Owner commercial usage presentation", () => {
  it("uses exact boundaries before presentation rounding, including zero and overage", () => {
    for (const [count, status] of [[7999, "Normal"], [8000, "Approaching limit"], [9999, "Approaching limit"], [10000, "Limit reached"], [10001, "Limit reached"]] as const) expect(commercialUsageStatus(count, 10000)).toBe(status);
    expect(commercialUsageStatus(0, 0)).toBe("Limit reached");
    expect(commercialUsageStatus(0, null)).toBe("Limit not configured");
    expect(commercialUsageStatus(null, 100)).toBe("Pending migration");
  });
  it("clamps the visual range while exposing exact counts to assistive technology", () => {
    const html = renderToStaticMarkup(<UsageMeter label="Active customers" used={105} limit={100} />);
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="100"');
    expect(html).toContain('aria-valuetext="105 / 100. Limit reached"');
    for (const [used, limit] of [[null, 100], [5, null]] as const) expect(renderToStaticMarkup(<UsageMeter label="Bookings" used={used} limit={limit} />)).not.toContain('role="progressbar"');
  });
  it("shows the same approved message for each resource, with optional contact only", () => {
    for (const reached of [{ activeCustomers: 100, activeBookings: 0 }, { activeTrainers: 5, activeBookings: 0 }, { activeBookings: 1000 }]) {
      const html = renderToStaticMarkup(<OwnerUsagePanel usage={{ ...usage, ...reached }} detail />);
      // React HTML-escapes apostrophes; decode only those for exact-copy comparison.
      expect(html.replaceAll("&#x27;", "'")).toContain(capacityMessage);
      expect(html).not.toContain('href="mailto:');
      expect(html).not.toContain("Upgrade");
    }
    const html = renderToStaticMarkup(<OwnerUsagePanel usage={{ ...usage, contact: "mailto:capacity@example.test" }} />);
    expect(html).toContain('href="mailto:capacity@example.test"');
    expect(renderToStaticMarkup(<OwnerUsagePanel usage={{ ...usage, activeCustomers: 1, activeBookings: 1 }} />).replaceAll("&#x27;", "'")).not.toContain(capacityMessage);
  });
  it("keeps pending usage explicit and omits the card for non-owners", async () => {
    expect(renderToStaticMarkup(<OwnerUsagePanel usage={{ ...usage, activeBookings: null }} />)).toContain("pending migration");
    for (const role of ["staff", "trainer", "customer"] as const) expect(await OwnerUsageCard({ principal: { roles: [role] } as Principal })).toBeNull();
  });
  it("allows configured HTTPS/email destinations and rejects unsafe links", () => {
    expect(capacityContact("https://example.test/contact")).toBe("https://example.test/contact");
    expect(capacityContact("mailto:hello@example.test")).toBe("mailto:hello@example.test");
    for (const value of [undefined, "", "javascript:alert(1)", "http://example.test", "https://user:password@example.test", "mailto:hello@example.test?bcc=other@example.test", "mailto:bad", "https://example.test\n"]) expect(capacityContact(value)).toBeNull();
  });
  if (process.env.OWNER_USAGE_PREVIEW === "1") it("renders local responsive review fixtures", () => {
    const css = readFileSync("app/components/owner-usage.module.css", "utf8").replace(/\.([a-zA-Z][\w-]*)/g, (match, name) => styles[name] ? `.${styles[name]}` : match);
    const panel = renderToStaticMarkup(<OwnerUsagePanel usage={{ ...usage, contact: "mailto:capacity@example.test" }} detail />);
    const doc = `<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>*{box-sizing:border-box}body{margin:0;font:16px Arial;background:#f6f5f1;padding:16px}${css}</style></head><body><h1>Plan &amp; usage</h1>${panel}</body></html>`;
    mkdirSync("node_modules/.cache", { recursive: true });
    writeFileSync("node_modules/.cache/owner-usage-preview.html", `<html><body style="font-family:Arial"><h1>Owner usage responsive fixtures</h1>${[320, 390, 1024].map(width => `<h2>${width}px</h2><iframe title="${width}px owner usage" style="border:1px solid #ddd;width:${width}px;height:950px" srcdoc="${doc.replaceAll("&", "&amp;").replaceAll('"', "&quot;")}"></iframe>`).join("")}</body></html>`);
  });
});
