// BR-26 trusted operator tooling. No public route, coverage publication or
// production write path. All writes remain locked to a local demo emulator.
import { createHash } from "node:crypto";
import { FieldPath, FieldValue, Timestamp } from "firebase-admin/firestore";
import { analyzeCommercialHistory } from "../../lib/commercial-history.mjs";
import { readCommercialUsageGuard, stageCommercialUsageGuard, membershipContributionValue } from "../../lib/commercial-usage-guard.mjs";

const id = value => typeof value === "string" && /^[A-Za-z0-9_-]{1,1500}$/.test(value);
const cursorId = value => typeof value === "string" && value.length > 0 && value.length <= 1500 && !value.includes("/") && value !== "." && value !== "..";
const monthId = value => /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
const count = value => Number.isSafeInteger(value) && value >= 0;
const digest = value => createHash("sha256").update(value).digest("hex");
const stamp = () => FieldValue.serverTimestamp();

export function assertMigrationEnvironment(db, environment = process.env) {
  if (!/^(127\.0\.0\.1|localhost):\d+$/.test(environment.FIRESTORE_EMULATOR_HOST ?? "") ||
      process.env.FIRESTORE_EMULATOR_HOST !== environment.FIRESTORE_EMULATOR_HOST ||
      !/^demo-[A-Za-z0-9_-]+$/.test(environment.FIREBASE_PROJECT_ID ?? "") || db.projectId !== environment.FIREBASE_PROJECT_ID) {
    throw new Error("MIGRATION_PRODUCTION_APPLY_DISABLED");
  }
}
function validate(input) {
  if (![input.studioId, input.runId, input.actorUid].every(value => id(value) && value.length <= 128)) throw new Error("MIGRATION_INPUT_INVALID");
}
async function context(tx, db, input, requireRun = true) {
  const root = db.doc(`studios/${input.studioId}`), runRef = root.collection("commercialMigrations").doc(`run-${input.runId}`);
  const [actor, studio, run, guard] = await Promise.all([
    tx.get(db.doc(`platformAdmins/${input.actorUid}`)), tx.get(root), tx.get(runRef), readCommercialUsageGuard(tx, db, input.studioId),
  ]);
  if (actor.data()?.status !== "active") throw new Error("FORBIDDEN_SUPER_ADMIN");
  if (!studio.exists) throw new Error("STUDIO_NOT_FOUND");
  if (run.exists) {
    const value = run.data();
    if (value.schemaVersion !== 1 || value.studioId !== input.studioId || value.runId !== input.runId || value.writerProtocolVersion !== 1 ||
        !Number.isSafeInteger(value.cycle) || value.cycle < 1 || typeof value.baselineWasComplete !== "boolean" || !count(value.processedBookings) || !count(value.backfilledRoots) || !count(value.repairedMonths) ||
        !["backfill", "memberships", "verify_start", "verify_bookings", "reconcile_expected", "reconcile_stored", "ready_for_review", "needs_review", "cancelled"].includes(value.state) ||
        (value.cursor !== null && !cursorId(value.cursor)) || typeof value.reason !== "string") throw new Error("MIGRATION_RUN_INVALID");
  }
  if (studio.data().commercial && studio.data().commercial.enforcementEnabled !== false) throw new Error("MIGRATION_REQUIRES_DISABLED_ENFORCEMENT");
  const activeRun = guard.activeRunId;
  if (requireRun && (!run.exists || activeRun !== input.runId || run.data().state === "cancelled")) throw new Error("MIGRATION_RUN_NOT_ACTIVE");
  return { root, studio, runRef, run: run.data(), guard, activeRun };
}
function audit(tx, c, input, key, action, details = {}) {
  tx.create(c.root.collection("auditEvents").doc(`migration-${input.runId}-${digest(key)}`), {
    action, actorUid: input.actorUid, runId: input.runId, studioId: input.studioId,
    reason: c.run?.reason ?? input.reason, result: "success", ...details, createdAt: stamp(),
  });
}
function advance(tx, c, data) { tx.update(c.runRef, { ...data, updatedAt: stamp() }); }
function globalException(c, resourceId) {
  return c.root.collection("commercialMigrations").doc("v1").collection("exceptions").doc(`booking-${digest(resourceId)}`);
}
async function inspect(tx, c, candidate) {
  const row = candidate.data();
  if (![row?.subscriptionId, row?.reservationLedgerId, row?.customerUid].every(id)) return { error: "INVALID_RESERVATION_EVIDENCE", rootId: candidate.id };
  const [group, reservation, subscription] = await Promise.all([
    tx.get(c.root.collection("bookings").where("subscriptionId", "==", row.subscriptionId).where("reservationLedgerId", "==", row.reservationLedgerId).limit(129)),
    tx.get(c.root.collection("subscriptions").doc(row.subscriptionId).collection("ledger").doc(row.reservationLedgerId)),
    tx.get(c.root.collection("subscriptions").doc(row.subscriptionId)),
  ]);
  if (group.size > 128) return { error: "LINEAGE_REQUIRES_MANUAL_REVIEW", rootId: candidate.id };
  if (!reservation.exists || !subscription.exists || subscription.data().customerUid !== row.customerUid) return { error: "INVALID_RESERVATION_EVIDENCE", rootId: candidate.id };
  const records = group.docs.map(doc => ({ ...doc.data(), id: doc.id }));
  const report = analyzeCommercialHistory({ studioId: c.root.id, members: [], bookings: records,
    reservations: [{ ...reservation.data(), id: reservation.id, ownerSubscriptionId: row.subscriptionId }] });
  if (report.exceptions.length || report.attributions?.length !== 1) return { error: report.exceptions[0]?.code ?? "INVALID_RESCHEDULE_CHAIN", rootId: candidate.id };
  const attribution = report.attributions[0], root = group.docs.find(doc => doc.id === attribution.rootBookingId);
  if (!root) return { error: "INVALID_RESERVATION_EVIDENCE", rootId: candidate.id };
  const marker = root.data().commercialContribution, stored = root.data().commercialAttribution;
  if (marker !== undefined && (!marker || marker.schemaVersion !== 1 || typeof marker.counted !== "boolean" || marker.counted !== attribution.counted || stored === undefined)) {
    return { error: "CONTRIBUTION_SOURCE_MISMATCH", rootId: root.id };
  }
  if (marker === undefined && stored !== undefined) return { error: "MISSING_CONTRIBUTION_EVIDENCE", rootId: root.id };
  return { root, rootId: root.id, attribution, marker, records };
}
async function exceptionReads(tx, c, resourceId) {
  const local = c.runRef.collection("exceptions").doc(digest(resourceId)), global = globalException(c, resourceId);
  const [localDoc, globalDoc] = await Promise.all([tx.get(local), tx.get(global)]);
  return { local, global, localDoc, globalDoc };
}
function recordException(tx, c, input, refs, resourceId, code) {
  const details = { resourcePath: `${c.root.path}/bookings/${resourceId}`, code, status: "open", runId: input.runId, updatedAt: stamp() };
  tx.set(refs.local, details, { merge: true }); tx.set(refs.global, details, { merge: true });
  // Attempts are preserved by generation rather than deleting old exception evidence.
  audit(tx, c, input, `exception:${resourceId}:${c.run.state}:${c.run.cursor ?? "first"}:${c.run.cycle}`, "commercial.migration_exception", {
    resourceId, code, previousException: refs.globalDoc.data() ?? refs.localDoc.data() ?? null,
  });
}
function resolveException(tx, c, input, refs) {
  for (const [ref, doc] of [[refs.local, refs.localDoc], [refs.global, refs.globalDoc]]) {
    if (doc.exists && doc.data().status === "open") {
      tx.update(ref, { status: "resolved", resolvedAt: stamp() });
      audit(tx, c, input, `resolved:${ref.path}:${c.run.cycle}`, "commercial.migration_exception_resolved", { evidencePath: ref.path, before: doc.data(), after: { status: "resolved" } });
    }
  }
}
async function openExceptions(tx, c) {
  const [local, global] = await Promise.all([
    tx.get(c.runRef.collection("exceptions").where("status", "==", "open").limit(1)),
    tx.get(c.root.collection("commercialMigrations").doc("v1").collection("exceptions").where("status", "==", "open").limit(1)),
  ]);
  return !local.empty || !global.empty;
}
async function next(tx, collection, cursor) {
  let query = collection.orderBy(FieldPath.documentId()).limit(1);
  if (cursor) query = query.startAfter(cursor);
  return (await tx.get(query)).docs[0] ?? null;
}

