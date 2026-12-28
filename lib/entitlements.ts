import { readFixedWake } from "./fixed-booking-links";
import { readStudioActor } from "@/lib/transaction-authority";
import { readHeldReservation, stageReservationResolution } from "@/lib/reservation-accounting";
import { createBookingUsageBatch } from "./booking-usage";
import { OperationIntentConflictError } from "@/lib/operation-intent";
import { operationTransactions } from "@/lib/operation-receipts";
import { readQuery, withFirestoreQuota } from "@/lib/firebase/reads";
import "server-only";
import { stageMembershipAutomation } from "./whatsapp/automation-outbox";
import { cache } from "react";
import { readDocument } from "@/lib/firebase/reads";

import { randomUUID } from "node:crypto";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import type { Principal } from "@/lib/auth/server";
import { adjustedBalance, canAssignSubscription, usableCredits } from "@/lib/entitlement-logic";
import { addCalendarDays, addCalendarMonths, calendarDayDifference, effectiveExpiry, pauseAllowanceDays } from "@/lib/subscription-lifecycle-logic";
import { getAdminDb } from "@/lib/firebase/admin";
import { creditAdjustmentSchema, planInputSchema, planUpdateSchema, subscriptionAssignmentSchema, subscriptionCancellationSchema, subscriptionPauseSchema, subscriptionRenewalSchema, subscriptionResumeSchema } from "@/lib/validation";
import { enqueueWaitlistRecovery } from "@/lib/waitlist-recovery-tasks";
import { tryRecoverWaitlistSlot } from "@/lib/waitlist-recovery";

function requireEntitlementAuthority(principal: Principal) {
  if (!principal.studioId || !principal.roles.some((role) => role === "owner" || role === "staff")) throw new Error("FORBIDDEN_ENTITLEMENTS");
  return principal.studioId;
}
function requirePauseAuthority(principal: Principal) {
  if (!principal.studioId || (!principal.roles.includes("customer") && !principal.roles.some((role) => role === "owner" || role === "staff"))) throw new Error("FORBIDDEN_PAUSE");
  return principal.studioId;
}
function audit(action: string, actorUid: string, targetId: string, detail: Record<string, unknown> = {}) { return { action, actorUid, targetId, createdAt: FieldValue.serverTimestamp(), result: "success", ...detail }; }
function hasCustomerRole(data: Record<string, unknown> | undefined) { return Array.isArray(data?.roles) && data.roles.includes("customer"); }
function asDate(value: unknown) { return value && typeof value === "object" && "toDate" in value && typeof value.toDate === "function" ? value.toDate() as Date : null; }
function fixedDayEndDate(start: Date, validityDays: number) { return new Date(start.getTime() + validityDays * 24 * 60 * 60 * 1000); }
function subscriptionEnd(data: FirebaseFirestore.DocumentData) { return asDate(data.effectiveEndsAt) ?? asDate(data.endsAt); }

type SubscriptionLifecycleResult = { status: string; changed: boolean };

async function expireSubscriptionInTransaction(studioId: string, subscriptionId: string, subscription: FirebaseFirestore.DocumentData, transaction: FirebaseFirestore.Transaction): Promise<SubscriptionLifecycleResult> {
  const db = getAdminDb(); const subscriptionRef = db.doc(`studios/${studioId}/subscriptions/${subscriptionId}`); const now = new Date();
  const fixedWake=await readFixedWake(transaction,studioId,String(subscription.customerUid));
  let status = String(subscription.status ?? "inactive"); let pauseEnded = false; const pauseEndsAt = asDate(subscription.pauseEndsAt);
  if (status === "paused" && pauseEndsAt && pauseEndsAt.getTime() <= now.getTime()) {
    status = "active";
    pauseEnded = true;
    transaction.update(subscriptionRef, { status: "active", pauseEndedAt: FieldValue.serverTimestamp(), pauseEndsAt: FieldValue.delete(), pauseStartedAt: FieldValue.delete(), currentPauseDays: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp() });
    transaction.set(db.doc(`studios/${studioId}/auditEvents/${randomUUID()}`), audit("subscription.pause_ended", "system", subscriptionId));
  }
  const endsAt = subscriptionEnd(subscription);
  if (status !== "active" || !endsAt || endsAt.getTime() > now.getTime()) { if(pauseEnded)fixedWake(); return { status, changed: pauseEnded }; }
  const availableCredits = Number(subscription.availableCredits ?? 0); const reason = subscription.endOfTermCancellationRequestedAt ? "cancelled_end_of_term" : "expired";
  transaction.update(subscriptionRef, { status: "inactive", inactiveReason: reason, expiredAt: FieldValue.serverTimestamp(), availableCredits: 0, updatedAt: FieldValue.serverTimestamp() });
  transaction.update(db.doc(`studios/${studioId}/members/${String(subscription.customerUid)}`), { activeSubscriptionId: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp() });
  if (availableCredits > 0) {
    transaction.set(subscriptionRef.collection("ledger").doc(`expiry-${subscriptionId}`), { action: "expiry", amount: -availableCredits, balanceBefore: availableCredits, balanceAfter: 0, reason: "Subscription reached its effective expiry.", actorUid: "system", createdAt: FieldValue.serverTimestamp() });
    transaction.set(db.doc(`studios/${studioId}/auditEvents/${randomUUID()}`), audit("credit.expired", "system", subscriptionId, { after: { amount: availableCredits } }));
  }
  transaction.set(db.doc(`studios/${studioId}/auditEvents/${randomUUID()}`), audit(reason === "expired" ? "subscription.expired" : "subscription.cancelled", "system", subscriptionId));
  fixedWake();
  return { status: "inactive", changed: true };
}

