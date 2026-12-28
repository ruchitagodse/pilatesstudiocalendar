// Internal transaction primitive shared by trusted live writers and migration.
// Never cache this context across transaction callback attempts.
import { FieldValue } from "firebase-admin/firestore";
export async function readCommercialUsageGuard(tx, db, studioId) {
  const ref = db.doc(`studios/${studioId}/usage/migrationGuard`), snapshot = await tx.get(ref);
  const data = snapshot.data();
  if (snapshot.exists && (data.schemaVersion !== 1 || !Number.isSafeInteger(data.bookingRevision) || data.bookingRevision < 0 ||
      !Number.isSafeInteger(data.membershipRevision) || data.membershipRevision < 0)) throw new Error("COMMERCIAL_MIGRATION_GUARD_INVALID");
  return { ref, bookingRevision: data?.bookingRevision ?? 0, membershipRevision: data?.membershipRevision ?? 0, activeRunId: data?.activeRunId ?? null, staged: false };
}

export function stageCommercialUsageGuard(tx, guard, resource) {
  if (guard.staged) return;
  guard.staged = true;
  const key = resource === "bookings" ? "bookingRevision" : "membershipRevision";
  const next = guard[key] + 1;
  if (!Number.isSafeInteger(next)) throw new Error("COMMERCIAL_MIGRATION_GUARD_INVALID");
  tx.set(guard.ref, { schemaVersion: 1,
    bookingRevision: FieldValue.increment(resource === "bookings" ? 1 : 0),
    membershipRevision: FieldValue.increment(resource === "bookings" ? 0 : 1),
  }, { merge: true });
}

/** @returns {{schemaVersion: 1, customer: boolean, trainer: boolean}} */
export function membershipContributionValue(member) {
  const active = member?.status === "active", roles = Array.isArray(member?.roles) ? member.roles : [];
  return { schemaVersion: 1, customer: active && roles.includes("customer"), trainer: active && roles.includes("trainer") };
}
