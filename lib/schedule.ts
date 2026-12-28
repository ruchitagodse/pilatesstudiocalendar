import { wakeFixedConfiguration } from "./fixed-booking-links";
import { assertSlotMutationOpen } from "./fixed-schedule-guards";
import { readStudioActor } from "@/lib/transaction-authority";
import { OperationIntentConflictError } from "@/lib/operation-intent";
import { operationTransactions } from "@/lib/operation-receipts";
import { withFirestoreQuota } from "@/lib/firebase/reads";
import "server-only";

import { randomUUID } from "node:crypto";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { z } from "zod";
import { getAdminDb } from "@/lib/firebase/admin";
import { enqueueWaitlistRecovery } from "@/lib/waitlist-recovery-tasks";
import { tryRecoverWaitlistSlot } from "@/lib/waitlist-recovery";
import type { Principal } from "@/lib/auth/server";
import { isFutureSlotStart, studioLocalInstant } from "@/lib/schedule-time";
import { validCursor } from "@/lib/firebase/pagination";

const statuses = ["draft", "active", "retired"] as const;
const slotStatuses = ["draft", "published", "cancelled", "completed"] as const;
const recordIdSchema = z.string().min(1).refine(value => validCursor(value) !== undefined, "Choose a valid studio record.");
const classSchema = z.object({ name: z.string().trim().min(2).max(80), description: z.string().trim().max(400).optional(), durationMinutes: z.coerce.number().int().min(15).max(240), status: z.enum(statuses), operationId: z.string().uuid() });
const slotSchema = z.object({ classId: recordIdSchema, localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), startTime: z.string().regex(/^\d{2}:\d{2}$/), endTime: z.string().regex(/^\d{2}:\d{2}$/), trainerUid: recordIdSchema, capacity: z.coerce.number().int().min(1).max(100), status: z.enum(slotStatuses), operationId: z.string().uuid() });
const classUpdateSchema = classSchema.omit({ operationId: true }).extend({ classId: z.string().min(1) });
const slotCancelSchema = z.object({ slotId: recordIdSchema });
const slotUpdateSchema = z.object({
  slotId: recordIdSchema,
  localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  trainerUid: recordIdSchema,
  capacity: z.coerce.number().int().min(1).max(100),
  status: z.enum(slotStatuses),
  operationId: z.string().uuid(),
});

function assertScheduleAuthority(principal: Principal) {
  if (!principal.studioId || !principal.roles.some((role) => role === "owner" || role === "staff")) throw new Error("FORBIDDEN_SCHEDULE");
  return principal.studioId;
}

async function readScheduleAuthority(tx: FirebaseFirestore.Transaction, principal: Principal, studioId: string) {
  const authority = await readStudioActor(tx, principal, ["owner", "staff"], "FORBIDDEN_SCHEDULE");
  if (authority.studioId !== studioId) throw new Error("FORBIDDEN_SCHEDULE");
  return authority.studio.data()!;
}

function slotInstants(input: { localDate: string; startTime: string; endTime: string }, studio: FirebaseFirestore.DocumentData) {
  const timezone = studio.timezone as string | undefined;
  if (!timezone) throw new Error("STUDIO_TIMEZONE_REQUIRED");
  const start = studioLocalInstant(input.localDate, input.startTime, timezone);
  const end = studioLocalInstant(input.localDate, input.endTime, timezone);
  if (end <= start) throw new Error("SLOT_END_MUST_FOLLOW_START");
  if (!isFutureSlotStart(start)) throw new Error("SLOT_START_MUST_BE_FUTURE");
  return { start, end, timezone };
}

function eligibleTrainer(snapshot: FirebaseFirestore.DocumentSnapshot) {
  const trainer = snapshot.data();
  if (!snapshot.exists || trainer?.status !== "active" || !Array.isArray(trainer.roles) || !trainer.roles.includes("trainer")) throw new Error("TRAINER_NOT_ELIGIBLE");
  return trainer;
}

function trainerOverlapQuery(studioId: string, trainerUid: string, start: Date, end: Date, limit: number) {
  // Strict interval bounds permit adjacent sessions. End-first ordering excludes
  // ended history at the index; no assumed maximum session duration is needed.
  return getAdminDb().collection(`studios/${studioId}/slots`)
    .where("trainerUid", "==", trainerUid).where("status", "in", ["draft", "published"])
    .where("endsAt", ">", Timestamp.fromDate(start)).where("startsAt", "<", Timestamp.fromDate(end))
    .orderBy("endsAt", "asc").orderBy("startsAt", "asc").limit(limit);
}


export async function createClass(principal: Principal, raw: unknown) {
  const studioId = assertScheduleAuthority(principal); const input = classSchema.parse(raw); const db = getAdminDb(); const ref = db.doc(`studios/${studioId}/classes/${input.operationId}`);
  await withFirestoreQuota(() => operationTransactions(principal, "class.create", input).runTransaction(async (tx) => { if ((await tx.get(ref)).exists) throw new OperationIntentConflictError(); tx.set(ref, { name: input.name, description: input.description ?? "", durationMinutes: input.durationMinutes, status: input.status, createdAt: FieldValue.serverTimestamp(), createdBy: principal.uid }); tx.set(db.doc(`studios/${studioId}/auditEvents/${randomUUID()}`), { action: "class.created", actorUid: principal.uid, targetId: ref.id, createdAt: FieldValue.serverTimestamp(), result: "success" }); }));
  return ref.id;
}