/** Trusted recurring callers prove original ownership BEFORE staging lifecycle changes. */
export async function reconcileOwnedSubscription(tx:FirebaseFirestore.Transaction,studioId:string,customerUid:string,sub:FirebaseFirestore.DocumentSnapshot) {
  if(!sub.exists||sub.ref.parent.path!==`studios/${studioId}/subscriptions`||sub.data()?.customerUid!==customerUid)throw new Error("SUBSCRIPTION_OWNERSHIP_INVALID");
  return expireSubscriptionInTransaction(studioId,sub.id,sub.data()!,tx);
}

export async function expireSubscriptionIfDue(studioId: string, subscriptionId: string) {
  const db = getAdminDb(); const subscriptionRef = db.doc(`studios/${studioId}/subscriptions/${subscriptionId}`);
  return withFirestoreQuota(() => db.runTransaction(async (transaction) => {
    const subscription = await transaction.get(subscriptionRef);
    if (!subscription.exists) return false;
    const result = await expireSubscriptionInTransaction(studioId, subscription.id, subscription.data()!, transaction);
    return result.changed;
  }));
}

/** Resolve the owned pointer once; lifecycle transactions run only when due. */
export const readCustomerSubscription = cache(async (studioId: string, customerUid: string) => {
  const db = getAdminDb();
  const memberPath = `studios/${studioId}/members/${customerUid}`;
  const member = await readDocument(memberPath);
  const id = String(member.data()?.activeSubscriptionId ?? member.data()?.latestSubscriptionId ?? "");
  if (!id || id.includes("/")) return null;
  let subscription = await readDocument(`studios/${studioId}/subscriptions/${id}`);
  if (!subscription.exists || subscription.data()?.customerUid !== customerUid) return null;
  const data = subscription.data()!;
  const endsAt = subscriptionEnd(data);
  const pauseEndsAt = asDate(data.pauseEndsAt);
  if ((data.status === "active" && endsAt && endsAt.getTime() <= Date.now()) ||
      (data.status === "paused" && pauseEndsAt && pauseEndsAt.getTime() <= Date.now())) {
    if (await expireSubscriptionIfDue(studioId, id)) {
      // Bypass the request memo after lifecycle writes.
      const fresh = await readQuery(db.doc(memberPath));
      const nextId = String(fresh.data()?.activeSubscriptionId ?? fresh.data()?.latestSubscriptionId ?? id);
      if (nextId.includes("/")) return null;
      subscription = await readQuery(db.doc(`studios/${studioId}/subscriptions/${nextId}`));
      if (!subscription.exists || subscription.data()?.customerUid !== customerUid) return null;
    }
  }
  return subscription;
});

export async function createPlan(principal: Principal, raw: unknown) {
  const studioId = requireEntitlementAuthority(principal); const input = planInputSchema.parse(raw); const db = getAdminDb(); const planRef = db.doc(`studios/${studioId}/plans/${input.operationId}`);
  await withFirestoreQuota(() => operationTransactions(principal, "plan.create", input).runTransaction(async (transaction) => {
    if ((await transaction.get(planRef)).exists) throw new OperationIntentConflictError();
    transaction.set(planRef, { name: input.name, description: input.description ?? "", pricePaise: input.pricePaise, creditAllocation: input.creditAllocation, validityDays: input.validityDays ?? null, durationMonths: input.durationMonths ?? null, status: input.status, createdAt: FieldValue.serverTimestamp(), createdBy: principal.uid, updatedAt: FieldValue.serverTimestamp(), updatedBy: principal.uid });
    transaction.set(db.doc(`studios/${studioId}/auditEvents/${randomUUID()}`), audit("plan.created", principal.uid, planRef.id));
    if (input.status === "active") transaction.set(db.doc(`studios/${studioId}/auditEvents/${randomUUID()}`), audit("plan.activated", principal.uid, planRef.id));
  }));
  return planRef.id;
}

