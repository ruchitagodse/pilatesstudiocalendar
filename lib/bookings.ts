import { readFixedBookingLink } from "./fixed-booking-links";
import { prepareNewReservation, readHeldReservation, stageReservationMove, stageReservationResolution } from "@/lib/reservation-accounting";
import { OperationIntentConflictError } from "@/lib/operation-intent";
import { operationTransactions } from "@/lib/operation-receipts";
import { readPage } from "@/lib/firebase/pagination";
import { readDocument, readQuery, withFirestoreQuota } from "@/lib/firebase/reads";
import "server-only";
import { stageAutomation } from "./whatsapp/automation-outbox";

import { randomUUID } from "node:crypto";
import { FieldValue, Filter, Timestamp } from "firebase-admin/firestore";
import type { Principal } from "@/lib/auth/server";
import { bookingPaths, bookingRejection, canReschedule, cancellationCreditOutcome, cancellationKind, hasActiveBooking, remainingSlotCapacity, reservationMoveRejection, ReservationOperationConflictError, type BookingCheck, type CancellationKind } from "@/lib/booking-logic";
import { readCustomerSubscription, subscriptionUsableCredits } from "@/lib/entitlements";
import { getAdminDb } from "@/lib/firebase/admin";
import { recordIncidentInTransaction } from "@/lib/incidents";
import { enqueueWaitlistRecovery } from "@/lib/waitlist-recovery-tasks";
import { tryRecoverWaitlistSlot } from "@/lib/waitlist-recovery";
import { waitlistEntryId } from "@/lib/waitlist-logic";
import { bookingCancellationSchema, bookingRequestSchema, bookingRescheduleSchema, bookingSlotIdSchema } from "@/lib/validation";

type SlotView = {
  id: string;
  className: string;
  trainerName: string;
  localDate: string;
  startTime: string;
  endTime: string;
  timezone: string;
  startsAt: string;
  capacity: number;
  confirmedBookingCount: number;
  remainingCapacity: number;
  alreadyBooked: boolean;
  alreadyWaitlisted: boolean;
};

export type CustomerSubscriptionView = {
  usableCredits: number;
  state: "active" | "inactive" | "none";
  endsAt: string | null;
};

export type CustomerBookingView = {
  id: string;
  slotId: string;
  className: string;
  trainerName: string;
  localDate: string;
  startTime: string;
  endTime: string;
  timezone: string;
  startsAt: string;
  status: string;
  isUpcoming: boolean;
  cancellationState: CancellationKind;
  reschedulable: boolean;
};

function requireCustomer(principal: Principal) {
  if (!principal.studioId || !principal.roles.includes("customer")) throw new Error("FORBIDDEN_CUSTOMER");
  return principal.studioId;
}

function asDate(value: unknown) {
  return value && typeof value === "object" && "toDate" in value && typeof value.toDate === "function"
    ? value.toDate() as Date
    : null;
}

function slotView(id: string, data: FirebaseFirestore.DocumentData, alreadyBooked: boolean, alreadyWaitlisted: boolean): SlotView | null {
  const startsAt = asDate(data.startsAt);
  if (!startsAt) return null;
  const capacity = Number(data.capacity ?? 0);
  const confirmedBookingCount = Number(data.confirmedBookingCount ?? 0);
  return {
    id,
    className: String(data.className ?? "Class"),
    trainerName: String(data.trainerName ?? "Trainer"),
    localDate: String(data.localDate ?? ""),
    startTime: String(data.startTime ?? ""),
    endTime: String(data.endTime ?? ""),
    timezone: String(data.timezone ?? ""),
    startsAt: startsAt.toISOString(),
    capacity,
    confirmedBookingCount,
    remainingCapacity: remainingSlotCapacity(capacity, confirmedBookingCount),
    alreadyBooked,
    alreadyWaitlisted,
  };
}

async function currentTrainerName(studioId: string, data: FirebaseFirestore.DocumentData) {
  const fallback = "Trainer";
  let uid = String(data.trainerUid ?? "");
  if (!uid && data.slotId) {
    const slot = await readDocument(`studios/${studioId}/slots/${String(data.slotId)}`);
    uid = String(slot.data()?.trainerUid ?? "");
  }
  if (!uid) return fallback;
  const member = await readDocument(`studios/${studioId}/members/${uid}`);
  return String(member.data()?.displayName ?? "").trim() || fallback;
}