export async function startCommercialMigration(db, input, environment = process.env) {
  validate(input); assertMigrationEnvironment(db, environment);
  if (input.confirmWriters !== true || typeof input.reason !== "string" || input.reason.trim().length < 8 || input.reason.length > 300) throw new Error("MIGRATION_WRITER_CONFIRMATION_REQUIRED");
  return db.runTransaction(async tx => {
    const c = await context(tx, db, input, false);
    if (c.activeRun && c.activeRun !== input.runId) throw new Error("MIGRATION_ANOTHER_RUN_ACTIVE");
    if (c.run) {
      if (c.activeRun !== input.runId || c.run.reason !== input.reason.trim()) throw new Error("MIGRATION_RUN_CONFLICT");
      return { state: c.run.state, resumed: true };
    }
    tx.set(c.guard.ref, { schemaVersion: 1, bookingRevision: c.guard.bookingRevision, membershipRevision: c.guard.membershipRevision, activeRunId: input.runId }, { merge: true });
    tx.set(c.root, { bookingUsageState: { schemaVersion: 1, coverage: "pending_migration" },
      ...(c.studio.data().commercial ? { commercial: { migrationState: "pending_migration" } } : {}),
    }, { merge: true });
    tx.create(c.runRef, { schemaVersion: 1, runId: input.runId, studioId: input.studioId, state: "backfill", cursor: null, cycle: 1,
      writerProtocolVersion: 1, baselineWasComplete: c.studio.data().bookingUsageState?.coverage === "complete",
      reason: input.reason.trim(), createdBy: input.actorUid, createdAt: stamp(), updatedAt: stamp(), processedBookings: 0, backfilledRoots: 0, repairedMonths: 0 });
    audit(tx, c, input, "start", "commercial.migration_started");
    return { state: "backfill", resumed: false };
  });
}

