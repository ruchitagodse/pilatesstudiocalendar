import "server-only";
import { stageAutomation } from "./whatsapp/automation-outbox";
import { FieldValue, Timestamp, type DocumentData, type DocumentReference, type DocumentSnapshot, type Transaction } from "firebase-admin/firestore";
import { createBookingUsageBatch, prepareHeldBookingUsage, prepareNewBookingUsage, type BookingUsageBatch } from "./booking-usage";
import { bookingRejection, cancellationBalances, reservationBalance, rescheduledBookingCounts, ReservationOperationConflictError } from "./booking-logic";
import { readFixedBookingLink } from "./fixed-booking-links";
import { assertSlotMutationOpen } from "./fixed-schedule-guards";
import { readClosureLease,type ClosureLease } from "./studio-closure-guards";

// Internal transaction primitives, not authorization entry points. Callers retain
// their customer/staff/worker guards and receipt/lease transaction boundaries.
function invalid(): never { throw new Error("BOOKING_INVALID"); }
function id(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && !value.includes("/") && value !== "." && value !== "..";
}
function scoped(studioId: string, collection: string, snapshot: DocumentSnapshot) {
  if (!id(studioId) || snapshot.ref.parent.path !== `studios/${studioId}/${collection}` || !snapshot.exists) invalid();
}
function counter(value: unknown) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) invalid();
  return value;
}
function date(value: unknown): Date | null {
  if (!value || typeof (value as { toDate?: unknown }).toDate !== "function") return null;
  const result = (value as { toDate(): Date }).toDate();
  return Number.isFinite(result.getTime()) ? result : null;
}
function bookingFields(slot: DocumentSnapshot, confirmedAt = Timestamp.now()) {
  const data = slot.data()!;
  return {
    className: String(data.className ?? "Class"), trainerUid: String(data.trainerUid ?? ""),
    trainerName: String(data.trainerName ?? "Trainer"), localDate: String(data.localDate ?? ""),
    startTime: String(data.startTime ?? ""), endTime: String(data.endTime ?? ""), timezone: String(data.timezone ?? ""),
    slotStartsAt: data.startsAt, slotEndsAt: data.endsAt,
    createdAt: FieldValue.serverTimestamp(), confirmedAt,
  };
}