async function currentSubscription(studioId: string, customerUid: string): Promise<CustomerSubscriptionView> {
  const subscription = await readCustomerSubscription(studioId, customerUid);
  if (!subscription) return { usableCredits: 0, state: "none", endsAt: null };
  const data = subscription.data()!;
  const endsAt = asDate(data.effectiveEndsAt) ?? asDate(data.endsAt);
  if (!endsAt) return { usableCredits: 0, state: "inactive", endsAt: null };
  const usableCredits = subscriptionUsableCredits({ status: String(data.status), endsAt, availableCredits: Number(data.availableCredits ?? 0) });
  return { usableCredits, state: usableCredits > 0 ? "active" : data.status === "active" ? "active" : "inactive", endsAt: endsAt.toISOString() };
}

async function existingBookingIds(studioId: string, customerUid: string) {
  const db = getAdminDb();
  const bookings = await readQuery(db.collection(`studios/${studioId}/bookings`)
    .where("customerUid", "==", customerUid)
    .where("status", "==", "confirmed")
    .where("slotStartsAt", ">", Timestamp.now())
    .limit(50));
  return new Set(bookings.docs.filter((doc) => doc.data().status === "confirmed").map((doc) => String(doc.data().slotId)));
}

async function existingWaitlistSlotIds(studioId: string, customerUid: string) {
  const db = getAdminDb();
  const entries = await readQuery(db.collection(`studios/${studioId}/waitlists`)
    .where("customerUid", "==", customerUid)
    .where("status", "==", "active")
    .limit(50));
  return new Set(entries.docs.map((doc) => String(doc.data().slotId)));
}

export async function getCustomerSchedule(principal: Principal, includeSubscription = true) {
  const studioId = requireCustomer(principal);
  const db = getAdminDb();
  const [studio, slots, bookedSlotIds, waitlistedSlotIds, subscription] = await Promise.all([
    readDocument(`studios/${studioId}`),
    readQuery(db.collection(`studios/${studioId}/slots`).where("status", "==", "published").where("startsAt", ">", Timestamp.fromDate(new Date())).orderBy("startsAt", "asc").limit(60)),
    existingBookingIds(studioId, principal.uid),
    existingWaitlistSlotIds(studioId, principal.uid),
    includeSubscription ? currentSubscription(studioId, principal.uid) : Promise.resolve({ usableCredits: 0, state: "none" as const, endsAt: null }),
  ]);
  if (!studio.exists || studio.data()?.status !== "active") throw new Error("INACTIVE_STUDIO");
  const visibleSlots = slots.docs.filter((doc) => doc.data().status === "published").slice(0, 60);
  const slotViews = await Promise.all(visibleSlots.map(async (doc) => {
    const view = slotView(doc.id, doc.data(), bookedSlotIds.has(doc.id), waitlistedSlotIds.has(doc.id));
    return view ? { ...view, trainerName: await currentTrainerName(studioId, doc.data()) } : null;
  }));
  return {
    studioName: String(studio.data()?.name ?? "Studio"),
    timezone: String(studio.data()?.timezone ?? ""),
    subscription,
    slots: slotViews.filter((slot): slot is SlotView => slot !== null),
  };
}

export async function getCustomerSlot(principal: Principal, slotId: string) {
  const studioId = requireCustomer(principal);
  bookingSlotIdSchema.parse(slotId);
  const db = getAdminDb();
  const [studio, slot, bookings, waitlist, subscription] = await Promise.all([
    readDocument(`studios/${studioId}`),
    readDocument(`studios/${studioId}/slots/${slotId}`),
    readQuery(db.collection(`studios/${studioId}/bookings`).where("customerUid", "==", principal.uid).where("slotId", "==", slotId).where("status", "==", "confirmed").limit(1)),
    readDocument(`studios/${studioId}/waitlists/${waitlistEntryId(slotId, principal.uid)}`),
    currentSubscription(studioId, principal.uid),
  ]);
  if (!studio.exists || studio.data()?.status !== "active") throw new Error("INACTIVE_STUDIO");
  if (!slot.exists || slot.data()?.status !== "published") return null;
  const initialView = slotView(slot.id, slot.data()!, !bookings.empty, waitlist.data()?.status === "active");
  const view = initialView ? { ...initialView, trainerName: await currentTrainerName(studioId, slot.data()!) } : null;
  if (!view) return null;
  return { slot: view, subscription, started: new Date(view.startsAt).getTime() <= Date.now() };
}

