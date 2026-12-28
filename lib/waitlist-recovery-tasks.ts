import "server-only";

import { FieldValue, Timestamp, type DocumentReference, type Transaction } from "firebase-admin/firestore";
import { getAdminDb } from "./firebase/admin";
import { validCursor } from "./firebase/pagination";

export function waitlistRecoveryRef(studioId: string, slotId: string) {
  if (!validCursor(studioId) || !validCursor(slotId)) throw new Error("INVALID_WAITLIST_RECOVERY_REFERENCE");
  return getAdminDb().doc(`studios/${studioId}/waitlistRecovery/${slotId}`);
}

export type WaitlistRecoveryLease = { ref: DocumentReference; token: string; generation: number };

export class WaitlistRecoveryLeaseLostError extends Error {
  readonly code = "WAITLIST_RECOVERY_LEASE_LOST";
  constructor() { super("WAITLIST_RECOVERY_LEASE_LOST"); this.name = "WaitlistRecoveryLeaseLostError"; }
}

/** Read in EACH effect transaction; call the returned check again before writes. */
export async function readWaitlistRecoveryLease(tx: Transaction, studioId: string, slotId: string, lease: WaitlistRecoveryLease) {
  if (lease.ref.path !== waitlistRecoveryRef(studioId, slotId).path) throw new WaitlistRecoveryLeaseLostError();
  const current = (await tx.get(lease.ref)).data();
  const check = () => {
    const expiresAt = current?.dueAt?.toMillis();
    if (current?.state !== "processing" || !lease.token || current.leaseToken !== lease.token ||
        !Number.isSafeInteger(lease.generation) || lease.generation < 1 || current.generation !== lease.generation ||
        typeof expiresAt !== "number" || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) throw new WaitlistRecoveryLeaseLostError();
  };
  check();
  return check;
}

/** Call only inside the authorized transaction which actually opens capacity. */
export function enqueueWaitlistRecovery(tx: Transaction, studioId: string, slotId: string, requestedBy: string) {
  tx.set(waitlistRecoveryRef(studioId, slotId), {
    state: "pending", generation: FieldValue.increment(1), requestedBy,
    dueAt: Timestamp.now(), requestedAt: FieldValue.serverTimestamp(), attempts: 0,
    leaseToken: FieldValue.delete(), lastErrorCode: FieldValue.delete(), completedAt: FieldValue.delete(),
  }, { merge: true });
}
