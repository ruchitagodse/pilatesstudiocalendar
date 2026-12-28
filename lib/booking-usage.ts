import "server-only";
import { createHash } from "node:crypto";
import { FieldValue, Timestamp, type DocumentSnapshot, type Transaction } from "firebase-admin/firestore";
import type { Principal } from "./auth/server";
import { getAdminDb } from "./firebase/admin";
import { withFirestoreQuota } from "./firebase/reads";
import { readStudioActor } from "./transaction-authority";
import { readCommercialUsageGuard, stageCommercialUsageGuard } from "./commercial-usage-guard.mjs";
import { bookingContributionSchema, bookingUsageDelta, bookingUsageMonth, monthlyBookingUsageSchema, sameBookingAttribution, validBookingAttribution, type BookingAttribution } from "./booking-usage-logic";

type Month = { ref: FirebaseFirestore.DocumentReference; exists: boolean; count: number; revision: number; delta: number; changes: number };
/** Explicit per-callback context. Never memoize by SDK Transaction globally: the
 * SDK may reuse that Transaction object when it retries a callback. */
export function createBookingUsageBatch() {
  return { months: new Map<string, Promise<Month>>(), studios: new Map<string, Promise<StudioContext>>(), stagedRoots: new Set<string>() };
}
export type BookingUsageBatch = ReturnType<typeof createBookingUsageBatch>;
type StudioContext = { snapshot: DocumentSnapshot; coverage: "complete" | "pending_migration"; initialize: boolean; stagedCoverage?: "complete" | "pending_migration"; guard: Awaited<ReturnType<typeof readCommercialUsageGuard>> };
function invalid(): never { throw new Error("COMMERCIAL_BOOKING_USAGE_INVALID"); }

async function readStudio(tx: Transaction, studioId: string, batch: BookingUsageBatch): Promise<StudioContext> {
  let read = batch.studios.get(studioId);
  if (!read) {
    read = (async () => {
      const snapshot = await tx.get(getAdminDb().doc(`studios/${studioId}`));
      if (!snapshot.exists) invalid();
      const guard = await readCommercialUsageGuard(tx, getAdminDb(), studioId);
      const state = snapshot.data()?.bookingUsageState;
      if (state?.schemaVersion === 1 && ["complete", "pending_migration"].includes(state.coverage)) return { snapshot, guard, coverage: state.coverage as StudioContext["coverage"], initialize: false };
      const existing = await tx.get(getAdminDb().collection(`studios/${studioId}/bookings`).limit(1));
      return { snapshot, guard, coverage: existing.empty && state === undefined ? "complete" : "pending_migration", initialize: true };
    })();
    batch.studios.set(studioId, read);
  }
  return read;
}
function stageStudio(tx: Transaction, studio: StudioContext, pending = false) {
  stageCommercialUsageGuard(tx, studio.guard, "bookings");
  const coverage = pending || studio.stagedCoverage === "pending_migration" ? "pending_migration" : studio.coverage;
  if (studio.stagedCoverage === coverage) return;
  studio.stagedCoverage = coverage;
  if (studio.initialize || coverage !== studio.coverage) tx.set(studio.snapshot.ref, { bookingUsageState: {
    schemaVersion: 1, coverage,
    ...(studio.initialize ? { trackingStartedAt: FieldValue.serverTimestamp() } : {}),
  } }, { merge: true });
  if (pending && studio.snapshot.data()?.commercial && studio.snapshot.data()?.commercial.migrationState !== "pending_migration") tx.update(studio.snapshot.ref, { "commercial.migrationState": "pending_migration" });
}
async function readMonth(tx: Transaction, studioId: string, month: string, batch: BookingUsageBatch): Promise<Month> {
  const path = `studios/${studioId}/bookingUsage/${month}`;
  let read = batch.months.get(path);
  if (!read) {
    read = (async () => {
      const ref = getAdminDb().doc(path), snapshot = await tx.get(ref);
      const parsed = snapshot.exists ? monthlyBookingUsageSchema.safeParse(snapshot.data()) : null;
      if (parsed && !parsed.success) invalid();
      return { ref, exists: snapshot.exists, count: parsed?.success ? parsed.data.activeBookings : 0, revision: parsed?.success ? parsed.data.revision : 0, delta: 0, changes: 0 };
    })();
    batch.months.set(path, read);
  }
  return read;
}
function stageMonth(tx: Transaction, month: Month, delta: number) {
  if (!delta) return;
  month.delta += delta; month.changes++;
  const parsed = monthlyBookingUsageSchema.safeParse({ schemaVersion: 1, activeBookings: month.count + month.delta, revision: month.revision + month.changes });
  if (!parsed.success) invalid();
  // Batch deltas accumulate from the original snapshot. The last staged value
  // includes every release, even when several reservations share the month.
  tx.set(month.ref, { ...parsed.data, countingBasis: "tracked_reservation_roots", updatedAt: FieldValue.serverTimestamp() }, { merge: true });
}