export async function getCustomerBookingsPage(principal: Principal, view: "upcoming" | "history", after?: string) {
  const studioId = requireCustomer(principal);
  const db = getAdminDb();
  const path = `studios/${studioId}/bookings`;
  const owned = db.collection(path).where("customerUid", "==", principal.uid);
  const upcoming = owned.where("status", "==", "confirmed").where("slotStartsAt", ">", Timestamp.now());
  const history = owned.where(Filter.or(
    Filter.where("slotStartsAt", "<=", Timestamp.now()),
    Filter.where("status", "in", ["cancelled-free", "cancelled-late", "rescheduled", "voided", "attended", "no-show"]),
  ));
  const [page, count] = await Promise.all([
    readPage(view === "upcoming" ? upcoming.orderBy("slotStartsAt", "asc") : history.orderBy("slotStartsAt", "desc"), path, after, 20),
    readQuery(upcoming.count()),
  ]);
  const items = await bookingViews(studioId, page.docs);
  return { items: items.filter((item) => view === "upcoming" ? item.isUpcoming : !item.isUpcoming), nextCursor: page.nextCursor, upcomingCount: count.data().count };
}

async function bookingViews(studioId: string, docs: FirebaseFirestore.QueryDocumentSnapshot[]): Promise<CustomerBookingView[]> {
  const now = Date.now();
  // Preserve Firestore's order, including its document-ID tie-breaker, so the
  // displayed page agrees with the cursor for both Upcoming and History.
  const trainerNames = await Promise.all(docs.map((doc) => currentTrainerName(studioId, doc.data())));
  return docs.map((doc, index) => {
    const data = doc.data();
    const slotStartsAt = asDate(data.slotStartsAt);
    const isConfirmed = String(data.status ?? "confirmed") === "confirmed";
    const startsAt = slotStartsAt ?? new Date(0);
    return {
      id: doc.id,
      slotId: String(data.slotId ?? ""),
      className: String(data.className ?? "Class"),
      trainerName: trainerNames[index],
      localDate: String(data.localDate ?? ""),
      startTime: String(data.startTime ?? ""),
      endTime: String(data.endTime ?? ""),
      timezone: String(data.timezone ?? ""),
      startsAt: slotStartsAt?.toISOString() ?? "",
      status: String(data.status ?? "confirmed"),
      isUpcoming: isConfirmed && startsAt.getTime() > now,
      cancellationState: isConfirmed ? cancellationKind(startsAt, new Date(now)) : "unavailable",
      reschedulable: isConfirmed && canReschedule(startsAt, new Date(now)),
    };
  });
}

export type BookingResult = { bookingId: string; idempotent: boolean };