export async function updatePlan(principal: Principal, raw: unknown) {
  const studioId = requireEntitlementAuthority(principal); const input = planUpdateSchema.parse(raw); const db = getAdminDb(); const planRef = db.doc(`studios/${studioId}/plans/${input.planId}`);
  await withFirestoreQuota(() => db.runTransaction(async (transaction) => {
    await readStudioActor(transaction, principal, ["owner", "staff"], "FORBIDDEN_ENTITLEMENTS");
    const current = await transaction.get(planRef); if (!current.exists) throw new Error("PLAN_NOT_FOUND"); if (current.data()?.status === "retired") throw new Error("PLAN_RETIRED"); const before = current.data();
    transaction.update(planRef, { name: input.name, description: input.description ?? "", pricePaise: input.pricePaise, creditAllocation: input.creditAllocation, validityDays: input.validityDays ?? null, durationMonths: input.durationMonths ?? null, status: input.status, updatedAt: FieldValue.serverTimestamp(), updatedBy: principal.uid });
    transaction.set(db.doc(`studios/${studioId}/auditEvents/${randomUUID()}`), audit("plan.updated", principal.uid, planRef.id, { before: { status: before?.status }, after: { status: input.status } }));
    if (before?.status !== "active" && input.status === "active") transaction.set(db.doc(`studios/${studioId}/auditEvents/${randomUUID()}`), audit("plan.activated", principal.uid, planRef.id));
  }));
}

export async function retirePlan(principal: Principal, planId: string) {
  const studioId = requireEntitlementAuthority(principal); if (!planId) throw new Error("PLAN_NOT_FOUND"); const db = getAdminDb(); const planRef = db.doc(`studios/${studioId}/plans/${planId}`);
  await withFirestoreQuota(() => db.runTransaction(async (transaction) => { await readStudioActor(transaction, principal, ["owner", "staff"], "FORBIDDEN_ENTITLEMENTS"); const current = await transaction.get(planRef); if (!current.exists) throw new Error("PLAN_NOT_FOUND"); if (current.data()?.status === "retired") return; transaction.update(planRef, { status: "retired", retiredAt: FieldValue.serverTimestamp(), retiredBy: principal.uid, updatedAt: FieldValue.serverTimestamp(), updatedBy: principal.uid }); transaction.set(db.doc(`studios/${studioId}/auditEvents/${randomUUID()}`), audit("plan.retired", principal.uid, planId)); }));
}