async function backfill(tx, c, input) {
  const candidate = await next(tx, c.root.collection("bookings"), c.run.cursor);
  if (!candidate) { advance(tx, c, { state: "memberships", cursor: null }); return "memberships"; }
  const info = await inspect(tx, c, candidate), refs = await exceptionReads(tx, c, info.rootId);
  const candidateRefs = info.rootId !== candidate.id ? await exceptionReads(tx, c, candidate.id) : null;
  let counter = null;
  if (!info.error && info.marker === undefined) counter = await tx.get(c.root.collection("bookingUsage").doc(info.attribution.confirmationMonth));
  const before = counter?.data(), priorCount = before?.activeBookings ?? 0;
  // A missing marker in a claimed complete baseline is not evidence of zero.
  const missingInComplete = !info.error && info.marker === undefined && c.run.baselineWasComplete;
  const error = info.error ?? (missingInComplete ? "MISSING_CONTRIBUTION_EVIDENCE" :
    counter?.exists && (before.schemaVersion !== 1 || !count(before.activeBookings) || !Number.isSafeInteger(before.revision) || before.revision < 1) ? "INVALID_MONTH_COUNTER" : null);
  if (error) recordException(tx, c, input, refs, info.rootId, error);
  else {
    resolveException(tx, c, input, refs);
    if (candidateRefs) resolveException(tx, c, input, candidateRefs);
    if (info.marker === undefined) {
      const a = info.attribution;
      const total = priorCount + Number(a.counted);
      if (!count(total) || !Number.isSafeInteger((before?.revision ?? 0) + 1)) throw new Error("MIGRATION_COUNT_OVERFLOW");
      tx.update(info.root.ref, { commercialAttribution: { schemaVersion: 1, rootBookingId: info.root.id,
        originalConfirmedAt: Timestamp.fromDate(new Date(a.originalConfirmedAt)), confirmationMonth: a.confirmationMonth, timezone: a.timezone },
      commercialContribution: { schemaVersion: 1, counted: a.counted }, commercialMigrationRunId: input.runId });
      if (a.counted) tx.set(counter.ref, { schemaVersion: 1, activeBookings: total, revision: (before?.revision ?? 0) + 1, countingBasis: "tracked_reservation_roots", updatedAt: stamp() }, { merge: true });
      stageCommercialUsageGuard(tx, c.guard, "bookings");
      audit(tx, c, input, `root:${info.root.id}`, "commercial.booking_usage_backfilled", { rootBookingId: info.root.id, confirmationMonth: a.confirmationMonth, counted: a.counted });
      tx.update(c.runRef, { backfilledRoots: FieldValue.increment(1) });
    }
  }
  advance(tx, c, { cursor: candidate.id, processedBookings: c.run.processedBookings + 1 });
  return "backfill";
}