export async function createBooking(principal: Principal, raw: unknown): Promise<BookingResult> {
  const studioId = requireCustomer(principal);
  const input = bookingRequestSchema.parse(raw);
  const db = getAdminDb();
  const paths = bookingPaths(studioId, input.slotId, principal.uid, input.operationId);
  const slotRef = db.doc(paths.slot);
  const memberRef = db.doc(`studios/${studioId}/members/${principal.uid}`);
  const bookingRef = db.doc(paths.booking);

  return withFirestoreQuota(() => operationTransactions(principal, "booking.create", input).runTransaction(async (transaction) => {
    const [studio, member, slot, existingBooking, customerSlotBookings] = await Promise.all([
      transaction.get(db.doc(`studios/${studioId}`)),
      transaction.get(memberRef),
      transaction.get(slotRef),
      transaction.get(bookingRef),
      transaction.get(db.collection(`studios/${studioId}/bookings`).where("customerUid", "==", principal.uid).where("slotId", "==", input.slotId)),
    ]);
    if (existingBooking.exists) {
      // Proven retries return from the receipt/legacy verifier before this callback.
      throw new ReservationOperationConflictError();
    }
    if (hasActiveBooking(customerSlotBookings.docs.map((doc) => String(doc.data().status ?? "")))) throw new Error("ALREADY_BOOKED");
    const slotData = slot.exists ? slot.data()! : null;
    const subscriptionId = member.data()?.activeSubscriptionId;
    const subscriptionRef = subscriptionId ? db.doc(`studios/${studioId}/subscriptions/${subscriptionId}`) : null;
    const subscription = subscriptionRef ? await transaction.get(subscriptionRef) : null;
    const startsAt = slotData ? asDate(slotData.startsAt) : null;
    const endsAt = subscription?.exists ? asDate(subscription.data()?.effectiveEndsAt) ?? asDate(subscription.data()?.endsAt) : null;
    const check: BookingCheck = {
      studioActive: studio.exists && studio.data()?.status === "active",
      membershipActive: member.exists && member.data()?.status === "active",
      hasCustomerRole: Array.isArray(member.data()?.roles) && member.data()?.roles.includes("customer"),
      slotPublished: slotData?.status === "published",
      slotStartsAt: startsAt ?? new Date(0),
      capacity: Number(slotData?.capacity ?? 0),
      confirmedBookingCount: Number(slotData?.confirmedBookingCount ?? 0),
      hasExistingBooking: false,
      subscriptionActive: Boolean(subscription?.exists && subscription.data()?.status === "active"),
      subscriptionEndsAt: endsAt,
      availableCredits: Number(subscription?.data()?.availableCredits ?? 0),
    };
    const rejection = bookingRejection(check, new Date());
    if (rejection) throw new Error(rejection);
    const prepared = await prepareNewReservation(transaction, { studioId, customerUid: principal.uid, actorUid: principal.uid, operationId: input.operationId, slot, subscription: subscription!, bookingRef });
    const balanceAfter = prepared.balanceAfter;
    prepared.stage();
    transaction.set(db.doc(`studios/${studioId}/auditEvents/${randomUUID()}`), {
      action: "booking.confirmed", actorUid: principal.uid, targetId: bookingRef.id,
      createdAt: FieldValue.serverTimestamp(), result: "success", after: { slotId: slotRef.id, subscriptionId: subscriptionRef!.id },
    });
    transaction.set(db.doc(`studios/${studioId}/auditEvents/${randomUUID()}`), {
      action: "credit.reserved", actorUid: principal.uid, targetId: subscriptionRef!.id,
      createdAt: FieldValue.serverTimestamp(), result: "success", after: { bookingId: bookingRef.id, amount: -1, balanceAfter },
    });
    return { bookingId: bookingRef.id, idempotent: false };
  }));
}

function assertCustomerContext(studio: FirebaseFirestore.DocumentSnapshot, member: FirebaseFirestore.DocumentSnapshot) {
  if (!studio.exists || studio.data()?.status !== "active") throw new Error("INACTIVE_STUDIO");
  if (!member.exists || member.data()?.status !== "active") throw new Error("MEMBERSHIP_INACTIVE");
  if (!Array.isArray(member.data()?.roles) || !member.data()?.roles.includes("customer")) throw new Error("FORBIDDEN_CUSTOMER");
}

export type CancellationResult = { bookingId: string; kind: "free" | "late"; creditOutcome: "released" | "expired" | "consumed"; idempotent: boolean };