async function provisionSubscription(principal: Principal, raw: unknown, renewal: boolean) {
  const studioId = requireEntitlementAuthority(principal); const input = (renewal ? subscriptionRenewalSchema : subscriptionAssignmentSchema).parse(raw); const db = getAdminDb(); const subscriptionRef = db.doc(`studios/${studioId}/subscriptions/${input.operationId}`); const customerRef = db.doc(`studios/${studioId}/members/${input.customerUid}`);
  await withFirestoreQuota(() => operationTransactions(principal, renewal ? "subscription.renew" : "subscription.assign", input).runTransaction(async (transaction) => {
    if ((await transaction.get(subscriptionRef)).exists) throw new OperationIntentConflictError();
    const [studio, plan, customer, activeSubscriptions] = await Promise.all([
      transaction.get(db.doc(`studios/${studioId}`)), transaction.get(db.doc(`studios/${studioId}/plans/${input.planId}`)), transaction.get(customerRef),
      transaction.get(db.collection(`studios/${studioId}/subscriptions`).where("customerUid", "==", input.customerUid).where("status", "in", ["active", "paused"]).limit(1)),
    ]);
    if (!studio.exists || studio.data()?.status !== "active") throw new Error("INACTIVE_STUDIO"); if (!plan.exists || plan.data()?.status !== "active") throw new Error("PLAN_UNAVAILABLE"); if (!customer.exists || customer.data()?.status !== "active" || !hasCustomerRole(customer.data())) throw new Error("CUSTOMER_NOT_ELIGIBLE");
    const fixedWake=await readFixedWake(transaction,studioId,input.customerUid);
    const existing = activeSubscriptions.docs[0];
    const lifecycle = existing ? await expireSubscriptionInTransaction(studioId, existing.id, existing.data(), transaction) : null;
    // Firestore snapshots do not reflect writes staged in this transaction.
    // A due pause end changes state too, but only an inactive result permits renewal.
    if (!canAssignSubscription(lifecycle && lifecycle.status !== "inactive" ? 1 : 0)) throw new Error("ACTIVE_SUBSCRIPTION_EXISTS");
    const planData = plan.data()!; const startsAt = new Date(); const durationMonths = Number(planData.durationMonths ?? 0) || undefined; const validityDays = Number(planData.validityDays ?? 0) || undefined;
    if (Boolean(durationMonths) === Boolean(validityDays)) throw new Error("PLAN_DURATION_INVALID"); const timezone = String(studio.data()?.timezone ?? "UTC"); const endsAt = durationMonths ? addCalendarMonths(startsAt, durationMonths, timezone) : fixedDayEndDate(startsAt, validityDays!);
    const historicalTerms = { planId: plan.id, planName: String(planData.name), planDescription: String(planData.description ?? ""), pricePaise: Number(planData.pricePaise), creditAllocation: Number(planData.creditAllocation), validityDays: validityDays ?? null, durationMonths: durationMonths ?? null };
    transaction.set(subscriptionRef, { customerUid: input.customerUid, status: "active", startsAt: Timestamp.fromDate(startsAt), endsAt: Timestamp.fromDate(endsAt), effectiveEndsAt: Timestamp.fromDate(endsAt), availableCredits: historicalTerms.creditAllocation, reservedCredits: 0, pauseDaysUsed: 0, historicalTerms, createdAt: FieldValue.serverTimestamp(), createdBy: principal.uid, updatedAt: FieldValue.serverTimestamp(), updatedBy: principal.uid });
    stageMembershipAutomation(transaction, { studioId, customerUid: input.customerUid, subscriptionId: subscriptionRef.id, kind: renewal ? "membershipRenewals" : "membershipActivations", sourceOperationId: input.operationId, endsAtMs: endsAt.getTime(), timezone, planName: historicalTerms.planName, creditAllocation: historicalTerms.creditAllocation });
    fixedWake();
    transaction.update(customerRef, { activeSubscriptionId: subscriptionRef.id, latestSubscriptionId: subscriptionRef.id, updatedAt: FieldValue.serverTimestamp() });
    transaction.set(subscriptionRef.collection("ledger").doc(`allocation-${input.operationId}`), { action: "allocation", amount: historicalTerms.creditAllocation, balanceBefore: 0, balanceAfter: historicalTerms.creditAllocation, actorUid: principal.uid, createdAt: FieldValue.serverTimestamp(), referenceId: subscriptionRef.id });
    transaction.set(db.doc(`studios/${studioId}/auditEvents/${randomUUID()}`), audit(renewal ? "subscription.renewed" : "subscription.created", principal.uid, subscriptionRef.id, { after: historicalTerms }));
    transaction.set(db.doc(`studios/${studioId}/auditEvents/${randomUUID()}`), audit("subscription.activated", principal.uid, subscriptionRef.id)); transaction.set(db.doc(`studios/${studioId}/auditEvents/${randomUUID()}`), audit("credit.issued", principal.uid, subscriptionRef.id, { after: { amount: historicalTerms.creditAllocation } }));
  }));
  return subscriptionRef.id;
}

export function assignSubscription(principal: Principal, raw: unknown) { return provisionSubscription(principal, raw, false); }
export function renewSubscription(principal: Principal, raw: unknown) { return provisionSubscription(principal, raw, true); }