async function memberships(tx, c, input) {
  const member = await next(tx, c.root.collection("members"), c.run.cursor);
  const collection = c.root.collection("members"), usageRef = c.root.collection("usage").doc("current");
  const [customers, trainers, usage] = await Promise.all([
    tx.get(collection.where("status", "==", "active").where("roles", "array-contains", "customer").count()),
    tx.get(collection.where("status", "==", "active").where("roles", "array-contains", "trainer").count()), tx.get(usageRef),
  ]);
  const before = usage.data(), activeCustomers = customers.data().count, activeTrainers = trainers.data().count;
  const contribution = member ? membershipContributionValue(member.data()) : null;
  const marker = member?.data().commercialContribution;
  const markerChanged = member && (marker?.schemaVersion !== 1 || marker.customer !== contribution.customer || marker.trainer !== contribution.trainer || Object.keys(marker).length !== 3);
  const counterChanged = !before || before.schemaVersion !== 1 || before.membershipState !== "ready" || before.activeCustomers !== activeCustomers ||
    before.activeTrainers !== activeTrainers || !Number.isSafeInteger(before.revision) || before.revision < 1;
  if (counterChanged || markerChanged) {
    const revision = count(before?.revision) && before.revision < Number.MAX_SAFE_INTEGER ? before.revision + 1 : 1;
    tx.set(usageRef, { schemaVersion: 1, activeCustomers, activeTrainers, revision, membershipState: "ready", updatedAt: stamp(),
      ...(!usage.exists ? { initializedAt: stamp(), initializationSource: "transactional_membership_snapshot" } : {}) }, { merge: true });
    if (member) tx.update(member.ref, { commercialContribution: contribution });
    stageCommercialUsageGuard(tx, c.guard, "memberships");
    audit(tx, c, input, `membership:${c.run.cycle}:${member?.id ?? "final"}`, "commercial.membership_usage_reconciled", {
      targetId: member?.id ?? null, before: before ?? null, after: { activeCustomers, activeTrainers, revision }, markerRepaired: Boolean(markerChanged),
      beforeContribution: marker ?? null, afterContribution: contribution,
    });
  }
  if (member) advance(tx, c, { cursor: member.id });
  else advance(tx, c, { state: "verify_start", cursor: null });
  return member ? "memberships" : "verify_start";
}

