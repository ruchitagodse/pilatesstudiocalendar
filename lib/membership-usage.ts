import "server-only";
import { randomUUID } from "node:crypto";
import { FieldValue, type DocumentSnapshot, type Transaction } from "firebase-admin/firestore";
import type { Principal } from "./auth/server";
import { getAdminDb } from "./firebase/admin";
import { withFirestoreQuota } from "./firebase/reads";
import { validCursor } from "./firebase/pagination";
import { readStudioActor } from "./transaction-authority";
import { readCommercialUsageGuard, stageCommercialUsageGuard } from "./commercial-usage-guard.mjs";
import { membershipContribution, membershipContributionSchema, membershipUsageSchema, membershipUsageTransition } from "./membership-usage-logic";

/** Internal transaction read; callers must prove Owner or platform authority. */
export async function readMembershipUsage(tx: Transaction, studioId: string) {
  if (!validCursor(studioId)) throw new Error("COMMERCIAL_MEMBERSHIP_USAGE_INVALID");
  const ref = getAdminDb().doc(`studios/${studioId}/usage/current`);
  const snapshot = await tx.get(ref);
  if (snapshot.exists) {
    const parsed = membershipUsageSchema.safeParse(snapshot.data());
    if (!parsed.success || snapshot.data()?.membershipState !== "ready") throw new Error("COMMERCIAL_MEMBERSHIP_USAGE_INVALID");
    return { ref, initialized: false, usage: parsed.data };
  }
  // One-time exact baseline, not a partial scan. Competing first mutations read
  // the same absent counter and create it in their domain transaction, forcing
  // retries to use the committed baseline. Every upgraded writer uses this ref.
  const members = getAdminDb().collection(`studios/${studioId}/members`);
  const [customers, trainers] = await Promise.all([
    tx.get(members.where("status", "==", "active").where("roles", "array-contains", "customer").count()),
    tx.get(members.where("status", "==", "active").where("roles", "array-contains", "trainer").count()),
  ]);
  return { ref, initialized: true, usage: membershipUsageSchema.parse({ schemaVersion: 1, activeCustomers: customers.data().count, activeTrainers: trainers.data().count, revision: 1 }) };
}

/** Internal primitive: caller must verify studio/actor or invitation authority.
 * Finish all reads (including these) before invoking stage or any other writes.
 * Limits and enforcement flags intentionally do not participate in Phase 2.
 */
export async function prepareMembershipUsage(tx: Transaction, input: {
  studioId: string; member: DocumentSnapshot; after: { status?: unknown; roles?: unknown }; actorUid: string;
}) {
  const { studioId, member, actorUid } = input;
  if (member.ref.parent.path !== `studios/${studioId}/members`) throw new Error("COMMERCIAL_MEMBERSHIP_USAGE_INVALID");
  const before = membershipContribution(member.data()), after = membershipContribution(input.after);
  const marker = member.data()?.commercialContribution;
  if (marker !== undefined) {
    const parsed = membershipContributionSchema.safeParse(marker);
    if (!parsed.success || parsed.data.customer !== before.customer || parsed.data.trainer !== before.trainer) throw new Error("COMMERCIAL_MEMBERSHIP_USAGE_INVALID");
  }
  const context = await readMembershipUsage(tx, studioId);
  const guard = await readCommercialUsageGuard(tx, getAdminDb(), studioId);
  // An unmarked legacy member is ALREADY included in the aggregate baseline.
  // Missing contribution metadata never means a zero before-contribution.
  const transition = membershipUsageTransition(context.usage, before, after);
  return {
    ...transition,
    stage() {
      if (context.initialized || transition.changed) {
        stageCommercialUsageGuard(tx, guard, "memberships");
        const data = { ...transition.next, membershipState: "ready", updatedAt: FieldValue.serverTimestamp() };
        if (context.initialized) tx.create(context.ref, { ...data, initializedAt: FieldValue.serverTimestamp(), initializationSource: "transactional_membership_snapshot" });
        else tx.update(context.ref, data);
        tx.create(getAdminDb().doc(`studios/${studioId}/auditEvents/${randomUUID()}`), {
          action: context.initialized ? "commercial.membership_usage_initialized" : "commercial.membership_usage_changed",
          actorUid, targetId: member.id, before: context.usage, after: transition.next, delta: transition.delta,
          result: "success", createdAt: FieldValue.serverTimestamp(),
        });
      }
      if (marker === undefined || before.customer !== after.customer || before.trainer !== after.trainer) {
        tx.set(member.ref, { commercialContribution: after }, { merge: true });
      }
    },
  };
}

/** Owner-only server DTO. An untouched legacy studio uses exact snapshot counts,
 * without a read operation secretly starting migration or changing its state.
 */
export async function getStudioMembershipUsage(principal: Principal) {
  return withFirestoreQuota(() => getAdminDb().runTransaction(async tx => {
    const { studioId } = await readStudioActor(tx, principal, ["owner"], "FORBIDDEN_TEAM");
    const context = await readMembershipUsage(tx, studioId);
    return { ...context.usage, revision: context.initialized ? null : context.usage.revision, source: context.initialized ? "live_memberships" : "tracked_counter" };
  }));
}
