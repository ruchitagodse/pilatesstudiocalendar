import "server-only";
import { FieldPath } from "firebase-admin/firestore";
import type { Principal } from "./auth/server";
import { getAdminDb } from "./firebase/admin";
import { withFirestoreQuota } from "./firebase/reads";
import { readStudioActor } from "./transaction-authority";
import { readMembershipUsage } from "./membership-usage";
import { bookingUsageMonth, monthlyBookingUsageSchema } from "./booking-usage-logic";
import { commercialLimitsSchema, commercialPlanNames } from "./commercial-logic";
import { capacityContact } from "./owner-usage-logic";

const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Read-only: recheck current Owner authority before reading tenant usage. */
export async function getOwnerUsage(principal: Principal, options: { history?: boolean; after?: string } = {}) {
  return withFirestoreQuota(() => getAdminDb().runTransaction(async tx => {
    const { studio, studioId } = await readStudioActor(tx, principal, ["owner"], "FORBIDDEN_OWNER_USAGE");
    const data = studio.data()!, commercial = data.commercial;
    const timezone = data.timezone as string, month = bookingUsageMonth(new Date(), timezone);
    const limits = commercial?.limits == null ? null : commercialLimitsSchema.parse(commercial.limits);
    const planId = commercial?.planId as keyof typeof commercialPlanNames | undefined;
    const membership = await readMembershipUsage(tx, studioId);
    const complete = data.bookingUsageState?.schemaVersion === 1 && data.bookingUsageState?.coverage === "complete";
    const collection = getAdminDb().collection(`studios/${studioId}/bookingUsage`);
    let activeBookings: number | null = null;
    const history: { month: string; activeBookings: number }[] = [];
    let nextCursor: string | null = null;
    if (complete) {
      const current = await tx.get(collection.doc(month));
      activeBookings = current.exists ? monthlyBookingUsageSchema.parse(current.data()).activeBookings : 0;
      if (options.history) {
        // Ascending key scans require no new index or persisted sort field.
        let query = collection.orderBy(FieldPath.documentId()).limit(13);
        if (options.after && monthPattern.test(options.after)) query = query.startAfter(options.after);
        const rows = await tx.get(query);
        for (const row of rows.docs.slice(0, 12)) {
          if (!monthPattern.test(row.id)) throw new Error("COMMERCIAL_BOOKING_USAGE_INVALID");
          history.push({ month: row.id, activeBookings: monthlyBookingUsageSchema.parse(row.data()).activeBookings });
        }
        if (rows.size > 12) nextCursor = history.at(-1)!.month;
      }
    }
    return {
      planName: planId && Object.hasOwn(commercialPlanNames, planId) ? commercialPlanNames[planId] : "Plan not assigned",
      timezone, month, limits, activeCustomers: membership.usage.activeCustomers,
      activeTrainers: membership.usage.activeTrainers, activeBookings, history, nextCursor,
      enforcementEnabled: commercial?.enforcementEnabled === true,
      contact: capacityContact(process.env.PROSPERA_CAPACITY_CONTACT_URL),
    };
  }));
}
export type OwnerUsage = Awaited<ReturnType<typeof getOwnerUsage>>;