function pass(c) { return c.runRef.collection("verificationPasses").doc(String(c.run.cycle)); }
async function verifyBooking(tx, c, input) {
  const candidate = await next(tx, c.root.collection("bookings"), c.run.cursor);
  if (!candidate) {
    const blocked = await openExceptions(tx, c);
    advance(tx, c, { state: blocked ? "needs_review" : "reconcile_expected", cursor: null });
    return blocked ? "needs_review" : "reconcile_expected";
  }
  const info = await inspect(tx, c, candidate), refs = await exceptionReads(tx, c, info.rootId);
  const error = info.error ?? (info.marker === undefined ? c.run.baselineWasComplete ? "MISSING_CONTRIBUTION_EVIDENCE" : "UNMETERED_RESERVATION_ROOT" : null);
  let expected = null;
  if (!error && info.root.id === candidate.id) expected = await tx.get(pass(c).collection("months").doc(info.attribution.confirmationMonth));
  if (error) recordException(tx, c, input, refs, info.rootId, error);
  else if (expected) {
    const value = (expected.data()?.activeBookings ?? 0) + Number(info.attribution.counted);
    if (!count(value)) throw new Error("MIGRATION_COUNT_OVERFLOW");
    tx.set(expected.ref, { activeBookings: value });
  }
  advance(tx, c, { cursor: candidate.id });
  return "verify_bookings";
}
async function reconcileMonth(tx, c, input, stored) {
  const row = await next(tx, stored ? c.root.collection("bookingUsage") : pass(c).collection("months"), c.run.cursor);
  if (!row) {
    const state = stored ? "ready_for_review" : "reconcile_stored";
    advance(tx, c, { state, cursor: null, ...(stored ? { verifiedAt: stamp() } : {}) });
    if (stored) audit(tx, c, input, `verified:${c.run.cycle}`, "commercial.migration_reconciled", { bookingRevision: c.guard.bookingRevision, membershipRevision: c.guard.membershipRevision });
    return state;
  }
  if (!monthId(row.id)) {
    const ref = c.runRef.collection("exceptions").doc(digest(`month:${row.id}`));
    const global = c.root.collection("commercialMigrations").doc("v1").collection("exceptions").doc(`month-${digest(row.id)}`);
    await Promise.all([tx.get(ref), tx.get(global)]);
    const evidence = { resourcePath: row.ref.path, code: "MIGRATION_MONTH_ID_INVALID", status: "open", runId: input.runId, updatedAt: stamp() };
    tx.set(ref, evidence, { merge: true }); tx.set(global, evidence, { merge: true });
    audit(tx, c, input, `invalid-month:${c.run.cycle}:${row.id}`, "commercial.migration_exception", { resourcePath: row.ref.path, code: evidence.code });
    advance(tx, c, { state: "needs_review", cursor: null });
    return "needs_review";
  }
  const actualRef = c.root.collection("bookingUsage").doc(row.id), expectedRef = pass(c).collection("months").doc(row.id);
  const [actual, expected] = await Promise.all([tx.get(actualRef), tx.get(expectedRef)]);
  const target = expected.data()?.activeBookings ?? 0, before = actual.data();
  if (!count(target)) throw new Error("MIGRATION_COUNT_OVERFLOW");
  const changed = !actual.exists || before.schemaVersion !== 1 || before.activeBookings !== target || !Number.isSafeInteger(before.revision) || before.revision < 1;
  if (changed) {
    const revision = count(before?.revision) && before.revision < Number.MAX_SAFE_INTEGER ? before.revision + 1 : 1;
    tx.set(actualRef, { schemaVersion: 1, activeBookings: target, revision, countingBasis: "tracked_reservation_roots", updatedAt: stamp() }, { merge: true });
    audit(tx, c, input, `month:${c.run.cycle}:${stored}:${row.id}`, "commercial.booking_usage_reconciled", { month: row.id, before: before ?? null, after: { activeBookings: target, revision } });
    tx.update(c.runRef, { repairedMonths: FieldValue.increment(1) });
  }
  advance(tx, c, { cursor: row.id });
  return stored ? "reconcile_stored" : "reconcile_expected";
}

