import "server-only";
import { FieldPath } from "firebase-admin/firestore";
import { z } from "zod";
import type { Principal } from "./auth/server";
import { getAdminDb } from "./firebase/admin";
import { withFirestoreQuota } from "./firebase/reads";
import { validCursor } from "./firebase/pagination";
import { readCommercialPlatformActor } from "./commercial";
import { commercialLimitsSchema, commercialOverridesSchema, commercialPlanIdSchema, emptyCommercialOverrides } from "./commercial-logic";
import { previewCommercialLimits, type CommercialConfigurationView } from "./commercial-presentation";
import { readMembershipUsage } from "./membership-usage";
import { bookingUsageMonth, monthlyBookingUsageSchema } from "./booking-usage-logic";

const configurationSchema = z.object({ schemaVersion: z.literal(1), revision: z.number().int().positive(), planId: commercialPlanIdSchema.nullable(), planName: z.string().nullable(), templateVersion: z.number().int().positive().nullable(), templateLimits: commercialLimitsSchema.nullable(), overrides: commercialOverridesSchema, enforcementEnabled: z.boolean() });
const monthId = /^\d{4}-(0[1-9]|1[0-2])$/;
function usageCount(data: FirebaseFirestore.DocumentData | undefined, complete: boolean): number | null {
  if (!complete) return null;
  if (!data) return 0;
  const parsed = monthlyBookingUsageSchema.safeParse(data);
  if (!parsed.success) throw new Error("COMMERCIAL_BOOKING_USAGE_INVALID");
  return parsed.data.activeBookings;
}
function updatedAt(value: unknown): string | null {
  if (!value || typeof value !== "object" || !("toDate" in value) || typeof value.toDate !== "function") return null;
  const date = value.toDate();
  return date instanceof Date && Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

/** Separate verified platform boundary; never impersonates a studio Owner. */
export async function getPlatformStudioCommercial(principal: Principal, studioId: string, after?: string) {
  if (!validCursor(studioId) || (after !== undefined && !monthId.test(after))) throw new Error("COMMERCIAL_VIEW_INPUT_INVALID");
  return withFirestoreQuota(() => getAdminDb().runTransaction(async tx => {
    await readCommercialPlatformActor(tx, principal);
    const root = getAdminDb().doc(`studios/${studioId}`), studio = await tx.get(root);
    if (!studio.exists) throw new Error("STUDIO_NOT_FOUND");
    const data = studio.data()!, timezone = String(data.timezone ?? "");
    let month: string;
    try { month = bookingUsageMonth(new Date(), timezone); } catch { throw new Error("COMMERCIAL_STUDIO_CONFIGURATION_INVALID"); }
    const config = data.commercial === undefined ? null : configurationSchema.parse(data.commercial);
    const configuration: CommercialConfigurationView = config ? { ...config, limits: previewCommercialLimits(config.templateLimits, config.overrides) } : {
      revision: 0, planId: null, planName: null, templateVersion: null, templateLimits: null, overrides: emptyCommercialOverrides(), limits: previewCommercialLimits(null, emptyCommercialOverrides()), enforcementEnabled: false,
    };
    // Chronological key scans work without a new field/index or historical backfill.
    let query = root.collection("bookingUsage").orderBy(FieldPath.documentId(), "asc").limit(21);
    if (after) query = query.startAfter(after);
    const [membership, current, history] = await Promise.all([readMembershipUsage(tx, studioId), tx.get(root.collection("bookingUsage").doc(month)), tx.get(query)]);
    const complete = data.bookingUsageState?.schemaVersion === 1 && data.bookingUsageState.coverage === "complete";
    const rows = history.docs.slice(0, 20).map(doc => {
      if (!monthId.test(doc.id)) throw new Error("COMMERCIAL_BOOKING_USAGE_INVALID");
      return { month: doc.id, activeBookings: usageCount(doc.data(), complete), updatedAt: updatedAt(doc.data().updatedAt) };
    });
    return {
      studio: { id: studioId, name: String(data.name ?? "Studio"), status: String(data.status ?? "Unknown"), timezone }, configuration,
      currentMonth: month, activeCustomers: membership.usage.activeCustomers, activeTrainers: membership.usage.activeTrainers,
      activeBookings: usageCount(current.data(), complete), coverage: complete ? "complete" as const : "pending_migration" as const,
      membershipSource: membership.initialized ? "live_memberships" as const : "tracked_counter" as const,
      history: rows, nextCursor: history.size > 20 ? rows.at(-1)!.month : null,
    };
  }));
}
export type PlatformStudioCommercialView = Awaited<ReturnType<typeof getPlatformStudioCommercial>>;