export async function cancelSubscription(principal: Principal, raw: unknown) {
  const studioId = requireEntitlementAuthority(principal); const input = subscriptionCancellationSchema.parse(raw); const db = getAdminDb(); const subscriptionRef = db.doc(`studios/${studioId}/subscriptions/${input.subscriptionId}`); const openedSlotIds = new Set<string>();
  await withFirestoreQuota(() => operationTransactions(principal, "subscription.cancel", input, { onReplay: () => openedSlotIds.clear() }).runTransaction(async (transaction) => {
    // Local follow-up state must describe only the successful SDK attempt.
    openedSlotIds.clear();
    const [studio, subscription] = await Promise.all([transaction.get(db.doc(`studios/${studioId}`)), transaction.get(subscriptionRef)]); if (!studio.exists || studio.data()?.status !== "active") throw new Error("INACTIVE_STUDIO"); if (!subscription.exists) throw new Error("SUBSCRIPTION_NOT_FOUND"); const data = subscription.data()!;
    const fixedWake=await readFixedWake(transaction,studioId,String(data.customerUid));
    if (data.cancellationOperationId === input.operationId) throw new OperationIntentConflictError();
    if (input.mode === "end_of_term") {
      if (data.endOfTermCancellationOperationId === input.operationId) throw new OperationIntentConflictError(); if (data.status !== "active" && data.status !== "paused") throw new Error("SUBSCRIPTION_INACTIVE");
      fixedWake();
      transaction.update(subscriptionRef, { endOfTermCancellationRequestedAt: FieldValue.serverTimestamp(), endOfTermCancellationOperationId: input.operationId, endOfTermCancellationReason: input.reason ?? "", updatedAt: FieldValue.serverTimestamp(), updatedBy: principal.uid }); transaction.set(db.doc(`studios/${studioId}/auditEvents/${randomUUID()}`), audit("subscription.cancellation_requested", principal.uid, subscriptionRef.id, { reason: input.reason ?? "" })); return;
    }
    if (data.status !== "active" && data.status !== "paused") throw new Error("SUBSCRIPTION_INACTIVE");
    const futureBookings = await transaction.get(db.collection(`studios/${studioId}/bookings`).where("subscriptionId", "==", subscriptionRef.id).where("status", "==", "confirmed").where("slotStartsAt", ">", Timestamp.fromDate(new Date())));
    let availableCredits = Number(data.availableCredits ?? 0); let reservedCredits = Number(data.reservedCredits ?? 0);
    // Read every booking context before any write, including multi-slot cancellations.
    const usageBatch = createBookingUsageBatch();
    const contexts = await Promise.all(futureBookings.docs.map(async booking => {
      const bookingData = booking.data();
      const slotId = String(bookingData.slotId ?? "");
      const reservationId = String(bookingData.reservationLedgerId ?? "");
      if (!slotId || !reservationId) throw new Error("BOOKING_INVALID");
      const [slot, reservation] = await Promise.all([transaction.get(db.doc(`studios/${studioId}/slots/${slotId}`)), transaction.get(subscriptionRef.collection("ledger").doc(reservationId))]);
      return readHeldReservation(transaction, { studioId, booking, slot, subscription, reservation, usageBatch });
    }));
    // A held reservation can have only one live leaf, including across MOVE history.
    if (new Set(contexts.map(context => context.reservation.id)).size !== contexts.length || new Set(contexts.map(context => context.slot.id)).size !== contexts.length) throw new Error("BOOKING_INVALID");
    for (const held of contexts) {
      const { booking, slot } = held; const slotId = slot.id;
      const balances = stageReservationResolution(transaction, held, { outcome: "released", sourceOutcome:"voided", actorUid: principal.uid, ledgerRef: subscriptionRef.collection("ledger").doc(`release-cancellation-${input.operationId}-${booking.id}`), reason: input.reason, batchBalances: { availableCredits, reservedCredits } });
      availableCredits = balances.availableCredits; reservedCredits = balances.reservedCredits;
      transaction.update(booking.ref, { status: "voided", voidReason: "subscription_cancelled", cancelledAt: FieldValue.serverTimestamp(), cancellationOperationId: input.operationId, updatedAt: FieldValue.serverTimestamp() });
      transaction.set(db.doc(`studios/${studioId}/auditEvents/${randomUUID()}`), audit("booking.cancelled_subscription", principal.uid, booking.id, { reason: input.reason, after: { slotId } })); transaction.set(db.doc(`studios/${studioId}/auditEvents/${randomUUID()}`), audit("credit.released", principal.uid, subscriptionRef.id, { after: { bookingId: booking.id } })); enqueueWaitlistRecovery(transaction, studioId, slotId, principal.uid); openedSlotIds.add(slotId);
    }
    if (availableCredits > 0) { transaction.set(subscriptionRef.collection("ledger").doc(`expiry-cancellation-${input.operationId}`), { action: "expiry", amount: -availableCredits, balanceBefore: availableCredits, balanceAfter: 0, reason: "Subscription cancelled immediately.", actorUid: principal.uid, createdAt: FieldValue.serverTimestamp(), referenceId: subscriptionRef.id }); transaction.set(db.doc(`studios/${studioId}/auditEvents/${randomUUID()}`), audit("credit.expired", principal.uid, subscriptionRef.id, { after: { amount: availableCredits } })); }
    fixedWake();
    transaction.update(subscriptionRef, { status: "inactive", inactiveReason: "cancelled_immediate", availableCredits: 0, reservedCredits, cancelledAt: FieldValue.serverTimestamp(), cancelledBy: principal.uid, cancellationOperationId: input.operationId, cancellationReason: input.reason, updatedAt: FieldValue.serverTimestamp(), updatedBy: principal.uid, pauseEndsAt: FieldValue.delete() }); transaction.update(db.doc(`studios/${studioId}/members/${String(data.customerUid)}`), { activeSubscriptionId: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp() }); transaction.set(db.doc(`studios/${studioId}/auditEvents/${randomUUID()}`), audit("subscription.cancelled", principal.uid, subscriptionRef.id, { reason: input.reason, after: { futureBookingsCancelled: futureBookings.size } }));
  }));
  if (input.mode === "immediate" && openedSlotIds.size === 0) {
    const prior = await readQuery(db.collection(`studios/${studioId}/bookings`).where("subscriptionId", "==", subscriptionRef.id).where("cancellationOperationId", "==", input.operationId));
    for (const booking of prior.docs) openedSlotIds.add(String(booking.data().slotId));
  }
  await Promise.all([...openedSlotIds].map((slotId) => tryRecoverWaitlistSlot(studioId, slotId)));
}