export async function createSlot(principal: Principal, raw: unknown) {
  const studioId = assertScheduleAuthority(principal);
  const input = slotSchema.parse(raw);
  const db = getAdminDb();
  const ref = db.doc(`studios/${studioId}/slots/${input.operationId}`);
  await withFirestoreQuota(() => operationTransactions(principal, "slot.create", input).runTransaction(async tx => {
    const studio = await readScheduleAuthority(tx, principal, studioId);
    const existing = await tx.get(ref);
    if (existing.exists) throw new OperationIntentConflictError();
    const placement = await prepareSlotPlacement(tx, studioId, studio, input);
    placement.stage(ref, { createdBy: principal.uid });
    tx.set(db.doc(`studios/${studioId}/auditEvents/${randomUUID()}`), { action: "slot.created", actorUid: principal.uid, targetId: ref.id, createdAt: FieldValue.serverTimestamp(), result: "success" });
  }));
  return ref.id;
}

export async function updateClass(principal: Principal, raw: unknown) {
  const studioId = assertScheduleAuthority(principal); const input = classUpdateSchema.parse(raw); const db = getAdminDb(); const ref = db.doc(`studios/${studioId}/classes/${input.classId}`);
  await withFirestoreQuota(() => db.runTransaction(async (tx) => { await readScheduleAuthority(tx, principal, studioId); const current = await tx.get(ref); if (!current.exists) throw new Error("CLASS_NOT_FOUND"); const before = current.data(); wakeFixedConfiguration(tx,studioId); tx.update(ref, { name: input.name, description: input.description ?? "", durationMinutes: input.durationMinutes, status: input.status, updatedAt: FieldValue.serverTimestamp(), updatedBy: principal.uid }); tx.set(db.doc(`studios/${studioId}/auditEvents/${randomUUID()}`), { action: input.status === "retired" ? "class.retired" : "class.updated", actorUid: principal.uid, targetId: ref.id, before: { name: before?.name, status: before?.status }, createdAt: FieldValue.serverTimestamp(), result: "success" }); }));
}

export async function updateSlot(principal: Principal, raw: unknown) {
  const studioId = assertScheduleAuthority(principal);
  const input = slotUpdateSchema.parse(raw);
  const db = getAdminDb();
  const slotRef = db.doc(`studios/${studioId}/slots/${input.slotId}`);
  const auditRef = db.doc(`studios/${studioId}/auditEvents/${input.operationId}`);
  await withFirestoreQuota(() => operationTransactions(principal, "slot.update", input).runTransaction(async tx => {
    const [studio, slotSnapshot, trainerSnapshot, priorAudit] = await Promise.all([
      readScheduleAuthority(tx, principal, studioId), tx.get(slotRef),
      tx.get(db.doc(`studios/${studioId}/members/${input.trainerUid}`)), tx.get(auditRef),
    ]);
    if (priorAudit.exists) throw new OperationIntentConflictError();
    if (!slotSnapshot.exists) throw new Error("SLOT_NOT_FOUND");
    assertSlotMutationOpen(slotSnapshot);
    const current = slotSnapshot.data()!;
    if (current.fixedIdentity) throw new Error("MATERIALIZED_SLOT_REQUIRES_REVIEW");
    if (current.status === "cancelled" || current.status === "completed") throw new Error("SLOT_NOT_EDITABLE");
    const trainer = eligibleTrainer(trainerSnapshot);
    const { start, end, timezone } = slotInstants(input, studio);
    const confirmedBookingCount = Number(current.confirmedBookingCount ?? 0);
    if (input.capacity < confirmedBookingCount) throw new Error("CAPACITY_BELOW_BOOKINGS");
    const changesBookedExperience = current.localDate !== input.localDate || current.startTime !== input.startTime || current.endTime !== input.endTime || current.trainerUid !== input.trainerUid || current.status !== input.status;
    if (confirmedBookingCount > 0 && changesBookedExperience) throw new Error("SLOT_HAS_BOOKINGS");
    // At most one match is this slot itself, so two results are sufficient to
    // find a conflict without fetching or arbitrarily truncating other matches.
    const overlap = await tx.get(trainerOverlapQuery(studioId, input.trainerUid, start, end, 2));
    if (overlap.docs.some(doc => doc.id !== slotRef.id)) throw new Error("TRAINER_SLOT_OVERLAP");
    tx.update(trainerSnapshot.ref, { scheduleRevision: FieldValue.increment(1) });
    tx.update(slotRef, { trainerUid: input.trainerUid, trainerName: String(trainer.displayName ?? "").trim() || "Trainer", capacity: input.capacity, status: input.status, localDate: input.localDate, startTime: input.startTime, endTime: input.endTime, timezone, startsAt: Timestamp.fromDate(start), endsAt: Timestamp.fromDate(end), updatedAt: FieldValue.serverTimestamp(), updatedBy: principal.uid });
    if (input.capacity > Number(current.capacity ?? 0) && input.status === "published") enqueueWaitlistRecovery(tx, studioId, input.slotId, principal.uid);
    tx.set(auditRef, { action: "slot.updated", actorUid: principal.uid, targetId: slotRef.id, createdAt: FieldValue.serverTimestamp(), result: "success" });
  }));
  await tryRecoverWaitlistSlot(studioId, input.slotId);
}

