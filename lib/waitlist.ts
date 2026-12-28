import { stageFixedQueueChange } from "./fixed-booking-links";
import { stageAutomation } from "./whatsapp/automation-outbox";
import { kickWhatsAppEvents } from "./whatsapp/dispatch";
import { prepareNewReservation } from "@/lib/reservation-accounting";
import { operationTransactions, promotionReceipt } from "@/lib/operation-receipts";
import { readWaitlistRecoveryLease, type WaitlistRecoveryLease } from "./waitlist-recovery-tasks";
import { readQuery, withFirestoreQuota } from "@/lib/firebase/reads";
import "server-only";
import { FieldValue } from "firebase-admin/firestore";
import { validCursor } from "@/lib/firebase/pagination";
import type { Principal } from "@/lib/auth/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { subscriptionUsableCredits } from "@/lib/entitlements";
import { waitlistEntryId } from "@/lib/waitlist-logic";
import { expireViewedWaitlistEntries, waitlistPosition } from "@/lib/waitlist-queue";
import { bookingPaths, hasActiveBooking } from "@/lib/booking-logic";
import { waitlistJoinSchema, waitlistRemovalSchema, waitlistWithdrawalSchema } from "@/lib/validation";

function date(value: unknown) { return value && typeof value === "object" && "toDate" in value && typeof value.toDate === "function" ? value.toDate() as Date : null; }
function audit(action: string, actorUid: string, targetId: string, detail: Record<string, unknown> = {}) { return { action, actorUid, targetId, result: "success", createdAt: FieldValue.serverTimestamp(), ...detail }; }
function customerStudio(principal: Principal) { if (!principal.studioId || !principal.roles.includes("customer")) throw new Error("FORBIDDEN_CUSTOMER"); return principal.studioId; }
async function assertCustomer(studioId: string, uid: string, transaction: FirebaseFirestore.Transaction) { const db = getAdminDb(); const [studio, member] = await Promise.all([transaction.get(db.doc(`studios/${studioId}`)), transaction.get(db.doc(`studios/${studioId}/members/${uid}`))]); if (!studio.exists || studio.data()?.status !== "active") throw new Error("INACTIVE_STUDIO"); if (!member.exists || member.data()?.status !== "active" || !Array.isArray(member.data()?.roles) || !member.data()?.roles.includes("customer")) throw new Error("FORBIDDEN_CUSTOMER"); return member; }