export async function pauseSubscription(principal: Principal, raw: unknown) {
  const studioId = requirePauseAuthority(principal); const input = subscriptionPauseSchema.parse(raw); const db = getAdminDb(); const subscriptionRef = db.doc(`studios/${studioId}/subscriptions/${input.subscriptionId}`);
  await withFirestoreQuota(() => operationTransactions(principal, "subscription.pause", input).runTransaction(async (transaction) => {
    const authority = await readStudioActor(transaction, principal, ["owner", "staff", "customer"], "FORBIDDEN_PAUSE");
    const [studio, subscription] = await Promise.all([transaction.get(db.doc(`studios/${studioId}`)), transaction.get(subscriptionRef)]); if (!studio.exists || studio.data()?.status !== "active") throw new Error("INACTIVE_STUDIO"); if (!subscription.exists) throw new Error("SUBSCRIPTION_NOT_FOUND"); const data = subscription.data()!; const customer = await transaction.get(db.doc(`studios/${studioId}/members/${String(data.customerUid)}`)); if (!customer.exists || customer.data()?.status !== "active" || !hasCustomerRole(customer.data())) throw new Error("CUSTOMER_NOT_ELIGIBLE"); const isOperator = authority.roles.some((role) => role === "owner" || role === "staff"); if (!isOperator && String(data.customerUid) !== principal.uid) throw new Error("FORBIDDEN_PAUSE"); if (data.pauseOperationId === input.operationId) throw new OperationIntentConflictError(); const fixedWake=await readFixedWake(transaction,studioId,String(data.customerUid)); const lifecycle = await expireSubscriptionInTransaction(studioId, subscriptionRef.id, data, transaction); if (lifecycle.status !== "active") throw new Error("SUBSCRIPTION_INACTIVE");
    const durationMonths = Number(data.historicalTerms?.durationMonths ?? data.durationMonths ?? 0) || undefined; const allowance = pauseAllowanceDays(durationMonths); if (allowance === 0) throw new Error("PAUSE_NOT_ELIGIBLE"); const used = Number(data.pauseDaysUsed ?? 0); if (used + input.pauseDays > allowance) throw new Error("PAUSE_ALLOWANCE_EXCEEDED"); const timezone = String(studio.data()?.timezone ?? "UTC"); const now = new Date(); const historicalEndsAt = asDate(data.endsAt); if (!historicalEndsAt) throw new Error("SUBSCRIPTION_INVALID"); const pauseEndsAt = addCalendarDays(now, input.pauseDays, timezone); const effectiveEndsAt = effectiveExpiry(historicalEndsAt, used + input.pauseDays, timezone);
    fixedWake();
    transaction.update(subscriptionRef, { status: "paused", pauseDaysUsed: used + input.pauseDays, pauseStartedAt: Timestamp.fromDate(now), pauseEndsAt: Timestamp.fromDate(pauseEndsAt), currentPauseDays: input.pauseDays, effectiveEndsAt: Timestamp.fromDate(effectiveEndsAt), pauseOperationId: input.operationId, pausePeriods: FieldValue.arrayUnion({ startsAt: Timestamp.fromDate(now), endsAt: Timestamp.fromDate(pauseEndsAt), days: input.pauseDays, actorUid: principal.uid }), updatedAt: FieldValue.serverTimestamp(), updatedBy: principal.uid }); transaction.set(db.doc(`studios/${studioId}/auditEvents/${randomUUID()}`), audit("subscription.pause_started", principal.uid, subscriptionRef.id, { after: { pauseDays: input.pauseDays, usedDays: used + input.pauseDays, allowance } }));
    stageMembershipAutomation(transaction, { studioId, customerUid: String(data.customerUid), subscriptionId: subscriptionRef.id, kind: "membershipPauses", sourceOperationId: input.operationId, endsAtMs: effectiveEndsAt.getTime(), pauseEndsAtMs: pauseEndsAt.getTime(), timezone, planName: String(data.historicalTerms?.planName || "Membership") });
  }));
}