export async function cancelCustomerBooking(principal: Principal, raw: unknown): Promise<CancellationResult> {
  const studioId = requireCustomer(principal); const input = bookingCancellationSchema.parse(raw); const db = getAdminDb();
  const bookingRef = db.doc(`studios/${studioId}/bookings/${input.bookingId}`); const memberRef = db.doc(`studios/${studioId}/members/${principal.uid}`);
  let openedSlotId: string | null = null;
  const result = await withFirestoreQuota(() => operationTransactions(principal, "booking.cancel", input, { onReplay: receipt => { openedSlotId = typeof receipt.context?.sourceSlotId === "string" ? receipt.context.sourceSlotId : null; } }).runTransaction(async (transaction) => {
    const [studio, member, booking] = await Promise.all([transaction.get(db.doc(`studios/${studioId}`)), transaction.get(memberRef), transaction.get(bookingRef)]);
    assertCustomerContext(studio, member);
    if (!booking.exists || booking.data()?.customerUid !== principal.uid) throw new Error("BOOKING_NOT_FOUND");
    const bookingData = booking.data()!;
    openedSlotId = typeof bookingData.slotId === "string" ? bookingData.slotId : null;
    if (bookingData.status !== "confirmed") {
      if (bookingData.cancellationOperationId === input.operationId) throw new OperationIntentConflictError();
      throw new Error("BOOKING_NOT_CANCELLABLE");
    }
    const startsAt = asDate(bookingData.slotStartsAt); const slotId = String(bookingData.slotId ?? ""); const subscriptionId = String(bookingData.subscriptionId ?? ""); const reservationLedgerId = String(bookingData.reservationLedgerId ?? "");
    if (!startsAt || !slotId || !subscriptionId || !reservationLedgerId) throw new Error("BOOKING_INVALID");
    const kind = cancellationKind(startsAt);
    if (kind === "unavailable") throw new Error("CANCELLATION_AFTER_START");
    const slotRef = db.doc(`studios/${studioId}/slots/${slotId}`); const subscriptionRef = db.doc(`studios/${studioId}/subscriptions/${subscriptionId}`); const ledgerRef = subscriptionRef.collection("ledger").doc(`cancellation-${input.operationId}`);
    const [slot, subscription, reservation, existingLedger] = await Promise.all([transaction.get(slotRef), transaction.get(subscriptionRef), transaction.get(subscriptionRef.collection("ledger").doc(reservationLedgerId)), transaction.get(ledgerRef)]);
    if (existingLedger.exists) {
      // A valid completed retry was handled by its receipt/legacy proof before
      // this callback. An occupied ledger with a still-confirmed Booking is not
      // proof of completion; do not manufacture a committed success from it.
      throw new OperationIntentConflictError();
    }
    const held = await readHeldReservation(transaction, { studioId, booking, slot, subscription, reservation });
    const subscriptionEndsAt = asDate(subscription.data()?.effectiveEndsAt) ?? asDate(subscription.data()?.endsAt);
    const creditOutcome = cancellationCreditOutcome(kind, subscriptionEndsAt);
    if (kind === "late") await recordIncidentInTransaction(transaction, studioId, principal.uid, { bookingId: bookingRef.id, customerUid: principal.uid, type: "late-cancellation", sourceTimestamp: new Date() });
    const outcome = stageReservationResolution(transaction, held, { outcome: creditOutcome, actorUid: principal.uid, ledgerRef, ...(creditOutcome === "expired" ? { reason: "Reserved session reached effective subscription expiry before free cancellation." } : {}) });
    transaction.update(bookingRef, { status: kind === "free" ? "cancelled-free" : "cancelled-late", cancelledAt: FieldValue.serverTimestamp(), cancellationKind: kind, cancellationOperationId: input.operationId, creditOutcome, updatedAt: FieldValue.serverTimestamp() });
    stageAutomation(transaction, { studioId, bookingId: bookingRef.id, customerUid: principal.uid, slotId, kind: "customerCancellationConfirmations", sourceOperationId: input.operationId, creditOutcome, startsAtMs: startsAt.getTime(), timezone: String(studio.data()?.timezone || "UTC") });
    transaction.set(db.doc(`studios/${studioId}/auditEvents/${randomUUID()}`), { action: kind === "free" ? "booking.cancelled_free" : "booking.cancelled_late", actorUid: principal.uid, targetId: bookingRef.id, createdAt: FieldValue.serverTimestamp(), result: "success", after: { slotId, creditOutcome } });
    transaction.set(db.doc(`studios/${studioId}/auditEvents/${randomUUID()}`), { action: creditOutcome === "released" ? "credit.released" : creditOutcome === "expired" ? "credit.expired" : "credit.consumed", actorUid: principal.uid, targetId: subscriptionRef.id, createdAt: FieldValue.serverTimestamp(), result: "success", after: { bookingId: bookingRef.id, balanceAfter: outcome.availableCredits, reservedCreditsAfter: outcome.reservedCredits } });
    enqueueWaitlistRecovery(transaction, studioId, slotId, principal.uid);
    openedSlotId = slotId;
    return { bookingId: bookingRef.id, kind, creditOutcome, idempotent: false };
  }));
  if (openedSlotId) await tryRecoverWaitlistSlot(studioId, openedSlotId);
  return result;
}

export type RescheduleResult = { bookingId: string; idempotent: boolean };

