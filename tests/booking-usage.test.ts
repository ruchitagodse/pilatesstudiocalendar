import { Timestamp } from "firebase-admin/firestore";
import { describe, expect, it } from "vitest";
import { bookingUsageDelta, bookingUsageMonth, validBookingAttribution } from "../lib/booking-usage-logic";
import { analyzeCommercialHistory } from "../lib/commercial-history.mjs";

describe("monthly booking usage attribution", () => {
  it("uses the studio calendar month, including year and offset boundaries", () => {
    const at = new Date("2026-12-31T20:00:00Z");
    expect(bookingUsageMonth(at, "Asia/Kolkata")).toBe("2027-01");
    expect(bookingUsageMonth(at, "America/Los_Angeles")).toBe("2026-12");
    expect(bookingUsageMonth(new Date("2026-03-01T00:30:00Z"), "America/New_York")).toBe("2026-02");
  });
  it("handles daylight-saving transitions without using the slot date", () => {
    expect(bookingUsageMonth(new Date("2026-03-08T06:59:59Z"), "America/New_York")).toBe("2026-03");
    expect(bookingUsageMonth(new Date("2026-03-08T07:00:00Z"), "America/New_York")).toBe("2026-03");
    expect(() => bookingUsageMonth(new Date(), "Not/AZone")).toThrow();
    expect(() => bookingUsageMonth(new Date(NaN), "UTC")).toThrow();
  });
  it("retains a counted unit across MOVE/attendance and releases cancellation once", () => {
    expect(bookingUsageDelta(true, "retained")).toBe(0);
    expect(bookingUsageDelta(true, "cancelled")).toBe(-1);
    expect(bookingUsageDelta(false, "cancelled")).toBe(0);
    expect(bookingUsageDelta(false, "retained")).toBe(1);
  });
  it("rejects inconsistent or missing original attribution", () => {
    const input = { schemaVersion: 1, rootBookingId: "original", originalConfirmedAt: Timestamp.fromDate(new Date("2026-01-31T20:00:00Z")), confirmationMonth: "2026-02", timezone: "Asia/Kolkata" };
    expect(validBookingAttribution(input, "original")).not.toBeNull();
    expect(validBookingAttribution({ ...input, confirmationMonth: "2026-01" }, "original")).toBeNull();
    expect(validBookingAttribution(input, "other-root")).toBeNull();
    expect(validBookingAttribution({ ...input, originalConfirmedAt: null }, "original")).toBeNull();
  });
  it("reconciles explicit studio-time attribution even if old Slot display timezone differs", () => {
    const confirmedAt = Timestamp.fromDate(new Date("2026-01-31T20:00:00Z"));
    const root = { id: "original", customerUid: "c", subscriptionId: "s", reservationLedgerId: "r", slotId: "slot", confirmedAt, timezone: "UTC", status: "confirmed", commercialAttribution: { schemaVersion: 1, rootBookingId: "original", originalConfirmedAt: confirmedAt, confirmationMonth: "2026-02", timezone: "Asia/Kolkata" } };
    const input = { members: [], bookings: [root], reservations: [{ id: "r", subscriptionId: "s", referenceId: "original", action: "reservation", amount: -1 }] };
    expect(analyzeCommercialHistory(input).monthlyActiveBookings).toEqual({ "2026-02": 1 });
    expect(analyzeCommercialHistory({ ...input, bookings: [{ ...root, commercialAttribution: { ...root.commercialAttribution, confirmationMonth: "2026-01" } }] }).monthlyActiveBookings).toBeNull();
  });
});
