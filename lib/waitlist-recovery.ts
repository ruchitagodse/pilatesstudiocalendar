import "server-only";

import { randomUUID } from "node:crypto";
import { FieldValue, Timestamp, type DocumentReference } from "firebase-admin/firestore";
import { getAdminDb } from "./firebase/admin";
import { readQuery, withFirestoreQuota } from "./firebase/reads";
import { readWaitlistRecoveryLease, WaitlistRecoveryLeaseLostError, waitlistRecoveryRef, type WaitlistRecoveryLease } from "./waitlist-recovery-tasks";
import { promoteOneWaitlistEntry } from "./waitlist";

type Claim = WaitlistRecoveryLease & { studioId: string; slotId: string; attempts: number };

async function claim(ref: DocumentReference, force: boolean): Promise<Claim | null> {
  const parts = ref.path.split("/");
  if (parts.length !== 4 || parts[0] !== "studios" || parts[2] !== "waitlistRecovery") throw new Error("INVALID_WAITLIST_RECOVERY_REFERENCE");
  return withFirestoreQuota(() => getAdminDb().runTransaction(async tx => {
    const snapshot = await tx.get(ref);
    const task = snapshot.data();
    if (!task || !["pending", "processing"].includes(task.state)) return null;
    const due = task.dueAt?.toMillis();
    if (typeof due !== "number" || !Number.isFinite(due) || due > Date.now() && (!force || task.state === "processing")) return null;
    if (!Number.isSafeInteger(task.generation) || task.generation < 1) throw new Error("INVALID_WAITLIST_RECOVERY_TASK");
    const token = randomUUID();
    const attempts = Number(task.attempts ?? 0) + 1;
    tx.update(ref, { state: "processing", leaseToken: token, dueAt: Timestamp.fromMillis(Date.now() + 120_000), attempts });
    return { ref, studioId: parts[1], slotId: parts[3], token, generation: Number(task.generation), attempts };
  }));
}

async function settle(task: Claim, complete: boolean, failed: boolean) {
  try { return await withFirestoreQuota(() => getAdminDb().runTransaction(async tx => {
    const checkLease = await readWaitlistRecoveryLease(tx, task.studioId, task.slotId, task);
    const delay = failed ? Math.min(300_000, 15_000 * 2 ** Math.min(task.attempts - 1, 5)) : 0;
    checkLease();
    tx.update(task.ref, {
      state: complete ? "complete" : "pending", dueAt: Timestamp.fromMillis(Date.now() + delay), leaseToken: FieldValue.delete(),
      lastErrorCode: failed ? "promotion_failed" : FieldValue.delete(),
      ...(complete ? { completedAt: FieldValue.serverTimestamp() } : {}),
    });
    return true;
  })); } catch (error) {
    if (error instanceof WaitlistRecoveryLeaseLostError) return false;
    throw error;
  }
}

async function runClaim(task: Claim, maxSteps: number, deadline: number) {
  try {
    for (let step = 0; step < maxSteps && Date.now() < deadline; step++) {
      const result = await promoteOneWaitlistEntry(task.studioId, task.slotId, "system:waitlist", task);
      if (result.retry) { await settle(task, false, true); return "pending" as const; }
      if (!result.promoted && !result.progressed) return await settle(task, true, false) ? "complete" as const : "pending" as const;
    }
    await settle(task, false, false);
    return "pending" as const;
  } catch (error) {
    if (error instanceof WaitlistRecoveryLeaseLostError) return "pending" as const;
    // If even this write fails, the persisted lease makes the task eligible
    // again after two minutes. Never depend on an in-memory retry timer.
    await settle(task, false, true).catch(() => undefined);
    return "failed" as const;
  }
}

/** A post-commit failure must never relabel the durable customer action as failed. */
export async function tryRecoverWaitlistSlot(studioId: string, slotId: string) {
  try {
    const task = await claim(waitlistRecoveryRef(studioId, slotId), true);
    if (task) await runClaim(task, 10, Date.now() + 2_000);
  } catch {
    // The source transaction already persisted the task. The worker will retry.
  }
}

/** Only the secret-authenticated worker may discover tasks across tenants. */
export async function processWaitlistRecovery() {
  const deadline = Date.now() + 45_000;
  const tasks = await readQuery(getAdminDb().collectionGroup("waitlistRecovery").where("state", "in", ["pending", "processing"]).where("dueAt", "<=", Timestamp.now()).orderBy("dueAt").limit(20));
  let processed = 0, failed = 0, pending = 0;
  for (const snapshot of tasks.docs) {
    if (Date.now() >= deadline) break;
    try {
      const task = await claim(snapshot.ref, false);
      if (!task) continue;
      const result = await runClaim(task, 25, deadline);
      processed++;
      if (result === "failed") failed++;
      else if (result === "pending") pending++;
    } catch { failed++; }
  }
  return { processed, failed, pending };
}