export async function rescheduleCustomerBooking(principal: Principal, raw: unknown): Promise<RescheduleResult> {
  const studioId = requireCustomer(principal); const input = bookingRescheduleSchema.parse(raw); const db = getAdminDb();
  const originalRef = db.doc(`studios/${studioId}/bookings/${input.bookingId}`); const memberRef = db.doc(`studios/${studioId}/members/${principal.uid}`); const targetPaths = bookingPaths(studioId, input.targetSlotId, principal.uid, input.operationId); const targetSlotRef = db.doc(targetPaths.slot); const targetBookingRef = db.doc(targetPaths.booking);
  let openedSlotId: string | null = null;
  const result = await withFirestoreQuota(() => operationTransactions(principal, "booking.reschedule", input, { onReplay: receipt => { openedSlotId = typeof receipt.context?.sourceSlotId === "string" ? receipt.context.sourceSlotId : null; } }).runTransaction(async (transaction) => {
    const [studio, member, original, targetSlot, targetBooking, targetCustomerBookings] = await Promise.all([transaction.get(db.doc(`studios/${studioId}`)), transaction.get(memberRef), transaction.get(originalRef), transaction.get(targetSlotRef), transaction.get(targetBookingRef), transaction.get(db.collection(`studios/${studioId}/bookings`).where("customerUid", "==", principal.uid).where("slotId", "==", input.targetSlotId))]);
    assertCustomerContext(studio, member);
    if (!original.exists || original.data()?.customerUid !== principal.uid) throw new Error("BOOKING_NOT_FOUND");
    const originalData = original.data()!;
    openedSlotId = typeof originalData.slotId === "string" ? originalData.slotId : null;
    if (originalData.status !== "confirmed") {
      if (originalData.rescheduleOperationId === input.operationId) throw new OperationIntentConflictError();
      throw new Error("BOOKING_NOT_RESCHEDULABLE");
    }
    const originalSlotId = String(originalData.slotId ?? ""); const originalStartsAt = asDate(originalData.slotStartsAt); const subscriptionId = String(originalData.subscriptionId ?? ""); const reservationLedgerId = String(originalData.reservationLedgerId ?? "");
    if (!originalSlotId || !originalStartsAt || !subscriptionId || !reservationLedgerId) throw new Error("BOOKING_INVALID");
    if (input.targetSlotId === originalSlotId) throw new Error("RESCHEDULE_SAME_SLOT");
    if (originalStartsAt.getTime() <= Date.now()) throw new Error("CANCELLATION_AFTER_START");
    if (!canReschedule(originalStartsAt)) throw new Error("RESCHEDULE_CUTOFF_PASSED");
    if (targetBooking.exists || hasActiveBooking(targetCustomerBookings.docs.map((doc) => String(doc.data().status ?? "")))) throw new Error("ALREADY_BOOKED");
    const targetData = targetSlot.exists ? targetSlot.data()! : null; const targetStartsAt = targetData ? asDate(targetData.startsAt) : null;
    if (!targetData || targetData.status !== "published") throw new Error("SLOT_UNAVAILABLE");
    if (!targetStartsAt || targetStartsAt.getTime() <= Date.now()) throw new Error("SLOT_STARTED");
    const targetCount = Number(targetData.confirmedBookingCount ?? 0); if (targetCount >= Number(targetData.capacity ?? 0)) throw new Error("SLOT_FULL");
    const originalSlotRef = db.doc(`studios/${studioId}/slots/${originalSlotId}`); const subscriptionRef = db.doc(`studios/${studioId}/subscriptions/${subscriptionId}`); const reservationRef = subscriptionRef.collection("ledger").doc(reservationLedgerId);
    const [originalSlot, subscription, reservation] = await Promise.all([transaction.get(originalSlotRef), transaction.get(subscriptionRef), transaction.get(reservationRef)]);
    const held = await readHeldReservation(transaction, { studioId, booking: original, slot: originalSlot, subscription, reservation });
    const subscriptionEndsAt = asDate(subscription.data()?.effectiveEndsAt) ?? asDate(subscription.data()?.endsAt);
    const subscriptionRejection = reservationMoveRejection(String(subscription.data()?.status ?? ""), subscriptionEndsAt);
    if (subscriptionRejection) throw new Error(subscriptionRejection);
    const targetFixedLink=held.fixedLink.linked?undefined:await readFixedBookingLink(transaction,{studioId,customerUid:principal.uid,slot:targetSlot,bookingRef:targetBookingRef});
    stageReservationMove(transaction, held, { targetSlot, targetBookingRef, operationId: input.operationId,targetFixedLink });
    transaction.set(db.doc(`studios/${studioId}/auditEvents/${randomUUID()}`), { action: "booking.rescheduled", actorUid: principal.uid, targetId: targetBookingRef.id, createdAt: FieldValue.serverTimestamp(), result: "success", before: { bookingId: originalRef.id, slotId: originalSlotId }, after: { slotId: targetSlotRef.id, reservationLedgerId } });
    enqueueWaitlistRecovery(transaction, studioId, originalSlotId, principal.uid);
    openedSlotId = originalSlotId;
    return { bookingId: targetBookingRef.id, idempotent: false };
  }));
  if (openedSlotId) await tryRecoverWaitlistSlot(studioId, openedSlotId);
  return result;
}