export async function resumeSubscription(principal: Principal, raw: unknown) {
  const studioId = requirePauseAuthority(principal); const input = subscriptionResumeSchema.parse(raw); const db = getAdminDb(); const subscriptionRef = db.doc(`studios/${studioId}/subscriptions/${input.subscriptionId}`);
  await withFirestoreQuota(() => operationTransactions(principal, "subscription.resume", input).runTransaction(async (transaction) => {
    const authority = await readStudioActor(transaction, principal, ["owner", "staff", "customer"], "FORBIDDEN_PAUSE");
    const [studio, subscription] = await Promise.all([transaction.get(db.doc(`studios/${studioId}`)), transaction.get(subscriptionRef)]); if (!studio.exists || studio.data()?.status !== "active") throw new Error("INACTIVE_STUDIO"); if (!subscription.exists) throw new Error("SUBSCRIPTION_NOT_FOUND"); const data = subscription.data()!; const customer = await transaction.get(db.doc(`studios/${studioId}/members/${String(data.customerUid)}`)); if (!customer.exists || customer.data()?.status !== "active" || !hasCustomerRole(customer.data())) throw new Error("CUSTOMER_NOT_ELIGIBLE"); const isOperator = authority.roles.some((role) => role === "owner" || role === "staff"); if (!isOperator && String(data.customerUid) !== principal.uid) throw new Error("FORBIDDEN_PAUSE"); if (data.resumeOperationId === input.operationId) throw new OperationIntentConflictError(); if (data.status !== "paused") throw new Error("SUBSCRIPTION_NOT_PAUSED");
    const timezone = String(studio.data()?.timezone ?? "UTC"); const now = new Date(); const pausePeriods = Array.isArray(data.pausePeriods) ? data.pausePeriods : []; const lastPausePeriod = pausePeriods[pausePeriods.length - 1] as Record<string, unknown> | undefined; const scheduledDays = Number(data.currentPauseDays ?? lastPausePeriod?.days ?? 0); const pauseStartedAt = asDate(data.pauseStartedAt) ?? asDate(lastPausePeriod?.startsAt); if (!pauseStartedAt || scheduledDays < 1) throw new Error("SUBSCRIPTION_INVALID"); const actualDays = Math.min(scheduledDays, calendarDayDifference(pauseStartedAt, now, timezone)); const totalUsed = Number(data.pauseDaysUsed ?? 0); const usedDays = Math.max(0, totalUsed - scheduledDays + actualDays); const historicalEndsAt = asDate(data.endsAt); if (!historicalEndsAt) throw new Error("SUBSCRIPTION_INVALID"); const effectiveEndsAt = effectiveExpiry(historicalEndsAt, usedDays, timezone);
    const fixedWake=await readFixedWake(transaction,studioId,String(data.customerUid)); fixedWake();
    transaction.update(subscriptionRef, { status: "active", pauseDaysUsed: usedDays, effectiveEndsAt: Timestamp.fromDate(effectiveEndsAt), pauseResumedAt: Timestamp.fromDate(now), resumeOperationId: input.operationId, pauseEndsAt: FieldValue.delete(), pauseStartedAt: FieldValue.delete(), currentPauseDays: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp(), updatedBy: principal.uid }); transaction.set(db.doc(`studios/${studioId}/auditEvents/${randomUUID()}`), audit("subscription.resumed", principal.uid, subscriptionRef.id, { after: { pauseDays: actualDays, usedDays } }));
    stageMembershipAutomation(transaction, { studioId, customerUid: String(data.customerUid), subscriptionId: subscriptionRef.id, kind: "membershipResumptions", sourceOperationId: input.operationId, endsAtMs: effectiveEndsAt.getTime(), timezone, planName: String(data.historicalTerms?.planName || "Membership") });
  }));
}