/** Read/validate before ANY staging. New reservations alone debit available sessions. */
export async function prepareNewReservation(tx: Transaction, input: {
  studioId: string; customerUid: string; actorUid: string; operationId: string;
  slot: DocumentSnapshot; subscription: DocumentSnapshot; bookingRef: DocumentReference;
  automaticFixed?: boolean;
  alternativeOccurrence?: DocumentSnapshot;
}) {
  const { studioId, customerUid, actorUid, operationId, slot, subscription, bookingRef } = input;
  scoped(studioId, "slots", slot); scoped(studioId, "subscriptions", subscription);
  assertSlotMutationOpen(slot);
  if (!id(customerUid) || !id(operationId) || bookingRef.parent.path !== `studios/${studioId}/bookings`) invalid();
  const sub = subscription.data()!, data = slot.data()!;
  if (sub.customerUid !== customerUid) invalid();
  const availableCredits = counter(sub.availableCredits), reservedCredits = counter(sub.reservedCredits ?? 0);
  const count = counter(data.confirmedBookingCount ?? 0), capacity = counter(data.capacity);
  const rejection = bookingRejection({
    studioActive: true, membershipActive: true, hasCustomerRole: true,
    slotPublished: data.status === "published", slotStartsAt: date(data.startsAt) ?? new Date(0),
    capacity, confirmedBookingCount: count, hasExistingBooking: false,
    subscriptionActive: sub.status === "active", subscriptionEndsAt: date(sub.effectiveEndsAt) ?? date(sub.endsAt), availableCredits,
  });
  if (rejection) throw new Error(rejection);
  const reservationRef = subscription.ref.collection("ledger").doc(`reservation-${operationId}`);
  const [reservation, booking, bookings] = await Promise.all([
    tx.get(reservationRef), tx.get(bookingRef),
    tx.get(bookingRef.parent.where("customerUid", "==", customerUid).where("slotId", "==", slot.id)),
  ]);
  if (reservation.exists || booking.exists) throw new ReservationOperationConflictError();
  if (bookings.docs.some(doc => doc.data().status === "confirmed")) throw new Error("ALREADY_BOOKED");
  const balanceAfter = reservationBalance(availableCredits);
  const fixedLink=await readFixedBookingLink(tx,{studioId,customerUid,slot,bookingRef,automatic:input.automaticFixed,alternativeOccurrence:input.alternativeOccurrence});
  const bookingUsage = await prepareNewBookingUsage(tx, { studioId, bookingId: bookingRef.id });
  return {
    balanceAfter,fixedLink,
    stage() {
      bookingUsage.stage();
      tx.update(slot.ref, { confirmedBookingCount: count + 1, updatedAt: FieldValue.serverTimestamp() });
      tx.update(subscription.ref, { availableCredits: balanceAfter, reservedCredits: reservedCredits + 1, updatedAt: FieldValue.serverTimestamp(), updatedBy: actorUid });
      tx.create(bookingRef, { ...bookingFields(slot, bookingUsage.confirmedAt), ...bookingUsage.metadata, slotId: slot.id, customerUid, subscriptionId: subscription.id, reservationLedgerId: reservationRef.id, operationId, status: "confirmed",...fixedLink.bookingMetadata });
      stageAutomation(tx, { studioId, bookingId: bookingRef.id, customerUid, slotId: slot.id, kind: "bookingReminders", startsAtMs: date(data.startsAt)!.getTime(), timezone: String(data.timezone || "") });
      if (!operationId.startsWith("waitlist-promotion-")) stageAutomation(tx, { studioId, bookingId: bookingRef.id, customerUid, slotId: slot.id, kind: "bookingConfirmations", sourceOperationId: operationId, startsAtMs: date(data.startsAt)!.getTime(), timezone: String(data.timezone || "UTC") });
      // R-02-A: never overwrite occupied reservation history.
      tx.create(reservationRef, { action: "reservation", amount: -1, balanceBefore: availableCredits, balanceAfter, reservedCreditsAfter: reservedCredits + 1, actorUid, referenceId: bookingRef.id, slotId: slot.id, createdAt: FieldValue.serverTimestamp() });
      fixedLink.stageCreated(subscription.id,operationId);
    },
  };
}

export type HeldReservation = {
  booking: DocumentSnapshot; slot: DocumentSnapshot; subscription: DocumentSnapshot;
  reservation: DocumentSnapshot; availableCredits: number; reservedCredits: number; confirmedBookingCount: number;
  fixedLink: Awaited<ReturnType<typeof readFixedBookingLink>>;
  bookingUsage: Awaited<ReturnType<typeof prepareHeldBookingUsage>>;
};

/**
 * Resolve immutable funding through reciprocal MOVE links, never the member's
 * current subscription pointer. Also suitable for read-only adoption validation;
 * it does not reserve, transfer funds, or impose new-booking expiry eligibility.
 */
