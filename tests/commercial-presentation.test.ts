import { describe, expect, it } from "vitest";
import { commercialAssignmentFormInput, commercialTemplateFormInput, commercialUsageStatus, previewCommercialLimits } from "../lib/commercial-presentation";
import { emptyCommercialOverrides } from "../lib/commercial-logic";
import { parseOperationInput } from "../lib/operation-receipts";
import { canonicalOperationIntent } from "../lib/operation-intent";

const operationId = "11111111-1111-4111-8111-111111111111";
describe("commercial UI validation and status", () => {
  it("distinguishes exact warning boundaries, zero limits and unknown values", () => {
    expect(commercialUsageStatus(79, 100)).toBe("Normal");
    for (const value of [80, 99]) expect(commercialUsageStatus(value, 100)).toBe("Approaching limit");
    for (const value of [100, 101]) expect(commercialUsageStatus(value, 100)).toBe("Limit reached");
    expect(commercialUsageStatus(0, 0)).toBe("Limit reached");
    expect(commercialUsageStatus(1, 0)).toBe("Limit reached");
    expect(commercialUsageStatus(null, 100)).toBe("Pending migration");
    expect(commercialUsageStatus(5, null)).toBe("Limit not configured");
  });
  it("keeps draft defaults unknown until all three are configured", () => {
    const input = { planId: "starter", expectedVersion: "0", status: "draft", maxCustomers: "", maxTrainers: "", maxMonthlyBookings: "", operationId };
    expect(commercialTemplateFormInput(input).defaults).toBeNull();
    expect(() => commercialTemplateFormInput({ ...input, status: "active" })).toThrow();
    expect(() => commercialTemplateFormInput({ ...input, maxCustomers: "10" })).toThrow();
  });
  it("preserves blank overrides versus explicit zero and rejects invalid numbers/reasons", () => {
    const input = { studioId: "studio-a", planId: "growth", expectedRevision: "1", expectedTemplateVersion: "2", maxCustomers: "0", maxTrainers: "", maxMonthlyBookings: "1000", reason: "Reviewed", operationId };
    expect(commercialAssignmentFormInput(input).overrides).toEqual({ maxCustomers: 0, maxTrainers: null, maxMonthlyBookings: 1000 });
    for (const maxCustomers of ["-1", "1.5", "Infinity", "not a number", "9007199254740992"]) expect(() => commercialAssignmentFormInput({ ...input, maxCustomers })).toThrow();
    expect(() => commercialAssignmentFormInput({ ...input, reason: "" })).toThrow();
  });
  it("previews from the selected snapshot without treating missing defaults as zero", () => {
    expect(previewCommercialLimits(null, emptyCommercialOverrides())).toEqual(emptyCommercialOverrides());
    expect(previewCommercialLimits({ maxCustomers: 100, maxTrainers: 5, maxMonthlyBookings: 1000 }, { ...emptyCommercialOverrides(), maxCustomers: 0 })).toEqual({ maxCustomers: 0, maxTrainers: 5, maxMonthlyBookings: 1000 });
  });
  it("issues the same immutable receipt intent from a form and a structured API input", async () => {
    const raw = { studioId: "studio-a", planId: "growth", expectedRevision: "1", expectedTemplateVersion: "2", maxCustomers: "", maxTrainers: "4", maxMonthlyBookings: "", reason: "Reviewed", operationId, reviewed: "on", enforcementEnabled: "true" };
    const fromForm = await parseOperationInput("commercial.studio.assign", raw);
    const fromApi = await parseOperationInput("commercial.studio.assign", commercialAssignmentFormInput(raw));
    expect(canonicalOperationIntent("commercial.studio.assign", fromForm)).toBe(canonicalOperationIntent("commercial.studio.assign", fromApi));
    expect(fromForm).not.toHaveProperty("enforcementEnabled");
  });
});