export async function prepareNewBookingUsage(tx: Transaction, input: { studioId: string; bookingId: string }) {
  const batch = createBookingUsageBatch(), studio = await readStudio(tx, input.studioId, batch);
  const confirmedAt = Timestamp.now(), timezone = studio.snapshot.data()?.timezone;
  let month: string;
  try { month = bookingUsageMonth(confirmedAt.toDate(), typeof timezone === "string" ? timezone : ""); } catch { return invalid(); }
  const attribution: BookingAttribution = { schemaVersion: 1, rootBookingId: input.bookingId, originalConfirmedAt: confirmedAt, confirmationMonth: month, timezone };
  const counter = await readMonth(tx, input.studioId, month, batch);
  return { confirmedAt, metadata: { commercialAttribution: attribution, commercialContribution: { schemaVersion: 1, counted: true } }, stage() { stageStudio(tx, studio); stageMonth(tx, counter, 1); } };
}

/** Root/lineage ownership has already been validated by readHeldReservation.
 * No write occurs during read-only reservation adoption. */
export async function prepareHeldBookingUsage(tx: Transaction, input: {
  studioId: string; root: DocumentSnapshot; lineage: DocumentSnapshot[]; batch: BookingUsageBatch;
}) {
  const { root, lineage, batch, studioId } = input, data = root.data()!;
  const studio = await readStudio(tx, studioId, batch);
  let attribution: BookingAttribution | null = null;
  if (data.commercialAttribution !== undefined) attribution = validBookingAttribution(data.commercialAttribution, root.id);
  else {
    // The original recorded timestamp/timezone are the only historical evidence.
    // Never use a successor timestamp, Slot date, current month or a guessed zone.
    try {
      if (!data.confirmedAt || typeof data.confirmedAt.toMillis !== "function") throw new Error();
      attribution = validBookingAttribution({ schemaVersion: 1, rootBookingId: root.id, originalConfirmedAt: data.confirmedAt, confirmationMonth: bookingUsageMonth(data.confirmedAt.toDate(), data.timezone), timezone: data.timezone }, root.id);
    } catch { attribution = null; }
  }
  if (attribution && data.confirmedAt?.toMillis?.() !== attribution.originalConfirmedAt.toMillis()) attribution = null;
  if (attribution) for (const node of lineage) {
    if (node.data()?.commercialAttribution !== undefined) {
      const candidate = validBookingAttribution(node.data()?.commercialAttribution, root.id);
      if (!candidate || !sameBookingAttribution(attribution, candidate)) { attribution = null; break; }
    }
  }
  const contribution = data.commercialContribution === undefined ? null : bookingContributionSchema.safeParse(data.commercialContribution);
  if (contribution && (!contribution.success || !contribution.data.counted)) attribution = null;
  if (data.commercialAttribution !== undefined && contribution === null) attribution = null;
  // A claimed complete baseline cannot contain an untracked historical root.
  // Its prior contribution is unknown: do not guess by adding another unit.
  if (studio.coverage === "complete" && (data.commercialAttribution === undefined || contribution === null)) attribution = null;
  if (!attribution) {
    const exceptionRef = getAdminDb().doc(`studios/${studioId}/commercialMigrations/v1/exceptions/booking-${createHash("sha256").update(root.id).digest("hex")}`);
    await tx.get(exceptionRef); // read before any staging, including bulk paths
    return { metadata: {}, stage(outcome: "retained" | "cancelled", operationId: string) {
      stageStudio(tx, studio, true);
      tx.set(exceptionRef, { resourcePath: root.ref.path, code: "AMBIGUOUS_CONFIRMATION_ATTRIBUTION", evidencePaths: lineage.map(node => node.ref.path), status: "open", outcome, operationId, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    } };
  }
  const counter = await readMonth(tx, studioId, attribution.confirmationMonth, batch);
  const counted = Boolean(contribution?.success && contribution.data.counted);
  if (counted && (!counter.exists || counter.count < 1)) invalid();
  const metadata = { commercialAttribution: attribution };
  return { metadata, stage(outcome: "retained" | "cancelled", operationId: string) {
    if (batch.stagedRoots.has(root.ref.path)) invalid();
    batch.stagedRoots.add(root.ref.path);
    stageStudio(tx, studio);
    stageMonth(tx, counter, bookingUsageDelta(counted, outcome));
    tx.update(root.ref, { ...metadata, commercialContribution: { schemaVersion: 1, counted: outcome === "retained", ...(outcome === "cancelled" ? { releasedAt: FieldValue.serverTimestamp(), releasedByOperationId: operationId } : {}) } });
  } };
}

/** A pending historical baseline must never appear as an accurate full total. */
export async function getStudioBookingUsage(principal: Principal, month: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) invalid();
  return withFirestoreQuota(() => getAdminDb().runTransaction(async tx => {
    const { studio, studioId } = await readStudioActor(tx, principal, ["owner"], "FORBIDDEN_TEAM");
    const complete = studio.data()?.bookingUsageState?.schemaVersion === 1 && studio.data()?.bookingUsageState?.coverage === "complete";
    if (!complete) return { month, activeBookings: null, coverage: "pending_migration" as const };
    const row = await tx.get(getAdminDb().doc(`studios/${studioId}/bookingUsage/${month}`));
    const parsed = row.exists ? monthlyBookingUsageSchema.safeParse(row.data()) : null;
    if (parsed && !parsed.success) invalid();
    return { month, activeBookings: parsed?.success ? parsed.data.activeBookings : 0, coverage: "complete" as const };
  }));
}
