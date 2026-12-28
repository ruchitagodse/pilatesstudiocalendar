import { z } from "zod";
import type { Timestamp } from "firebase-admin/firestore";

export function bookingUsageMonth(instant: Date, timezone: string) {
  if (!Number.isFinite(instant.getTime()) || !timezone) throw new Error("COMMERCIAL_BOOKING_USAGE_INVALID");
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit" }).formatToParts(instant);
  return `${parts.find(part => part.type === "year")!.value}-${parts.find(part => part.type === "month")!.value}`;
}
function isTimestamp(value: unknown): value is Timestamp {
  if (!value || typeof value !== "object" || !("toMillis" in value) || typeof value.toMillis !== "function") return false;
  try { return Number.isFinite(value.toMillis()); } catch { return false; }
}
export const bookingAttributionSchema = z.object({
  schemaVersion: z.literal(1), rootBookingId: z.string().min(1).refine(value => !value.includes("/")),
  originalConfirmedAt: z.custom<Timestamp>(isTimestamp),
  confirmationMonth: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), timezone: z.string().min(1),
});
export type BookingAttribution = z.infer<typeof bookingAttributionSchema>;
export const monthlyBookingUsageSchema = z.object({
  schemaVersion: z.literal(1), activeBookings: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  revision: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
});
export const bookingContributionSchema = z.object({ schemaVersion: z.literal(1), counted: z.boolean() });

export function validBookingAttribution(value: unknown, rootBookingId: string): BookingAttribution | null {
  const parsed = bookingAttributionSchema.safeParse(value);
  if (!parsed.success || parsed.data.rootBookingId !== rootBookingId) return null;
  try {
    return bookingUsageMonth(new Date(parsed.data.originalConfirmedAt.toMillis()), parsed.data.timezone) === parsed.data.confirmationMonth ? parsed.data : null;
  } catch { return null; }
}
export function sameBookingAttribution(a: BookingAttribution, b: BookingAttribution) {
  return a.rootBookingId === b.rootBookingId && a.originalConfirmedAt.toMillis() === b.originalConfirmedAt.toMillis() && a.confirmationMonth === b.confirmationMonth && a.timezone === b.timezone;
}
export function bookingUsageDelta(wasCounted: boolean, outcome: "retained" | "cancelled") {
  return Number(outcome === "retained") - Number(wasCounted);
}