export async function joinWaitlist(principal: Principal, raw: unknown) { const studioId = customerStudio(principal); const input = waitlistJoinSchema.parse(raw); const db = getAdminDb(); const ref = db.doc(`studios/${studioId}/waitlists/${waitlistEntryId(input.slotId, principal.uid)}`); return withFirestoreQuota(() => operationTransactions(principal, "waitlist.join", input).runTransaction(async (tx) => { const [member, slot, entry] = await Promise.all([assertCustomer(studioId, principal.uid, tx), tx.get(db.doc(`studios/${studioId}/slots/${input.slotId}`)), tx.get(ref)]); if (entry.exists && entry.data()?.status === "active") return { id: ref.id, idempotent: true }; const data = slot.data(); const startsAt = date(data?.startsAt); const subscriptionId = member.data()?.activeSubscriptionId; const subscription = validCursor(subscriptionId) ? await tx.get(db.doc(`studios/${studioId}/subscriptions/${subscriptionId}`)) : null; const endsAt = date(subscription?.data()?.effectiveEndsAt) ?? date(subscription?.data()?.endsAt); const credits = endsAt && subscription?.data()?.customerUid === principal.uid ? subscriptionUsableCredits({ status: String(subscription?.data()?.status), endsAt, availableCredits: Number(subscription?.data()?.availableCredits ?? 0) }) : 0; if (!slot.exists || data?.status !== "published" || data?.fixedClosure != null || !startsAt || startsAt <= new Date() || Number(data?.confirmedBookingCount ?? 0) < Number(data?.capacity ?? 0) || credits < 1) throw new Error("WAITLIST_INELIGIBLE"); stageFixedQueueChange(tx,studioId,slot); tx.set(ref, { slotId: input.slotId, customerUid: principal.uid, status: "active", operationId: input.operationId, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }); tx.set(db.doc(`studios/${studioId}/auditEvents/waitlist-joined-${input.operationId}`), audit("waitlist.joined", principal.uid, ref.id, { after: { slotId: input.slotId } })); return { id: ref.id, idempotent: false }; })); }
export async function withdrawWaitlist(principal: Principal, raw: unknown) { const studioId = customerStudio(principal); const input = waitlistWithdrawalSchema.parse(raw); const db = getAdminDb(); const ref = db.doc(`studios/${studioId}/waitlists/${waitlistEntryId(input.slotId, principal.uid)}`); return withFirestoreQuota(() => operationTransactions(principal, "waitlist.withdraw", input).runTransaction(async (tx) => { const [member, entry, slot] = await Promise.all([assertCustomer(studioId, principal.uid, tx), tx.get(ref), tx.get(db.doc(`studios/${studioId}/slots/${input.slotId}`))]); void member; if (!entry.exists || entry.data()?.customerUid !== principal.uid) throw new Error("WAITLIST_NOT_FOUND"); if (entry.data()?.status === "withdrawn") return { idempotent: true }; if (entry.data()?.status !== "active" || !date(slot.data()?.startsAt) || date(slot.data()?.startsAt)! <= new Date()) throw new Error("WAITLIST_CLOSED"); stageFixedQueueChange(tx,studioId,slot); tx.update(ref, { status: "withdrawn", terminalAt: FieldValue.serverTimestamp(), terminalReason: "customer_withdrew", updatedAt: FieldValue.serverTimestamp() }); tx.set(db.doc(`studios/${studioId}/auditEvents/waitlist-withdrawn-${input.operationId}`), audit("waitlist.withdrawn", principal.uid, ref.id)); return { idempotent: false }; })); }
export async function removeWaitlistEntry(principal: Principal, raw: unknown) {
  if (!principal.studioId || !principal.roles.some(role => role === "staff" || role === "owner")) throw new Error("FORBIDDEN_WAITLIST");
  const studioId = principal.studioId;
  const input = waitlistRemovalSchema.parse(raw);
  const db = getAdminDb();
  const ref = db.doc(`studios/${studioId}/waitlists/${input.entryId}`);
  return withFirestoreQuota(() => operationTransactions(principal, "waitlist.remove", input).runTransaction(async tx => {
    const [studio, member, entry] = await Promise.all([tx.get(db.doc(`studios/${studioId}`)), tx.get(db.doc(`studios/${studioId}/members/${principal.uid}`)), tx.get(ref)]);
    if (studio.data()?.status !== "active") throw new Error("INACTIVE_STUDIO");
    if (member.data()?.status !== "active") throw new Error("MEMBERSHIP_INACTIVE");
    const roles = member.data()?.roles;
    if (!Array.isArray(roles) || !roles.some(role => role === "owner" || role === "staff")) throw new Error("FORBIDDEN_WAITLIST");
    if (!entry.exists) throw new Error("WAITLIST_NOT_FOUND");
    if (entry.data()?.status !== "active") return { idempotent: true };
    const slotId=entry.data()?.slotId; const slot=validCursor(slotId)?await tx.get(db.doc(`studios/${studioId}/slots/${slotId}`)):null;
    stageFixedQueueChange(tx,studioId,slot);
    tx.update(ref, { status: "withdrawn", terminalAt: FieldValue.serverTimestamp(), terminalReason: input.reason, removedBy: principal.uid, updatedAt: FieldValue.serverTimestamp() });
    tx.set(db.doc(`studios/${studioId}/auditEvents/waitlist-removed-${input.operationId}`), audit("waitlist.removed", principal.uid, ref.id, { reason: input.reason }));
    return { idempotent: false };
  }));
}
export async function getCustomerWaitlist(principal: Principal, slotId: string) {
  const studioId = customerStudio(principal);
  if (!validCursor(slotId)) throw new Error("WAITLIST_NOT_FOUND");
  const db = getAdminDb();
  const id = waitlistEntryId(slotId, principal.uid);
  const ref = db.doc(`studios/${studioId}/waitlists/${id}`);
  const context = await withFirestoreQuota(() => db.runTransaction(async tx => {
    const [, entry, slot] = await Promise.all([assertCustomer(studioId, principal.uid, tx), tx.get(ref), tx.get(db.doc(`studios/${studioId}/slots/${slotId}`))]);
    return { entry, slot };
  }));
  let entry = context.entry;
  if (!entry.exists || entry.data()?.customerUid !== principal.uid || entry.data()?.slotId !== slotId) return null;
  if (entry.data()?.status === "active" && date(context.slot.data()?.startsAt) && date(context.slot.data()?.startsAt)! <= new Date()) {
    await expireViewedWaitlistEntries(studioId, slotId, principal.uid, [id]);
    entry = await readQuery(ref);
  }
  const data = entry.data()!;
  if (data.status !== "active") return { status: String(data.status), position: 0, bookingId: typeof data.bookingId === "string" ? data.bookingId : undefined };
  return { status: "active", position: await waitlistPosition(studioId, entry) };
}

