import "server-only";
import { FieldValue, type DocumentData, type DocumentReference, type DocumentSnapshot, type Transaction } from "firebase-admin/firestore";
import { getAdminDb } from "./firebase/admin";
import { fixedDocumentId, fixedOwnerWorkSchema, fixedScheduleSchema, fixedSeriesSchema, FixedScheduleConflictError } from "./fixed-schedule-contracts";

export const fixedGenerationFlag = "fixedScheduleGenerationEnabled";
/** Default off, including malformed truthy values. Read again in each future effect transaction. */
export async function readFixedGenerationGate(tx: Transaction, studioId: string) {
  const id = fixedDocumentId.parse(studioId);
  const studio = await tx.get(getAdminDb().doc(`studios/${id}`));
  return { studio, enabled: studio.exists && studio.data()?.status === "active" && studio.data()?.[fixedGenerationFlag] === true };
}

export class FixedWorkerLeaseLostError extends Error {
  readonly code = "FIXED_WORKER_LEASE_LOST";
  constructor() { super("FIXED_WORKER_LEASE_LOST"); this.name = "FixedWorkerLeaseLostError"; }
}

/** No route/claim/scanner: trusted server code must authenticate invocation first.
 * Scope/kind/customer/funding come from persisted owner path/data, never a payload Principal.
 * Firebase Auth account checks remain outside the Firestore transaction, before dispatch.
 */
export async function readFixedOwnerLease(tx: Transaction, lease: { ref: DocumentReference; token: string; generation: number }) {
  const parts = lease.ref.path.split("/");
  if (parts.length !== 4 || parts[0] !== "studios" || !["slotSeries", "fixedSchedules"].includes(parts[2])) throw new Error("INVALID_FIXED_WORKER_OWNER");
  const studioId = fixedDocumentId.parse(parts[1]), ownerId = fixedDocumentId.parse(parts[3]);
  if (lease.ref.firestore !== getAdminDb()) throw new Error("INVALID_FIXED_WORKER_OWNER");
  const [gate, owner] = await Promise.all([readFixedGenerationGate(tx, studioId), tx.get(lease.ref)]);
  if (!gate.enabled) throw new Error("FIXED_GENERATION_DISABLED");
  if (!owner.exists) throw new Error("FIXED_OWNER_NOT_FOUND");
  const data = owner.data()!, work = fixedOwnerWorkSchema.parse(data.work);
  const kind = parts[2] === "slotSeries" ? "materialization" : "allocation";
  const checkLease = () => {
    if (work.kind !== kind || work.state !== "processing" || !lease.token || work.leaseToken !== lease.token || work.generation !== lease.generation || !Number.isSafeInteger(lease.generation) || work.leaseExpiresAtMs === null || work.leaseExpiresAtMs <= Date.now()) throw new FixedWorkerLeaseLostError();
  };
  checkLease();
  return { studioId, ownerId, owner, kind, checkLease };
}

export async function readFixedWorkerAuthority(tx: Transaction, lease: { ref: DocumentReference; token: string; generation: number }) {
  const {studioId,ownerId,owner,kind,checkLease}=await readFixedOwnerLease(tx,lease);
  const data=owner.data()!;
  if (kind === "materialization") {
    const series = fixedSeriesSchema.parse(data);
    if (series.studioId !== studioId || series.status !== "active") throw new Error("FIXED_OWNER_INELIGIBLE");
    const [trainer, cls] = await Promise.all([tx.get(getAdminDb().doc(`studios/${studioId}/members/${series.trainerUid}`)), tx.get(getAdminDb().doc(`studios/${studioId}/classes/${series.classId}`))]);
    if (!trainer.exists || trainer.data()?.status !== "active" || !Array.isArray(trainer.data()?.roles) || !trainer.data()?.roles.includes("trainer") || !cls.exists || cls.data()?.status === "retired") throw new Error("FIXED_OWNER_INELIGIBLE");
  } else {
    const schedule = fixedScheduleSchema.parse(data);
    if (schedule.studioId !== studioId || schedule.customerUid !== ownerId || schedule.status !== "active" || !schedule.boundSubscriptionId) throw new Error("FIXED_OWNER_INELIGIBLE");
    const [member, sub] = await Promise.all([tx.get(getAdminDb().doc(`studios/${studioId}/members/${ownerId}`)), tx.get(getAdminDb().doc(`studios/${studioId}/subscriptions/${schedule.boundSubscriptionId}`))]);
    const ends = sub.data()?.effectiveEndsAt ?? sub.data()?.endsAt;
    if (!member.exists || member.data()?.status !== "active" || !Array.isArray(member.data()?.roles) || !member.data()?.roles.includes("customer") || !sub.exists || sub.data()?.customerUid !== ownerId || sub.data()?.status !== "active" || typeof ends?.toMillis !== "function" || !Number.isFinite(ends.toMillis()) || ends.toMillis() <= Date.now()) throw new Error("FIXED_OWNER_INELIGIBLE");
  }
  checkLease();
  return { studioId, ownerId, owner, kind, checkLease };
}

/** Coordination seam only. All placement writers join this protocol in Slice 3. */
export async function readCustomerPlacementGuard(tx: Transaction, studioId: string, customerUid: string) {
  const studio = fixedDocumentId.parse(studioId), customer = fixedDocumentId.parse(customerUid);
  const member = await tx.get(getAdminDb().doc(`studios/${studio}/members/${customer}`));
  if (!member.exists) throw new Error("MEMBERSHIP_INACTIVE");
  const revision = member.data()?.bookingPlacementRevision ?? 0;
  if (!Number.isSafeInteger(revision) || revision < 0 || revision >= Number.MAX_SAFE_INTEGER) throw new Error("INVALID_PLACEMENT_REVISION");
  return { revision: revision as number, stage: () => tx.update(member.ref, { bookingPlacementRevision: FieldValue.increment(1) }) };
}

/** Closure creation/settlement is Slice 5. Missing metadata preserves legacy behavior. */
export function assertSlotMutationOpen(slot: DocumentSnapshot) {
  if (!slot.exists) throw new Error("SLOT_NOT_FOUND");
  const closure = slot.data()?.fixedClosure;
  if (closure !== undefined && closure !== null) throw new Error("SLOT_CLOSURE_BLOCKED");
}

/** Separate guards for occurrence choice and exclusive Booking attribution; no linking writes. */
export function assertFixedAttributionAvailable(booking: DocumentData, occurrence: { identity: { customerUid: string }; fulfillment: { bookingId: string | null } }, expected: { customerUid: string; bookingId: string; occurrenceId: string }) {
  if (booking.customerUid !== expected.customerUid || occurrence.identity.customerUid !== expected.customerUid || booking.status !== "confirmed") throw new Error("BOOKING_INVALID");
  if (booking.fixedOccurrenceId !== undefined && booking.fixedOccurrenceId !== expected.occurrenceId || occurrence.fulfillment.bookingId !== null && occurrence.fulfillment.bookingId !== expected.bookingId) throw new FixedScheduleConflictError();
}