export async function adjustCredits(principal: Principal, raw: unknown) {
  const studioId = requireEntitlementAuthority(principal); const input = creditAdjustmentSchema.parse(raw); const db = getAdminDb(); const subscriptionRef = db.doc(`studios/${studioId}/subscriptions/${input.subscriptionId}`);
  await withFirestoreQuota(() => operationTransactions(principal, "credit.adjust", input).runTransaction(async (transaction) => { const subscription = await transaction.get(subscriptionRef); if (!subscription.exists) throw new Error("SUBSCRIPTION_NOT_FOUND"); const data = subscription.data()!; const fixedWake=await readFixedWake(transaction,studioId,String(data.customerUid)); const ledgerRef = subscriptionRef.collection("ledger").doc(`adjustment-${input.operationId}`); if ((await transaction.get(ledgerRef)).exists) throw new OperationIntentConflictError(); const balanceBefore = Number(data.availableCredits ?? 0); const balanceAfter = adjustedBalance(balanceBefore, input.amount); fixedWake(); transaction.update(subscriptionRef, { availableCredits: balanceAfter, updatedAt: FieldValue.serverTimestamp(), updatedBy: principal.uid }); transaction.set(ledgerRef, { action: "manual_adjustment", amount: input.amount, balanceBefore, balanceAfter, reason: input.reason, actorUid: principal.uid, createdAt: FieldValue.serverTimestamp(), referenceId: subscriptionRef.id }); transaction.set(db.doc(`studios/${studioId}/auditEvents/${randomUUID()}`), audit("credit.adjusted", principal.uid, subscriptionRef.id, { reason: input.reason, before: { availableCredits: balanceBefore }, after: { availableCredits: balanceAfter } })); }));
}

export function subscriptionUsableCredits(data: { status: string; endsAt: Date; availableCredits: number }, now = new Date()) { return usableCredits(data.status, data.endsAt, data.availableCredits, now); }

export type CustomerEntitlementView = {
  subscription: {
    id: string;
    planName: string;
    status: string;
    startsAt: string | null;
    endsAt: string | null;
    effectiveEndsAt: string | null;
    availableCredits: number;
    reservedCredits: number;
    usedCredits: number;
    durationMonths: number | null;
    pauseDaysUsed: number;
    pauseAllowanceDays: number;
    pauseEndsAt: string | null;
  } | null;
  ledger: { id: string; action: string; amount: number; createdAt: string | null }[];
};

/** A bounded, customer-owned entitlement view. It never accepts a tenant or customer id from the browser. */
export async function getCustomerEntitlement(principal: Principal): Promise<CustomerEntitlementView> {
  if (!principal.studioId || !principal.roles.includes("customer")) throw new Error("FORBIDDEN_CUSTOMER");
  const subscriptionSnapshot = await readCustomerSubscription(principal.studioId, principal.uid);
  if (!subscriptionSnapshot) return { subscription: null, ledger: [] };
  const subscriptionRef = subscriptionSnapshot.ref;
  const data = subscriptionSnapshot.data()!;
  const ledger = await readQuery(subscriptionRef.collection("ledger").orderBy("createdAt", "desc").limit(20).select("action", "amount", "createdAt"));
  const terms = data.historicalTerms ?? {};
  const allocation = Number(terms.creditAllocation ?? 0);
  const availableCredits = Number(data.availableCredits ?? 0);
  // Transactions maintain this subscription's balance with its immutable
  // ledger. Old-plan reservations remain with their originating subscription;
  // an unresolved reservation also stays reserved after the class starts (BR-03).
  const reservedCredits = Number(data.reservedCredits ?? 0);
  return {
    subscription: {
      id: subscriptionSnapshot.id,
      planName: String(terms.planName ?? "Membership"),
      status: String(data.status ?? "inactive"),
      startsAt: asDate(data.startsAt)?.toISOString() ?? null,
      endsAt: asDate(data.endsAt)?.toISOString() ?? null,
      effectiveEndsAt: asDate(data.effectiveEndsAt)?.toISOString() ?? asDate(data.endsAt)?.toISOString() ?? null,
      availableCredits,
      reservedCredits,
      usedCredits: Math.max(0, allocation - availableCredits - reservedCredits),
      durationMonths: Number(terms.durationMonths ?? 0) || null,
      pauseDaysUsed: Number(data.pauseDaysUsed ?? 0),
      pauseAllowanceDays: pauseAllowanceDays(Number(terms.durationMonths ?? 0) || undefined),
      pauseEndsAt: asDate(data.pauseEndsAt)?.toISOString() ?? null,
    },
    ledger: ledger.docs.map((entry) => ({ id: entry.id, action: String(entry.data().action ?? "update"), amount: Number(entry.data().amount ?? 0), createdAt: asDate(entry.data().createdAt)?.toISOString() ?? null })),
  };
}