/**
 * Promotes at most one entry.  It is safe to invoke after every seat-opening
 * operation: the whole promotion (booking, reservation, count and history)
 * is one Firestore transaction and a deterministic entry-derived operation id
 * makes transaction retries harmless.
 */
export async function promoteOneWaitlistEntry(studioId: string, slotId: string, actorUid: string, lease?: WaitlistRecoveryLease) {
  const db = getAdminDb();
  const result = await withFirestoreQuota(() => db.runTransaction(async (tx) => {
    const checkLease = lease ? await readWaitlistRecoveryLease(tx, studioId, slotId, lease) : () => {};
    const slotRef = db.doc(`studios/${studioId}/slots/${slotId}`);
    const queueQuery = db.collection(`studios/${studioId}/waitlists`).where("slotId", "==", slotId).where("status", "==", "active").orderBy("createdAt", "asc").limit(10);
    const [studio, slot, queue] = await Promise.all([tx.get(db.doc(`studios/${studioId}`)), tx.get(slotRef), tx.get(queueQuery)]);
    const slotData = slot.data(); const startsAt = date(slotData?.startsAt);
    if (!studio.exists || studio.data()?.status !== "active") return { promoted: false, closed: false, retry: true };
    if (!slot.exists || slotData?.status !== "published" || slotData?.fixedClosure != null || !startsAt) return { promoted: false, closed: false };
    if (startsAt <= new Date()) {
      const closedQueue = await tx.get(queueQuery.limit(100));
      checkLease();
      if(!closedQueue.empty)stageFixedQueueChange(tx,studioId,slot);
      for (const entry of closedQueue.docs) {
        tx.update(entry.ref, { status: "expired-at-class-start", terminalAt: FieldValue.serverTimestamp(), terminalReason: "class_started", updatedAt: FieldValue.serverTimestamp() });
        tx.set(db.doc(`studios/${studioId}/auditEvents/waitlist-expired-${entry.id}-${String(entry.data().operationId ?? entry.data().createdAt?.toMillis() ?? "legacy")}`), audit("waitlist.expired_at_class_start", actorUid, entry.id));
      }
      return { promoted: false, closed: true, progressed: closedQueue.size === 100 };
    }
    if (Number(slotData.confirmedBookingCount ?? 0) >= Number(slotData.capacity ?? 0) || queue.empty) return { promoted: false, closed: false };

    // All reads happen before the first write, as required by Firestore transactions.
    const contexts = await Promise.all(queue.docs.map(async (entry) => {
      const customerUid = String(entry.data().customerUid ?? "");
      const member = validCursor(customerUid) ? await tx.get(db.doc(`studios/${studioId}/members/${customerUid}`)) : null;
      const subscriptionId = member?.data()?.activeSubscriptionId as string | undefined;
      const subscription = validCursor(subscriptionId) ? await tx.get(db.doc(`studios/${studioId}/subscriptions/${subscriptionId}`)) : null;
      const bookings = validCursor(customerUid) ? await tx.get(db.collection(`studios/${studioId}/bookings`).where("customerUid", "==", customerUid).where("slotId", "==", slotId)) : null;
      return { entry, customerUid, member, subscription, subscriptionId, bookings };
    }));
    let selected: (typeof contexts)[number] | null = null;
    const ineligible: Array<{ entry: FirebaseFirestore.QueryDocumentSnapshot; reason: string }> = [];
    for (const context of contexts) {
      const memberData = context.member?.data(); const subscriptionData = context.subscription?.data(); const endsAt = date(subscriptionData?.effectiveEndsAt) ?? date(subscriptionData?.endsAt);
      const usable = endsAt ? subscriptionUsableCredits({ status: String(subscriptionData?.status), endsAt, availableCredits: Number(subscriptionData?.availableCredits ?? 0) }) : 0;
      const reason = !context.member?.exists || memberData?.status !== "active" || !Array.isArray(memberData.roles) || !memberData.roles.includes("customer") ? "inactive_membership" : !context.subscription?.exists || subscriptionData?.customerUid !== context.customerUid || subscriptionData?.status !== "active" || !endsAt || endsAt <= new Date() ? "inactive_subscription" : usable < 1 ? "insufficient_credit" : hasActiveBooking(context.bookings?.docs.map((doc) => String(doc.data().status ?? "")) ?? []) ? "existing_booking" : null;
      if (reason) { ineligible.push({ entry: context.entry, reason }); continue; }
      selected = context; break;
    }
    const cycleIdentity = selected ? String(selected.entry.data().operationId ?? selected.entry.data().createdAt?.toMillis() ?? "legacy") : "";
    const commitReceipt = selected ? await promotionReceipt(tx, studioId, `waitlist-promotion-${selected.entry.id}-${cycleIdentity}`, { entryId:selected.entry.id, cycle:cycleIdentity, customerUid:selected.customerUid, slotId, subscriptionId:selected.subscriptionId! }) : null;
    if (selected && !commitReceipt) return { promoted:false,closed:false };
    // Prepare shared accounting before any queue mutation (Firestore read-before-write).
    const operationId = selected ? `waitlist-promotion-${selected.entry.id}-${cycleIdentity}` : "";
    const bookingRef = selected ? db.doc(bookingPaths(studioId, slotId, selected.customerUid, operationId).booking) : null;
    const prepared = selected && selected.subscription && bookingRef ? await prepareNewReservation(tx, { studioId, customerUid: selected.customerUid, actorUid, operationId, slot, subscription: selected.subscription, bookingRef }) : null;
    checkLease();
    if(ineligible.length||selected)stageFixedQueueChange(tx,studioId,slot);
    for (const item of ineligible) {
      tx.update(item.entry.ref, { status: "ineligible", terminalAt: FieldValue.serverTimestamp(), terminalReason: item.reason, updatedAt: FieldValue.serverTimestamp() });
      tx.set(db.doc(`studios/${studioId}/auditEvents/waitlist-ineligible-${item.entry.id}-${String(item.entry.data().operationId ?? item.entry.data().createdAt?.toMillis() ?? "legacy")}`), audit("waitlist.ineligible", actorUid, item.entry.id, { reason: item.reason }));
    }
    if (!selected || !selected.subscription || !selected.subscriptionId) return { promoted: false, closed: false, progressed: queue.size === 10 };
    const cycle = String(selected.entry.data().operationId ?? selected.entry.data().createdAt?.toMillis() ?? "legacy");
    const promotionId = `${selected.entry.id}-${cycle}`;
    const subscriptionRef = selected.subscription.ref;
    const balanceAfter = prepared!.balanceAfter;
    prepared!.stage();
    stageAutomation(tx, { studioId, bookingId: bookingRef!.id, customerUid: selected.customerUid, slotId, kind: "waitlistConfirmations", startsAtMs: startsAt.getTime(), timezone: String(slotData.timezone || studio.data()?.timezone || "Asia/Kolkata") });
    tx.update(selected.entry.ref, { status: "promoted", bookingId: bookingRef!.id, promotedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    commitReceipt!(bookingRef!.id);
    tx.set(db.doc(`studios/${studioId}/auditEvents/waitlist-promoted-${promotionId}`), audit("waitlist.promoted", actorUid, selected.entry.id, { after: { bookingId: bookingRef!.id, slotId } }));
    tx.set(db.doc(`studios/${studioId}/auditEvents/booking-promoted-${promotionId}`), audit("booking.confirmed", actorUid, bookingRef!.id, { after: { slotId, subscriptionId: subscriptionRef.id } }));
    tx.set(db.doc(`studios/${studioId}/auditEvents/credit-reserved-promoted-${promotionId}`), audit("credit.reserved", actorUid, subscriptionRef.id, { after: { bookingId: bookingRef!.id, amount: -1, balanceAfter } }));
    return { promoted: true, bookingId: bookingRef!.id, closed: false };
  }));
  if (result.promoted) kickWhatsAppEvents(studioId);
  return result;
}

export async function promoteWaitlistUntilFull(studioId: string, slotId: string, actorUid: string) {
  // A bounded loop supports capacity increases while retaining one atomic promotion per seat.
  for (let attempt = 0; attempt < 100; attempt += 1) { const result = await promoteOneWaitlistEntry(studioId, slotId, actorUid); if (!result.promoted && !result.progressed) return result; }
  return { promoted: false, closed: false };
}