export async function stepCommercialMigration(db, input, environment = process.env) {
  validate(input); assertMigrationEnvironment(db, environment);
  return db.runTransaction(async tx => {
    const c = await context(tx, db, input), state = c.run.state;
    if (["verify_bookings", "reconcile_expected", "reconcile_stored", "ready_for_review"].includes(state) &&
        (c.guard.bookingRevision !== c.run.bookingRevision || c.guard.membershipRevision !== c.run.membershipRevision)) {
      advance(tx, c, { state: "backfill", cursor: null, cycle: c.run.cycle + 1, staleAt: stamp() });
      audit(tx, c, input, `stale:${c.run.cycle}`, "commercial.migration_pass_invalidated");
      return { state: "backfill", stale: true };
    }
    if (state === "verify_start") {
      advance(tx, c, { state: "verify_bookings", cursor: null, bookingRevision: c.guard.bookingRevision, membershipRevision: c.guard.membershipRevision });
      return { state: "verify_bookings" };
    }
    const nextState = state === "backfill" ? await backfill(tx, c, input) : state === "memberships" ? await memberships(tx, c, input) :
      state === "verify_bookings" ? await verifyBooking(tx, c, input) : state === "reconcile_expected" || state === "reconcile_stored" ? await reconcileMonth(tx, c, input, state === "reconcile_stored") : state;
    return { state: nextState, stale: false };
  });
}

export async function restartCommercialMigration(db, input, environment = process.env) {
  validate(input); assertMigrationEnvironment(db, environment);
  return db.runTransaction(async tx => {
    const c = await context(tx, db, input);
    advance(tx, c, { state: "backfill", cursor: null, cycle: c.run.cycle + 1 });
    audit(tx, c, input, `restart:${c.run.cycle}`, "commercial.migration_restarted");
    return { state: "backfill" };
  });
}
export async function cancelCommercialMigration(db, input, environment = process.env) {
  validate(input); assertMigrationEnvironment(db, environment);
  return db.runTransaction(async tx => {
    const c = await context(tx, db, input, false);
    if (c.run?.state === "cancelled") return { state: "cancelled", countersPreserved: true };
    if (!c.run || c.activeRun !== input.runId) throw new Error("MIGRATION_RUN_NOT_ACTIVE");
    advance(tx, c, { state: "cancelled", cancelledAt: stamp() });
    tx.update(c.guard.ref, { activeRunId: null });
    audit(tx, c, input, "cancel", "commercial.migration_cancelled");
    return { state: "cancelled", countersPreserved: true };
  });
}
export async function getCommercialMigrationStatus(db, input, environment = process.env) {
  validate(input); assertMigrationEnvironment(db, environment);
  return db.runTransaction(async tx => {
    const c = await context(tx, db, input, false);
    if (!c.run) throw new Error("MIGRATION_RUN_NOT_FOUND");
    const [exceptions, global] = await Promise.all([
      tx.get(c.runRef.collection("exceptions").where("status", "==", "open").limit(21)),
      tx.get(c.root.collection("commercialMigrations").doc("v1").collection("exceptions").where("status", "==", "open").limit(21)),
    ]);
    const stale = c.run.bookingRevision !== c.guard.bookingRevision || c.run.membershipRevision !== c.guard.membershipRevision;
    return { runId: input.runId, studioId: input.studioId, state: c.run.state, cursor: c.run.cursor, cycle: c.run.cycle,
      processedBookings: c.run.processedBookings, backfilledRoots: c.run.backfilledRoots, repairedMonths: c.run.repairedMonths,
      readyForReview: c.run.state === "ready_for_review" && !stale && exceptions.empty && global.empty,
      stale, exceptions: exceptions.docs.slice(0, 20).map(doc => doc.data()), moreExceptions: exceptions.size > 20,
      globalExceptions: global.docs.slice(0, 20).map(doc => doc.data()), moreGlobalExceptions: global.size > 20,
      coverage: c.studio.data().bookingUsageState?.coverage ?? "pending_migration", enforcementEnabled: false,
      productionApplyEnabled: false, coveragePublicationEnabled: false,
    };
  });
}