export async function readHeldReservation(tx: Transaction, input: {
  studioId: string; booking: DocumentSnapshot; slot: DocumentSnapshot;
  subscription: DocumentSnapshot; reservation: DocumentSnapshot;
  closureLease?: ClosureLease;
  usageBatch?: BookingUsageBatch;
}): Promise<HeldReservation> {
  const { studioId, booking, slot, subscription, reservation } = input;
  scoped(studioId, "bookings", booking); scoped(studioId, "slots", slot); scoped(studioId, "subscriptions", subscription);
  if(input.closureLease)await readClosureLease(tx,studioId,slot,input.closureLease);else assertSlotMutationOpen(slot);
  const data = booking.data()!, sub = subscription.data()!, ledger = reservation.data();
  if (!id(data.customerUid) || data.customerUid !== sub.customerUid || data.subscriptionId !== subscription.id || data.slotId !== slot.id || data.status !== "confirmed") invalid();
  if (!id(data.reservationLedgerId) || reservation.ref.path !== `${subscription.ref.path}/ledger/${data.reservationLedgerId}` || !reservation.exists || ledger?.action !== "reservation" || ledger.amount !== -1 || !id(ledger.referenceId)) invalid();
  // Historical ledgers did not always store these redundant fields. Ownership
  // and Studio are proved by subscription/path plus the original Booking below.
  for (const [key, expected] of [["customerUid", data.customerUid], ["subscriptionId", subscription.id], ["studioId", studioId]] as const) {
    if (ledger[key] !== undefined && ledger[key] !== expected) invalid();
  }
  const visited = new Set<string>();
  const lineage: DocumentSnapshot[] = [];
  let current = booking;
  while (true) {
    if (visited.has(current.id)) invalid();
    visited.add(current.id);
    lineage.push(current);
    const node = current.data()!;
    if (node.customerUid !== data.customerUid || node.subscriptionId !== subscription.id || node.reservationLedgerId !== reservation.id || !id(node.slotId)) invalid();
    if (current.id === ledger.referenceId) {
      if (node.rescheduledFromBookingId !== undefined || (ledger.slotId !== undefined && ledger.slotId !== node.slotId)) invalid();
      break;
    }
    if (!id(node.rescheduledFromBookingId)) invalid();
    const parent = await tx.get(booking.ref.parent.doc(node.rescheduledFromBookingId));
    if (!parent.exists || parent.data()?.status !== "cancelled-free" || parent.data()?.rescheduledToBookingId !== current.id || !id(node.operationId) || parent.data()?.rescheduleOperationId !== node.operationId) invalid();
    current = parent;
  }
  const leaves = await tx.get(booking.ref.parent.where("subscriptionId", "==", subscription.id).where("reservationLedgerId", "==", reservation.id).where("status", "==", "confirmed"));
  if (leaves.size !== 1 || leaves.docs[0].id !== booking.id) invalid();
  const availableCredits = counter(sub.availableCredits), reservedCredits = counter(sub.reservedCredits ?? 0), confirmedBookingCount = counter(slot.data()?.confirmedBookingCount ?? 0);
  if (reservedCredits < 1 || confirmedBookingCount < 1) invalid();
  const fixedLink=await readFixedBookingLink(tx,{studioId,customerUid:data.customerUid,slot,bookingRef:booking.ref,bookingData:data});
  const bookingUsage = await prepareHeldBookingUsage(tx, { studioId, root: current, lineage, batch: input.usageBatch ?? createBookingUsageBatch() });
  return { ...input, availableCredits, reservedCredits, confirmedBookingCount,fixedLink,bookingUsage };
}

