import { describe, expect, it } from "vitest";
import { Timestamp } from "firebase-admin/firestore";
import { commercialAssignmentSchema, commercialSnapshot, commercialTemplateInputSchema, effectiveCommercialLimits, emptyCommercialOverrides } from "../lib/commercial-logic";
import { analyzeCommercialHistory } from "../lib/commercial-history.mjs";
import { parseDryRunArguments } from "../scripts/migrate-commercial-usage.mjs";

const limits = { maxCustomers: 10, maxTrainers: 2, maxMonthlyBookings: 50 }; // Test fixtures, never defaults.
const op = "11111111-1111-4111-8111-111111111111";
const root = { id: "root", customerUid: "customer", subscriptionId: "sub", reservationLedgerId: "reservation", slotId: "slot", status: "confirmed", confirmedAt: Timestamp.fromDate(new Date("2026-01-31T20:00:00Z")), timezone: "Asia/Kolkata" };
const reservation = { id: "reservation", subscriptionId: "sub", action: "reservation", amount: -1, referenceId: "root", slotId: "slot" };
const analyze = (bookings = [root], reservations = [reservation]) => analyzeCommercialHistory({ members: [], bookings, reservations });

describe("Phase 1 commercial configuration", () => {
  it("allows all three draft templates without commercial numbers", () => {
    for (const planId of ["starter", "growth", "pro"]) {
      expect(commercialTemplateInputSchema.safeParse({ planId, status: "draft", defaults: null, expectedVersion: 0, operationId: op }).success).toBe(true);
    }
    expect(commercialSnapshot(null)).toMatchObject({ planId: null, limits: null, enforcementEnabled: false, migrationState: "pending_migration" });
  });
  it("requires complete numeric limits for active templates, rejects extra authority fields", () => {
    const input = { planId: "growth", status: "active", defaults: limits, expectedVersion: 0, operationId: op };
    expect(commercialTemplateInputSchema.safeParse(input).success).toBe(true);
    for (const defaults of [null, { ...limits, maxCustomers: -1 }, { ...limits, maxTrainers: 1.5 }, { ...limits, maxMonthlyBookings: Infinity }, { maxCustomers: 1 }]) {
      expect(commercialTemplateInputSchema.safeParse({ ...input, defaults }).success).toBe(false);
    }
    expect(commercialTemplateInputSchema.safeParse({ ...input, enforcementEnabled: true }).success).toBe(false);
    expect(commercialAssignmentSchema.safeParse({ studioId: "a/b", planId: "growth", expectedTemplateVersion: 1, expectedRevision: 0, overrides: emptyCommercialOverrides(), reason: "test", operationId: op }).success).toBe(false);
  });
  it("computes independent overrides, including zero, and preserves unknown defaults", () => {
    const overrides = { ...emptyCommercialOverrides(), maxCustomers: 0, maxTrainers: 8 };
    expect(effectiveCommercialLimits(limits, overrides)).toEqual({ ...limits, maxCustomers: 0, maxTrainers: 8 });
    expect(effectiveCommercialLimits(null, overrides)).toBeNull();
    expect(effectiveCommercialLimits(null, { ...limits })).toEqual(limits);
  });
});

describe("commercial migration dry-run attribution", () => {
  it("uses confirmation time in the recorded timezone, retaining attended/no-show units", () => {
    for (const status of ["confirmed", "attended", "no-show"]) expect(analyze([{ ...root, status }]).monthlyActiveBookings).toEqual({ "2026-02": 1 });
  });
  it("releases both free and late cancellations and voided bookings", () => {
    for (const status of ["cancelled-free", "cancelled-late", "voided"]) expect(analyze([{ ...root, status }]).monthlyActiveBookings).toEqual({ "2026-02": 0 });
  });
  it("counts a reciprocal MOVE chain once in its original month and releases it after later cancellation", () => {
    const original = { ...root, status: "cancelled-free", rescheduledToBookingId: "next", rescheduleOperationId: "move" };
    const successor = { ...root, id: "next", confirmedAt: Timestamp.fromDate(new Date("2026-03-01")), rescheduledFromBookingId: "root", operationId: "move" };
    expect(analyze([original, successor]).monthlyActiveBookings).toEqual({ "2026-02": 1 });
    expect(analyze([original, { ...successor, status: "cancelled-late" }]).monthlyActiveBookings).toEqual({ "2026-02": 0 });
  });
  it("returns no estimated or partial totals when timestamps, timezone, funding or links are ambiguous", () => {
    for (const booking of [{ ...root, confirmedAt: null }, { ...root, timezone: "" }, { ...root, timezone: "Bad/Zone" }, { ...root, rescheduledFromBookingId: "missing" }, { ...root, rescheduledToBookingId: "missing" }]) {
      const report = analyze([booking as typeof root]);
      expect(report).toMatchObject({ migrationState: "pending_migration", enforcementEnabled: false, monthlyActiveBookings: null, attributions: null });
      expect(report.exceptions.length).toBeGreaterThan(0);
    }
    expect(analyze([root], []).monthlyActiveBookings).toBeNull();
    expect(analyze([root, { ...root, id: "duplicate" }]).monthlyActiveBookings).toBeNull();
  });
  it("counts active memberships by role, not subscriptions or invitations", () => {
    const report = analyzeCommercialHistory({ members: [{ status: "active", roles: ["customer", "trainer"] }, { status: "inactive", roles: ["customer"] }, { status: "pending", roles: ["trainer"] }, { status: "active", roles: ["owner"] }], bookings: [], reservations: [] });
    expect(report).toMatchObject({ activeCustomers: 1, activeTrainers: 1, monthlyActiveBookings: {}, enforcementEnabled: false });
  });
  it("requires explicit target confirmation and has no write/apply mode", () => {
    const args = ["--dry-run", "--project=demo-studioflow", "--studio=studio-a"];
    const env = { FIREBASE_PROJECT_ID: "demo-studioflow", FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080" };
    expect(parseDryRunArguments(args, env)).toEqual({ projectId: "demo-studioflow", studioId: "studio-a" });
    for (const bad of [args.slice(1), [...args, "--apply"], [...args, "--studio=other"], ["--dry-run", "--project=wrong", "--studio=a"]]) expect(() => parseDryRunArguments(bad, env)).toThrow();
  });
});
