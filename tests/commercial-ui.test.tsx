import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
vi.mock("../app/super-admin/actions", () => ({ assignCommercialPlanFormAction: vi.fn(), saveCommercialTemplateFormAction: vi.fn() }));
vi.mock("../app/operation-actions", () => ({ prepareOperationAction: vi.fn() }));
import { CommercialTemplateForm, StudioCommercialForm } from "../app/components/commercial-forms";
import { UsageMetric, StudioCommercialUsage, CommercialUsageHistory } from "../app/components/commercial-usage-view";
import type { PlatformStudioCommercialView } from "../lib/commercial-views";
import type { CommercialConfigurationView, CommercialTemplateView } from "../lib/commercial-presentation";

const configuration: CommercialConfigurationView = { revision: 1, planId: "growth", planName: "Growth", templateVersion: 1, templateLimits: { maxCustomers: 100, maxTrainers: 5, maxMonthlyBookings: 1000 }, overrides: { maxCustomers: null, maxTrainers: null, maxMonthlyBookings: null }, limits: { maxCustomers: 100, maxTrainers: 5, maxMonthlyBookings: 1000 }, enforcementEnabled: false };
const template: CommercialTemplateView = { schemaVersion: 1, planId: "growth", name: "Growth", version: 2, status: "active", defaults: { maxCustomers: 150, maxTrainers: 8, maxMonthlyBookings: 2000 } };
const data: PlatformStudioCommercialView = { studio: { id: "studio-a", name: "Studio A", status: "active", timezone: "Asia/Kolkata" }, configuration, currentMonth: "2026-12", activeCustomers: 80, activeTrainers: 5, activeBookings: 500, coverage: "complete", membershipSource: "tracked_counter", history: [{ month: "2026-12", activeBookings: 500, updatedAt: "2026-12-04T10:00:00Z" }], nextCursor: null };
describe("Super Admin commercial views", () => {
  it("offers empty draft templates without invented numbers and an explicit review", () => {
    const html = renderToStaticMarkup(<CommercialTemplateForm planId="starter" template={null}/>);
    expect(html).toContain("Starter"); expect(html).toContain("Not configured");
    expect(html).toContain('name="reviewed"'); expect(html).toContain("Existing studio limits will stay unchanged");
    expect(html).not.toContain('name="enforcementEnabled"'); expect(html).not.toContain('value="100"');
  });
  it("previews a version change and protects existing over-limit memberships", () => {
    const html = renderToStaticMarkup(<StudioCommercialForm studioId="studio-a" configuration={configuration} templates={[template]} usage={{ maxCustomers: 200, maxTrainers: 0, maxMonthlyBookings: 0 }}/>);
    expect(html).toContain("Growth version 1"); expect(html).toContain("Growth version 2");
    expect(html).toContain("Proposed effective limits"); expect(html).toContain("150");
    expect(html).toContain("below current usage"); expect(html).toContain("enforcement remains disabled");
    expect(html).toMatch(/<input(?=[^>]*name="reason")(?=[^>]*required)/);
  });
  it("shows actual usage with accessible progress and warning labels", () => {
    const html = renderToStaticMarkup(<StudioCommercialUsage data={data}/>);
    expect(html).toContain("80 / 100"); expect(html).toContain("Approaching limit");
    expect(html).toContain("5 / 5"); expect(html).toContain("Limit reached");
    expect(html).toContain('aria-label="Active customers capacity usage"');
    expect(html).toContain("Enforcement is disabled");
  });
  it("keeps pending/unknown values distinct from zero and hides partial history", () => {
    const pending = { ...data, coverage: "pending_migration" as const, activeBookings: null, history: [{ month: "2026-12", activeBookings: null, updatedAt: null }] };
    const html = renderToStaticMarkup(<><StudioCommercialUsage data={pending}/><CommercialUsageHistory data={pending}/><UsageMetric label="Unknown maximum" usage={7} maximum={null}/></>);
    expect(html).toContain("Booking usage is pending migration"); expect(html).toContain("Unavailable"); expect(html).toContain("Not configured");
    expect(html).not.toContain("500"); expect(html).toContain("Counts remain unavailable");
  });
  it("labels month attribution and empty history without inventing rows", () => {
    const html = renderToStaticMarkup(<CommercialUsageHistory data={data}/>);
    expect(html).toContain("Confirmation month"); expect(html).toContain("Later cancellations adjust their original month"); expect(html).toContain("2026-12 (current)");
    expect(renderToStaticMarkup(<CommercialUsageHistory data={{ ...data, history: [] }}/>)).toContain("No recorded booking usage months yet");
  });
});