/** MOVE never debits or releases the original reservation. Eligibility is caller policy. */
export function stageReservationMove(tx: Transaction, held: HeldReservation, input: {
  targetSlot: DocumentSnapshot; targetBookingRef: DocumentReference; operationId: string;
  targetFixedLink?: Awaited<ReturnType<typeof readFixedBookingLink>>;
}) {
  const { targetSlot, targetBookingRef, operationId } = input;
  if (!targetSlot.exists || targetSlot.ref.parent.path !== held.slot.ref.parent.path || targetSlot.id === held.slot.id || targetBookingRef.parent.path !== held.booking.ref.parent.path) invalid();
  const counts = rescheduledBookingCounts(held.confirmedBookingCount, counter(targetSlot.data()?.confirmedBookingCount ?? 0), counter(targetSlot.data()?.capacity));
  held.bookingUsage.stage("retained", operationId);
  tx.update(held.slot.ref, { confirmedBookingCount: counts.originalConfirmedBookingCount, updatedAt: FieldValue.serverTimestamp() });
  tx.update(targetSlot.ref, { confirmedBookingCount: counts.targetConfirmedBookingCount, updatedAt: FieldValue.serverTimestamp() });
  tx.update(held.booking.ref, { status: "cancelled-free", rescheduledAt: FieldValue.serverTimestamp(), rescheduleOperationId: operationId, rescheduledToBookingId: targetBookingRef.id, updatedAt: FieldValue.serverTimestamp() });
  tx.create(targetBookingRef, { ...bookingFields(targetSlot), ...held.bookingUsage.metadata, slotId: targetSlot.id, customerUid: held.booking.data()!.customerUid, subscriptionId: held.subscription.id, reservationLedgerId: held.reservation.id, operationId, status: "confirmed", rescheduledFromBookingId: held.booking.id,...(held.fixedLink.linked?held.fixedLink.bookingMetadata:input.targetFixedLink?.bookingMetadata??{}) });
  stageAutomation(tx, { studioId: held.booking.ref.parent.parent!.id, bookingId: targetBookingRef.id, customerUid: String(held.booking.data()!.customerUid), slotId: targetSlot.id, kind: "bookingReminders", startsAtMs: date(targetSlot.data()?.startsAt)!.getTime(), timezone: String(targetSlot.data()?.timezone || "") });
  stageAutomation(tx, { studioId: held.booking.ref.parent.parent!.id, bookingId: targetBookingRef.id, customerUid: String(held.booking.data()!.customerUid), slotId: targetSlot.id, kind: "rescheduleConfirmations", sourceOperationId: operationId, startsAtMs: date(targetSlot.data()?.startsAt)!.getTime(), timezone: String(targetSlot.data()?.timezone || "UTC") });
  held.fixedLink.stageMove(held.subscription.id,targetBookingRef,operationId);
  input.targetFixedLink?.stageCreated(held.subscription.id,operationId,false);
}

/** Shared terminal financial effect; the caller records its Booking outcome/audit. */
export function stageReservationResolution(tx: Transaction, held: HeldReservation, input: {
  outcome: "released" | "expired" | "consumed"; actorUid: string; ledgerRef: DocumentReference; reason?: string;
  // Only immediate-subscription cancellation projects several releases before
  // its final subscription update/expiry, in the same transaction.
  batchBalances?: { availableCredits: number; reservedCredits: number };
  sourceOutcome?: "cancelled" | "consumed" | "voided" | "studio_cancelled";
}) {
  if (input.ledgerRef.parent.path !== `${held.subscription.ref.path}/ledger`) invalid();
  const availableCredits = counter(input.batchBalances?.availableCredits ?? held.availableCredits);
  const reservedCredits = counter(input.batchBalances?.reservedCredits ?? held.reservedCredits);
  const outcome = cancellationBalances(input.outcome === "released" ? "free" : "late", availableCredits, reservedCredits, held.confirmedBookingCount);
  // Credit consumption on a late cancellation is NOT attendance consumption.
  held.bookingUsage.stage(input.sourceOutcome === "consumed" ? "retained" : "cancelled", input.ledgerRef.id);
  tx.update(held.slot.ref, { confirmedBookingCount: outcome.confirmedBookingCount, updatedAt: FieldValue.serverTimestamp() });
  if (!input.batchBalances) tx.update(held.subscription.ref, { availableCredits: outcome.availableCredits, reservedCredits: outcome.reservedCredits, updatedAt: FieldValue.serverTimestamp(), updatedBy: input.actorUid });
  const ledger: DocumentData = {
    action: input.outcome === "released" ? "release" : input.outcome === "expired" ? "expiry" : "consumption",
    amount: input.outcome === "released" ? 1 : 0, balanceBefore: availableCredits, balanceAfter: outcome.availableCredits,
    reservedCreditsBefore: reservedCredits, reservedCreditsAfter: outcome.reservedCredits,
    actorUid: input.actorUid, referenceId: held.booking.id, slotId: held.slot.id, createdAt: FieldValue.serverTimestamp(),
    ...(input.reason !== undefined ? { reason: input.reason } : {}),
  };
  tx.create(input.ledgerRef, ledger);
  held.fixedLink.stageTerminal(held.subscription.id,input.ledgerRef.id,input.sourceOutcome??"cancelled");
  return outcome;
}