export async function cancelSlot(principal: Principal, raw: unknown) {
  const studioId = assertScheduleAuthority(principal); const { slotId } = slotCancelSchema.parse(raw); const db = getAdminDb(); const ref = db.doc(`studios/${studioId}/slots/${slotId}`);
  await withFirestoreQuota(() => db.runTransaction(async (tx) => { await readScheduleAuthority(tx, principal, studioId); const slot = await tx.get(ref); if (!slot.exists) throw new Error("SLOT_NOT_FOUND"); if (slot.data()?.fixedIdentity) throw new Error("MATERIALIZED_SLOT_REQUIRES_REVIEW"); if (slot.data()?.status === "cancelled") return; const bookings = await tx.get(db.collection(`studios/${studioId}/bookings`).where("slotId", "==", slotId).limit(1)); if (!bookings.empty) throw new Error("SLOT_HAS_BOOKINGS"); tx.update(ref, { status: "cancelled", cancelledAt: FieldValue.serverTimestamp(), cancelledBy: principal.uid }); tx.set(db.doc(`studios/${studioId}/auditEvents/${randomUUID()}`), { action: "slot.cancelled", actorUid: principal.uid, targetId: slotId, createdAt: FieldValue.serverTimestamp(), result: "success" }); }));
}

export { classSchema, slotSchema, slotUpdateSchema, studioLocalInstant };


/** Internal placement primitive. Caller supplies current authority and reads all other contexts before stage. */
export async function prepareSlotPlacement(tx: FirebaseFirestore.Transaction, studioId: string, studio: FirebaseFirestore.DocumentData,
  input: { classId: string; trainerUid: string; localDate: string; startTime: string; endTime: string; capacity: number; status: string },
  existing?: FirebaseFirestore.DocumentSnapshot, instants?: { start: Date; end: Date }) {
  const db = getAdminDb();
  const [cls, trainerSnapshot] = await Promise.all([tx.get(db.doc(`studios/${studioId}/classes/${input.classId}`)), tx.get(db.doc(`studios/${studioId}/members/${input.trainerUid}`))]);
  if (!cls.exists || cls.data()?.status === "retired") throw new Error("CLASS_UNAVAILABLE");
  const trainer = eligibleTrainer(trainerSnapshot), times = instants ?? slotInstants(input, studio);
  if (!isFutureSlotStart(times.start) || times.end <= times.start) throw new Error("SLOT_START_MUST_BE_FUTURE");
  const overlap = await tx.get(trainerOverlapQuery(studioId,input.trainerUid,times.start,times.end,existing ? 2 : 1));
  if (overlap.docs.some(d => d.id !== existing?.id)) throw new Error("TRAINER_SLOT_OVERLAP");
  if (existing && (Number(existing.data()?.confirmedBookingCount ?? 0) > 0 || ["cancelled","completed"].includes(existing.data()?.status))) throw new Error("SLOT_HAS_BOOKINGS");
  const oldTrainer = existing?.data()?.trainerUid && existing.data()?.trainerUid !== input.trainerUid ? await tx.get(db.doc(`studios/${studioId}/members/${existing.data()?.trainerUid}`)) : null;
  return { stage(ref: FirebaseFirestore.DocumentReference, extra: FirebaseFirestore.DocumentData = {}) {
    if (ref.parent.path !== `studios/${studioId}/slots` || existing && existing.ref.path !== ref.path) throw new Error("FORBIDDEN_SCHEDULE");
    tx.update(trainerSnapshot.ref,{scheduleRevision:FieldValue.increment(1)});
    if (oldTrainer?.exists) tx.update(oldTrainer.ref,{scheduleRevision:FieldValue.increment(1)});
    const fields = { classId:input.classId,trainerUid:input.trainerUid,localDate:input.localDate,startTime:input.startTime,endTime:input.endTime,capacity:input.capacity,status:input.status, className:cls.data()?.name, trainerName:String(trainer.displayName ?? "").trim() || "Trainer", timezone:studio.timezone, startsAt:Timestamp.fromDate(times.start), endsAt:Timestamp.fromDate(times.end), ...extra };
    if (existing) tx.update(ref,{...fields,updatedAt:FieldValue.serverTimestamp()});
    else tx.create(ref,{...fields,confirmedBookingCount:0,createdAt:FieldValue.serverTimestamp()});
  }};
}
