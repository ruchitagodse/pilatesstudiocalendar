import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { FieldValue, type Transaction, type DocumentData } from "firebase-admin/firestore";
import type { Principal } from "./auth/server";
import { getAdminDb } from "./firebase/admin";
import { withFirestoreQuota } from "./firebase/reads";
import { retryClosedOperationTransaction } from "./operation-retry";
import * as schemas from "./validation";
import { z } from "zod";
import { ReservationOperationConflictError, bookingDocumentId } from "./booking-logic";
import { canonicalOperationIntent, isPlatformOperation, LegacyOperationIntentUnverifiableError, OperationIntentConflictError, operationFields, operationRoles, type OperationKind } from "./operation-intent";
import { commercialAssignmentSchema, commercialTemplateInputSchema } from "./commercial-logic";
import { commercialAssignmentFormInput, commercialTemplateFormInput } from "./commercial-presentation";

export function operationReceiptPath(principal: Pick<Principal, "studioId">, operationId: string) {
  const id = createHash("sha256").update(operationId).digest("hex");
  return principal.studioId ? `studios/${principal.studioId}/operationReceipts/${id}` : `platformOperationReceipts/${id}`;
}
export async function parseOperationInput(kind: OperationKind, raw: unknown): Promise<Record<string, unknown>> {
  if (kind === "commercial.template.save") return raw && typeof raw === "object" && !("defaults" in raw) ? commercialTemplateFormInput(raw as Record<string, unknown>) : commercialTemplateInputSchema.parse(raw);
  if (kind === "commercial.studio.assign") return raw && typeof raw === "object" && !("overrides" in raw) ? commercialAssignmentFormInput(raw as Record<string, unknown>) : commercialAssignmentSchema.parse(raw);
  if (kind === "whatsapp.send") {
    const { sendSchema } = await import("./whatsapp/logic");
    const r = raw as Record<string, unknown>;
    return { ...sendSchema.parse({ ...r, requestId: r.operationId }), operationId: r.operationId };
  }
  if (kind === "festival.mutate") {
    const { campaignSchema, normalizeFestivalPhone, idSchema } = await import("./festivals/logic");
    const r = raw as Record<string, unknown>, requestId = schemas.bookingSlotIdSchema.parse(r.operationId);
    const tag = z.enum(["festival.list_created", "festival.recipient_saved", "festival.campaign_saved", "festival.campaign_approve", "festival.campaign_reopen", "festival.campaign_archive", "festival.campaign_clone", "festival.send_requested", "festival.send_cancel", "festival.send_retry", "festival.import_previewed", "festival.creative_uploaded"]).parse(r.operationKind);
    let value: Record<string, unknown>;
    if (tag === "festival.list_created") value = z.object({name:z.string().trim().min(1).max(80)}).parse(r);
    else if (tag === "festival.recipient_saved") value = z.object({name:z.string().trim().min(1).max(120),phone:z.string(),listIds:z.array(idSchema).max(20),active:z.boolean(),optedOut:z.boolean(),consent:z.boolean().default(false)}).parse(r);
    else if (tag === "festival.campaign_saved") value = campaignSchema.parse({...r,requestId});
    else if (tag === "festival.send_requested") value = z.object({campaignId:idSchema,mode:z.enum(["now","schedule","test"]),phone:z.string().optional(),audienceFingerprint:z.string().max(64).optional(),consent:z.literal(true)}).parse(r);
    else if (tag === "festival.import_previewed") value = z.object({listId:idSchema,updateExisting:z.boolean(),fileName:z.string().max(255)}).parse(r);
    else if (tag === "festival.creative_uploaded") value = z.object({path:z.string().min(1).max(500)}).parse(r);
    else value = z.object({id:idSchema}).parse(r);
    if (typeof value.phone === "string" && value.phone) value.phone = normalizeFestivalPhone(value.phone);
    return {...value,operationId:requestId,operationKind:tag};
  }
  const map = {
    "booking.create": schemas.bookingRequestSchema, "booking.cancel": schemas.bookingCancellationSchema,
    "booking.reschedule": schemas.bookingRescheduleSchema, "subscription.assign": schemas.subscriptionAssignmentSchema,
    "subscription.renew": schemas.subscriptionRenewalSchema, "subscription.cancel": schemas.subscriptionCancellationSchema,
    "subscription.pause": schemas.subscriptionPauseSchema, "subscription.resume": schemas.subscriptionResumeSchema,
    "credit.adjust": schemas.creditAdjustmentSchema, "plan.create": schemas.planInputSchema,
    "attendance.mark": schemas.attendanceMarkSchema, "attendance.correct": schemas.attendanceCorrectionSchema,
    "waitlist.join": schemas.waitlistJoinSchema, "waitlist.withdraw": schemas.waitlistWithdrawalSchema,
    "waitlist.remove": schemas.waitlistRemovalSchema, "incident.policy": schemas.incidentPolicySchema,
    "incident.waive": schemas.incidentWaiverSchema, "incident.reverse": schemas.incidentReversalSchema,
    "incident.review": schemas.incidentReviewSchema, "invitation.create": schemas.invitationSchema,
    "invitation.reissue": schemas.invitationReissueSchema, "palette.create": schemas.brandPaletteSchema,
  };
  if (kind === "class.create" || kind === "slot.create" || kind === "slot.update") {
    const schedule = await import("./schedule");
    return (kind === "class.create" ? schedule.classSchema : kind === "slot.create" ? schedule.slotSchema : schedule.slotUpdateSchema).parse(raw);
  }
  return map[kind].parse(raw);
}
async function assertReceiptAccess(tx: Transaction, p: Principal, kind: OperationKind, input?: Record<string, unknown>) {
  const external = kind === "whatsapp.send" || kind === "festival.mutate";
  const forbidden = external ? "Access denied." : kind === "waitlist.remove" ? "FORBIDDEN_WAITLIST" : kind === "attendance.correct" ? "FORBIDDEN_ATTENDANCE_CORRECTION" : kind.startsWith("slot.") || kind.startsWith("class.") ? "FORBIDDEN_SCHEDULE" : "FORBIDDEN_OPERATION";
  if (isPlatformOperation(kind)) {
    if (!p.superAdmin || p.workspace !== "/super-admin" || (await tx.get(getAdminDb().doc(`platformAdmins/${p.uid}`))).data()?.status !== "active") throw new Error("FORBIDDEN_SUPER_ADMIN");
    return;
  }
  if (!p.studioId || !p.roles.some(role => operationRoles(kind).includes(role))) throw new Error(forbidden);
  const [studio, member] = await Promise.all([tx.get(getAdminDb().doc(`studios/${p.studioId}`)), tx.get(getAdminDb().doc(`studios/${p.studioId}/members/${p.uid}`))]);
  if (studio.data()?.status !== "active") throw new Error(external ? "Access denied." : "INACTIVE_STUDIO");
  if (member.data()?.status !== "active") throw new Error(external ? "Access denied." : "MEMBERSHIP_INACTIVE");
  if (!member.data()?.roles?.some((role: string) => operationRoles(kind).includes(role))) throw new Error(forbidden);
  // A receipt must not turn a trainer's former Slot assignment into permanent access.
  if (kind === "attendance.mark" && !member.data()?.roles?.some((role: string) => role === "owner" || role === "staff")) {
    const slot = await tx.get(getAdminDb().doc(`studios/${p.studioId}/slots/${input?.slotId}`));
    if (slot.data()?.trainerUid !== p.uid) throw new Error("FORBIDDEN_ATTENDANCE");
  }
}
export async function issueOperation(p: Principal, kind: OperationKind, raw: Record<string, unknown>) {
  if (!(kind in operationFields)) throw new Error("INVALID_OPERATION_KIND");
  // Never register a caller-chosen old UUID as fresh server issuance.
  const operationId = randomUUID();
  const input = await parseOperationInput(kind, { ...raw, operationId });
  const canonical = canonicalOperationIntent(kind, input);
  const scope = isPlatformOperation(kind) ? { ...p, studioId: null } : p;
  await withFirestoreQuota(() => getAdminDb().runTransaction(async tx => {
    await assertReceiptAccess(tx, scope, kind, input);
    const context = await sourceContext(tx, scope, kind, input);
    tx.create(getAdminDb().doc(operationReceiptPath(scope, operationId)), {
      schemaVersion: 1, operationId, kind, actorUid: p.uid, studioId: scope.studioId,
      status: "issued", canonical, request: Object.fromEntries(JSON.parse(canonical)),
      context, provenance: "new", issuedAt: FieldValue.serverTimestamp(),
    });
  }));
  return operationId;
}
function same(actual: unknown, expected: unknown) { if (actual !== expected) throw new OperationIntentConflictError(); }
async function sourceContext(tx: Transaction, p: Principal, kind: OperationKind, input: Record<string, unknown>) {
  const db = getAdminDb(), root = `studios/${p.studioId}`;
  // Expected revisions are part of immutable intent. Domain code checks live revisions;
  // committed retries return their receipt even after another administrator edits again.
  if (kind === "commercial.template.save") return { planId: input.planId, expectedVersion: input.expectedVersion };
  if (kind === "commercial.studio.assign") return { studioId: input.studioId, planId: input.planId, expectedTemplateVersion: input.expectedTemplateVersion, expectedRevision: input.expectedRevision };
  if (input.bookingId) {
    const b = (await tx.get(db.doc(`${root}/bookings/${input.bookingId}`))).data();
    if (!b) throw new Error("BOOKING_NOT_FOUND");
    if (kind.startsWith("booking.") && b.customerUid !== p.uid) throw new Error("BOOKING_NOT_FOUND");
    if (!b.customerUid || !b.subscriptionId || !b.slotId || !b.reservationLedgerId) throw new Error("BOOKING_INVALID");
    return { customerUid: b.customerUid, subscriptionId: b.subscriptionId, sourceSlotId: b.slotId, reservationLedgerId: b.reservationLedgerId, sourceBookingId: input.bookingId, ...(input.targetSlotId ? { targetSlotId: input.targetSlotId } : {}) };
  }
  if (kind === "booking.create") {
    const member = (await tx.get(db.doc(`${root}/members/${p.uid}`))).data();
    return { customerUid: p.uid, subscriptionId: member?.activeSubscriptionId ?? null, slotId: input.slotId };
  }
  if (input.subscriptionId) {
    const sub = (await tx.get(db.doc(`${root}/subscriptions/${input.subscriptionId}`))).data();
    if (!sub) throw new Error("SUBSCRIPTION_NOT_FOUND");
    return { customerUid: sub.customerUid, subscriptionId: input.subscriptionId, ...(kind === "subscription.resume" ? { pauseOperationId: sub.pauseOperationId ?? null, pauseStartedAt: sub.pauseStartedAt?.toMillis() ?? null } : {}) };
  }
  if (kind.startsWith("waitlist.")) {
    const id = input.entryId ?? `${input.slotId}_${p.uid}`;
    const entry = (await tx.get(db.doc(`${root}/waitlists/${id}`))).data();
    return { entryId: id, customerUid: entry?.customerUid ?? p.uid, slotId: entry?.slotId ?? input.slotId ?? null, entryCycle: entry?.operationId ?? entry?.createdAt?.toMillis() ?? null };
  }
  if (kind === "subscription.assign" || kind === "subscription.renew") {
    const member = (await tx.get(db.doc(`${root}/members/${input.customerUid}`))).data();
    return { customerUid: input.customerUid, subscriptionId: input.operationId, previousSubscriptionId: member?.latestSubscriptionId ?? member?.activeSubscriptionId ?? null };
  }
  if (kind.endsWith(".create")) return { targetId: input.operationId };
  return { ...(input.customerUid ? { customerUid: input.customerUid } : {}), ...(input.slotId ? { slotId: input.slotId } : {}) };
}
type Legacy = { context: DocumentData; result: unknown; evidenceRefs: string[] };
async function verifiedLegacy(tx: Transaction, p: Principal, kind: OperationKind, input: Record<string, unknown>): Promise<Legacy> {
  const db = getAdminDb(), root = `studios/${p.studioId}`, op = String(input.operationId);
  const unverified = () => { throw new LegacyOperationIntentUnverifiableError(); };
  if (kind === "subscription.assign" || kind === "subscription.renew") {
    const path=`${root}/subscriptions/${op}`, data=(await tx.get(db.doc(path))).data();
    if(!data?.customerUid || !data.historicalTerms?.planId || !data.createdBy) return unverified();
    same(data.customerUid,input.customerUid);same(data.historicalTerms.planId,input.planId);same(data.createdBy,p.uid);
    const audits=await tx.get(db.collection(`${root}/auditEvents`).where("targetId","==",op).limit(50));
    const expected=kind==="subscription.renew"?"subscription.renewed":"subscription.created";
    const source=audits.docs.find(doc=>["subscription.renewed","subscription.created"].includes(doc.data().action));
    if(!source)return unverified();same(source.data().action,expected);same(source.data().actorUid,p.uid);
    return {context:{customerUid:data.customerUid,subscriptionId:op},result:null,evidenceRefs:[path,source.ref.path]};
  }
  if(kind==="subscription.cancel"){
    const path=`${root}/subscriptions/${input.subscriptionId}`, data=(await tx.get(db.doc(path))).data();
    if(!data?.customerUid)return unverified();
    if(input.mode!=="immediate")return unverified();
    if(data.cancellationOperationId!==op || data.inactiveReason!=="cancelled_immediate")return unverified();
    same(data.cancelledBy,p.uid);same(data.cancellationReason,input.reason);
    return {context:{customerUid:data.customerUid,subscriptionId:input.subscriptionId},result:null,evidenceRefs:[path]};
  }
  if(kind==="subscription.pause"){
    const path=`${root}/subscriptions/${input.subscriptionId}`, data=(await tx.get(db.doc(path))).data();
    if(data?.pauseOperationId!==op || data.status!=="paused" || !data.currentPauseDays)return unverified();
    const period=data.pausePeriods?.at(-1);if(!period?.actorUid)return unverified();
    same(period.actorUid,p.uid);same(data.currentPauseDays,input.pauseDays);same(period.days,input.pauseDays);
    return {context:{customerUid:data.customerUid,subscriptionId:input.subscriptionId},result:null,evidenceRefs:[path]};
  }
  if(kind.startsWith("waitlist.")){
    const entryId=String(input.entryId??`${input.slotId}_${p.uid}`), path=`${root}/waitlists/${entryId}`, entry=(await tx.get(db.doc(path))).data();
    if(!entry?.slotId || !entry.customerUid || !entry.operationId)return unverified();
    const prefix=kind==="waitlist.join"?"joined":kind==="waitlist.withdraw"?"withdrawn":"removed";
    const ap=`${root}/auditEvents/waitlist-${prefix}-${op}`, audit=(await tx.get(db.doc(ap))).data();
    if(!audit)return unverified();same(audit.actorUid,p.uid);same(audit.targetId,entryId);
    if(kind==="waitlist.join"){same(entry.operationId,op);same(entry.customerUid,p.uid);same(entry.slotId,input.slotId);same(audit.after?.slotId,input.slotId);}
    else {
      if(entry.status!=="withdrawn" || !entry.terminalAt || !audit.createdAt || entry.terminalAt.toMillis()!==audit.createdAt.toMillis())return unverified();
      if(kind==="waitlist.withdraw"){same(entry.customerUid,p.uid);same(entry.slotId,input.slotId);}
      else {same(audit.reason,input.reason);same(entry.terminalReason,input.reason);}
    }
    return {context:{entryId,customerUid:entry.customerUid,slotId:entry.slotId,entryCycle:entry.operationId},result:kind==="waitlist.join"?{id:entryId,idempotent:true}:{idempotent:true},evidenceRefs:[path,ap]};
  }
  if (kind === "invitation.create" || kind === "invitation.reissue") {
    const path = `${root}/invitations/${kind === "invitation.create" ? op : input.invitationId}`;
    const data = (await tx.get(db.doc(path))).data();
    if (!data) return unverified();
    if (kind === "invitation.create") {
      if (!data.email || !data.displayName && data.displayName !== "" || !Array.isArray(data.roles)) return unverified();
      same(data.createdBy, p.uid); same(canonicalOperationIntent(kind,data),canonicalOperationIntent(kind,input));
    } else { if (data.reissueOperationId !== op) return unverified(); same(data.reissuedBy,p.uid); }
    return { context: {targetId:path.split("/").at(-1)}, result:null, evidenceRefs:[path] };
  }
  if (kind.startsWith("incident.")) {
    const prefix = kind === "incident.policy" ? "incident-policy" : kind === "incident.waive" ? "incident-waived" : kind === "incident.reverse" ? "incident-reversed" : "incident-reviewed";
    const path=`${root}/auditEvents/${prefix}-${op}`, data=(await tx.get(db.doc(path))).data();
    if (!data) return unverified();
    same(data.actorUid,p.uid);
    if (kind === "incident.policy") {
      if (!data.request || !data.after) return unverified(); same(data.request.status,input.status);
      return {context:{},result:data.after,evidenceRefs:[path]};
    }
    same(data.targetId,input.incidentId); if (kind !== "incident.review") same(data.reason,input.reason);
    return {context:{},result:{idempotent:true},evidenceRefs:[path]};
  }
  if (kind === "booking.create") {
    const path = `${root}/bookings/${bookingDocumentId(String(input.slotId), p.uid, op)}`;
    const b = (await tx.get(db.doc(path))).data();
    if (!b || !b.operationId || !b.customerUid || !b.slotId || !b.subscriptionId || !b.reservationLedgerId) return unverified();
    same(b.operationId, op); same(b.customerUid, p.uid); same(b.slotId, input.slotId);
    same(b.reservationLedgerId, `reservation-${op}`);
    const ledgerPath = `${root}/subscriptions/${b.subscriptionId}/ledger/${b.reservationLedgerId}`;
    const [ledger, sub] = await Promise.all([tx.get(db.doc(ledgerPath)), tx.get(db.doc(`${root}/subscriptions/${b.subscriptionId}`))]);
    const l = ledger.data();
    if (!l || !l.action || l.amount === undefined || !l.referenceId || !l.slotId || !l.actorUid || !sub.data()?.customerUid) return unverified();
    same(sub.data()?.customerUid, p.uid); same(l.action, "reservation"); same(l.amount, -1); same(l.referenceId, path.split("/").at(-1)); same(l.slotId, input.slotId); same(l.actorUid, p.uid);
    return { context: { customerUid: p.uid, subscriptionId: b.subscriptionId, slotId: b.slotId, reservationLedgerId: b.reservationLedgerId }, result: { bookingId: path.split("/").at(-1), idempotent: true }, evidenceRefs: [path, ledgerPath] };
  }
  if (kind === "credit.adjust") {
    const context = await sourceContext(tx, p, kind, input);
    const path = `${root}/subscriptions/${input.subscriptionId}/ledger/adjustment-${op}`;
    const l = (await tx.get(db.doc(path))).data();
    if (!l) return unverified();
    same(l.action, "manual_adjustment"); same(l.referenceId, input.subscriptionId); same(l.actorUid, p.uid); same(l.amount, input.amount); same(l.reason, input.reason);
    return { context, result: null, evidenceRefs: [path] };
  }
  if (kind === "booking.cancel" || kind === "booking.reschedule" || kind === "attendance.mark" || kind === "attendance.correct") {
    const context = await sourceContext(tx, p, kind, input);
    const path = `${root}/bookings/${input.bookingId}`, b = (await tx.get(db.doc(path))).data()!;
    if (kind.startsWith("booking.")) same(b.customerUid, p.uid);
    if (kind === "booking.cancel") {
      if (b.cancellationOperationId !== op || !["cancelled-free", "cancelled-late"].includes(b.status)) return unverified();
      const cancellationKind = b.status === "cancelled-free" ? "free" : "late";
      // Older records need not duplicate the kind already proven by terminal
      // status. Never reclassify using today's cutoff or trust contradictory data.
      if (b.cancellationKind !== undefined) {
        if (!["free", "late"].includes(b.cancellationKind)) return unverified();
        same(b.cancellationKind, cancellationKind);
      }
      if (!["released", "expired", "consumed"].includes(b.creditOutcome)) return unverified();
      if (cancellationKind === "late") same(b.creditOutcome, "consumed");
      else if (b.creditOutcome === "consumed") throw new OperationIntentConflictError();
      const lp = `${root}/subscriptions/${b.subscriptionId}/ledger/cancellation-${op}`, l = (await tx.get(db.doc(lp))).data();
      if (!l || !l.referenceId || !l.slotId || !l.actorUid || !l.action || l.amount === undefined) return unverified();
      same(l.referenceId, input.bookingId); same(l.slotId, b.slotId); same(l.actorUid, p.uid);
      same(l.action, b.creditOutcome === "released" ? "release" : b.creditOutcome === "expired" ? "expiry" : "consumption");
      same(l.amount, b.creditOutcome === "released" ? 1 : 0);
      return { context, result: { bookingId: input.bookingId, kind: cancellationKind, creditOutcome: b.creditOutcome, idempotent: true }, evidenceRefs: [path, lp] };
    }
    if (kind === "booking.reschedule") {
      if (b.rescheduleOperationId !== op || !b.rescheduledToBookingId) return unverified();
      const tp = `${root}/bookings/${b.rescheduledToBookingId}`, target = (await tx.get(db.doc(tp))).data();
      if (!target) return unverified();
      same(target.slotId, input.targetSlotId); same(target.rescheduledFromBookingId, input.bookingId); same(target.customerUid, p.uid); same(target.subscriptionId, b.subscriptionId); same(target.reservationLedgerId, b.reservationLedgerId);
      return { context, result: { bookingId: b.rescheduledToBookingId, idempotent: true }, evidenceRefs: [path, tp] };
    }
    same(b.slotId, input.slotId);
    const ap = `${root}/auditEvents/${kind === "attendance.mark" ? "attendance" : "attendance-correction"}-${op}`;
    const a = (await tx.get(db.doc(ap))).data();
    if (!a) return unverified();
    same(a.actorUid, p.uid); same(a.targetId, input.bookingId); same(a.after?.slotId, input.slotId); same(a.after?.outcome, input.outcome);
    if (kind === "attendance.correct") same(a.reason, input.reason);
    return { context, result: { bookingId: input.bookingId, outcome: input.outcome, idempotent: true }, evidenceRefs: [ap, path] };
  }
  return unverified();
}
/** Secret-returning callers must replay before any account lookup or token rotation. */
export async function replayInvitation(p: Principal, kind: "invitation.create" | "invitation.reissue", input: Record<string, unknown>) {
  return withFirestoreQuota(() => getAdminDb().runTransaction(async tx => {
    await assertReceiptAccess(tx,p,kind);
    const ref=getAdminDb().doc(operationReceiptPath(p,String(input.operationId))), snapshot=await tx.get(ref), r=snapshot.data();
    const canonical=canonicalOperationIntent(kind,input);
    if (r) {
      same(r.schemaVersion,1);same(r.operationId,input.operationId);
      same(r.actorUid,p.uid);same(r.studioId,p.studioId);same(r.kind,kind);same(r.canonical,canonical);
      if (!["issued","committed"].includes(r.status)) throw new OperationIntentConflictError();
      return r.status === "committed";
    }
    const old=await verifiedLegacy(tx,p,kind,input);
    tx.create(ref,{schemaVersion:1,operationId:input.operationId,studioId:p.studioId,kind,actorUid:p.uid,canonical,request:Object.fromEntries(JSON.parse(canonical)),context:old.context,result:null,provenance:"verified_legacy",evidenceRefs:old.evidenceRefs,status:"committed",committedAt:FieldValue.serverTimestamp()});
    return true;
  }));
}
/** Receipt binding only: existing accounting callbacks and source guards are retained. */
export function operationTransactions(p: Principal, kind: OperationKind, input: Record<string, unknown>, options: { onReplay?: (receipt: DocumentData) => void; replayValue?: unknown } = {}) {
  return { async runTransaction<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
    const scope = isPlatformOperation(kind) ? { ...p, studioId: null } : p;
    const committed = await withFirestoreQuota(() => retryClosedOperationTransaction(() => getAdminDb().runTransaction<{ result: T; replay?: DocumentData }>(async tx => {
      const ref = getAdminDb().doc(operationReceiptPath(scope, String(input.operationId)));
      const [snapshot] = await Promise.all([tx.get(ref), assertReceiptAccess(tx, scope, kind, input)]);
      const r = snapshot.data(), canonical = canonicalOperationIntent(kind, input);
      if (!r) {
        const old = await verifiedLegacy(tx, p, kind, input);
        tx.create(ref, { schemaVersion: 1, operationId: input.operationId, studioId: scope.studioId, kind, actorUid: p.uid, canonical, request: Object.fromEntries(JSON.parse(canonical)), context: old.context, result: old.result, provenance: "verified_legacy", evidenceRefs: old.evidenceRefs, status: "committed", committedAt: FieldValue.serverTimestamp() });
        return { result: old.result === null ? undefined as T : old.result as T, replay: old };
      }
      if (kind === "booking.create" && r.kind === kind && r.actorUid === p.uid && r.canonical !== canonical) throw new ReservationOperationConflictError();
      same(r.schemaVersion, 1); same(r.operationId, input.operationId); same(r.studioId, scope.studioId); same(r.actorUid, p.uid); same(r.kind, kind); same(r.canonical, canonical);
      if (r.status === "committed") {
        const result = "replayValue" in options ? options.replayValue as T : r.result === null ? undefined as T : typeof r.result === "object" ? { ...r.result, ...("idempotent" in r.result ? { idempotent: true } : {}) } as T : r.result as T;
        return { result, replay: r };
      }
      same(r.status, "issued");
      const context = await sourceContext(tx, p, kind, input);
      // Flat, explicit context records only; compare by sorted field names.
      const contextKey = (value: DocumentData) => JSON.stringify(Object.keys(value).sort().map(key => [key, value[key]]));
      const contextMatches = contextKey(r.context ?? {}) === contextKey(context);
      const provisioning = kind === "subscription.assign" || kind === "subscription.renew";
      if (!contextMatches && !provisioning) throw new OperationIntentConflictError();
      const result = await work(tx);
      // Preserve R-01's ineligible-renewal error precedence. Provisioning contains
      // only transactional staging: if eligibility passed for a different term,
      // abort ALL staged expiry/allocation writes before the transaction commits.
      if (!contextMatches) throw new OperationIntentConflictError();
      tx.update(ref, { status: "committed", context, result: result === undefined ? null : result, committedAt: FieldValue.serverTimestamp() });
      return { result };
    })));
    // SDK callbacks may be retried or rolled back. Process-side hooks run only
    // for the successful transaction outcome, never for an abandoned attempt.
    if (committed.replay) options.onReplay?.(committed.replay);
    if (scope.studioId && ["booking.create", "booking.cancel", "booking.reschedule", "subscription.assign", "subscription.renew", "subscription.pause", "subscription.resume"].includes(kind)) {
      try { const { kickWhatsAppEvents } = await import("./whatsapp/dispatch"); kickWhatsAppEvents(scope.studioId); }
      catch { /* A committed business operation never depends on notification dispatch. */ }
    }
    return committed.result;
  } };
}

/** A promotion identity is derived from trusted queue state, not a client UUID. */
export async function promotionReceipt(tx: Transaction, studioId: string, operationId: string, context: Record<string,string>) {
  const ref=getAdminDb().doc(operationReceiptPath({studioId},operationId)), r=(await tx.get(ref)).data();
  const canonical=JSON.stringify(["entryId","cycle","customerUid","slotId","subscriptionId"].map(key=>[key,context[key]]));
  if(r){same(r.schemaVersion,1);same(r.operationId,operationId);same(r.studioId,studioId);same(r.actorUid,"system:waitlist");same(r.kind,"waitlist.promote");same(r.status,"committed");same(r.canonical,canonical);return null;}
  return (bookingId:string)=>tx.create(ref,{schemaVersion:1,operationId,studioId,kind:"waitlist.promote",actorUid:"system:waitlist",canonical,request:context,context,result:{bookingId},status:"committed",provenance:"new",committedAt:FieldValue.serverTimestamp()});
}
