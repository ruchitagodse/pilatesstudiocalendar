import { materializeFixedDate } from "./fixed-materialization";
import { wakeFixedConfiguration, wakeFixedStudio, wakeFixedCustomer, stageFixedHistory } from "./fixed-booking-links";
import { effectiveFixedVersion } from "./fixed-versions";
export { effectiveFixedVersion } from "./fixed-versions";
import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { FieldValue, type Transaction, type DocumentData, type DocumentSnapshot } from "firebase-admin/firestore";
import { z } from "zod";
import type { Principal } from "./auth/server";
import { getAdminDb } from "./firebase/admin";
import { readStudioActor } from "./transaction-authority";
import { withFirestoreQuota, readQuery, readDocument } from "./firebase/reads";
import { retryClosedOperationTransaction } from "./operation-retry";
import { operationReceiptPath } from "./operation-receipts";
import { OperationIntentConflictError, LegacyOperationIntentUnverifiableError } from "./operation-intent";
import { fixedDocumentId, fixedScheduleSchema, fixedSeriesSchema, fixedSlotId, assertFixedIdentity, fixedOccurrenceSchema } from "./fixed-schedule-contracts";
import { fixedSetupSchemas, fixedSetupCanonical, parseFixedSetup, type FixedSetupKind } from "./fixed-setup-schema";
import { reviewedLocalInstant, shiftLocalDate, studioDate } from "./fixed-setup-time";
import { prepareSlotPlacement } from "./schedule";

function db() { return getAdminDb(); }
function roles(kind: FixedSetupKind) { return kind === "fixed.request" ? ["customer"] : ["fixed.state","fixed.request.state","fixed.skip"].includes(kind) ? ["owner","staff","customer"] : ["owner","staff"]; }
function audit(tx:Transaction,studioId:string,actorUid:string,action:string,targetId:string,detail:DocumentData={}) { tx.create(db().doc(`studios/${studioId}/auditEvents/${randomUUID()}`),{action,actorUid,targetId,...detail,createdAt:FieldValue.serverTimestamp(),result:"success"}); }
function work(kind:"allocation"|"materialization", generation:number) { return {kind,state:"pending",generation,attempts:0,dueAtMs:Date.now(),leaseToken:null,leaseExpiresAtMs:null,cursor:null}; }
function versionKey(date:string, revision:number) { return `${date}_${String(revision).padStart(16,"0")}`; }
function stale(actual:number, expected:number) { if(actual!==expected) throw new Error("FIXED_REVISION_CHANGED"); }
function eligibleSub(sub:DocumentSnapshot,uid:string) { const d=sub.data(),end=d?.effectiveEndsAt??d?.endsAt; if(!sub.exists||d?.customerUid!==uid||d?.status!=="active"||typeof end?.toMillis!=="function"||end.toMillis()<=Date.now()) throw new Error("NO_ACTIVE_SUBSCRIPTION"); }

/** Six setup operations use the EXISTING receipt namespace and v1 lifecycle, with explicit new-kind tuples. */
export async function issueFixedSetup(principal:Principal,kind:FixedSetupKind,raw:unknown) {
  const input=parseFixedSetup(kind,raw),operationId=randomUUID();
  await withFirestoreQuota(()=>retryClosedOperationTransaction(()=>db().runTransaction(async tx=>{
    const a=await readStudioActor(tx,principal,roles(kind),"FORBIDDEN_FIXED_SETUP");
    tx.create(db().doc(operationReceiptPath(principal,operationId)),{schemaVersion:1,operationId,studioId:a.studioId,actorUid:principal.uid,kind,canonical:fixedSetupCanonical(kind,input),request:input,context:{},status:"issued",provenance:"new",issuedAt:FieldValue.serverTimestamp()});
  })));
  return operationId;
}
async function mutate<T>(p:Principal,kind:FixedSetupKind,input:Record<string,unknown>,operationId:string,callback:(tx:Transaction,a:Awaited<ReturnType<typeof readStudioActor>>)=>Promise<T>) {
  z.string().uuid().parse(operationId);
  return withFirestoreQuota(()=>retryClosedOperationTransaction(()=>db().runTransaction(async tx=>{
    const a=await readStudioActor(tx,p,roles(kind),"FORBIDDEN_FIXED_SETUP"),ref=db().doc(operationReceiptPath(p,operationId)),r=(await tx.get(ref)).data();
    if(!r) throw new LegacyOperationIntentUnverifiableError();
    if(r.schemaVersion!==1||r.operationId!==operationId||r.studioId!==a.studioId||r.actorUid!==p.uid||r.kind!==kind||r.canonical!==fixedSetupCanonical(kind,input)||!["issued","committed"].includes(r.status)) throw new OperationIntentConflictError();
    if(r.status==="committed") return r.result as T;
    const result=await callback(tx,a);
    tx.update(ref,{status:"committed",result,committedAt:FieldValue.serverTimestamp()});return result;
  })));
}
async function selectedSeries(tx:Transaction,root:string,ids:string[],date:string) {
  for(const id of ids) {
    const ref=db().doc(`${root}/slotSeries/${id}`),head=await tx.get(ref),v=await effectiveFixedVersion(tx,ref,date);
    if(!head.exists||!v||v.status!=="active"||(v.endsOn&&v.endsOn<date)) throw new Error("SERIES_UNAVAILABLE");
  }
}
export async function saveFixedSeries(p:Principal,raw:unknown,operationId:string) {
  const i=fixedSetupSchemas["fixed.series.save"].parse(raw);
  return mutate(p,"fixed.series.save",i,operationId,async(tx,a)=>{
    const ref=db().doc(`studios/${a.studioId}/slotSeries/${i.seriesId??operationId}`),old=await tx.get(ref),n=Number(old.data()?.revision??0)+1,today=studioDate(new Date(),String(a.studio.data()?.timezone));
    stale(n-1,i.expectedRevision);
    if(i.effectiveFrom<today||old.exists&&i.effectiveFrom<=today) throw new Error("FUTURE_EFFECTIVE_DATE_REQUIRED");
    const [cls,trainer]=await Promise.all([tx.get(db().doc(`studios/${a.studioId}/classes/${i.classId}`)),tx.get(db().doc(`studios/${a.studioId}/members/${i.trainerUid}`))]);
    if(!cls.exists||cls.data()?.status!=="active"||trainer.data()?.status!=="active"||!trainer.data()?.roles?.includes("trainer")) throw new Error("SERIES_UNAVAILABLE");
    const value=fixedSeriesSchema.parse({schemaVersion:1,studioId:a.studioId,classId:i.classId,trainerUid:i.trainerUid,status:i.status,revision:n,weekday:i.weekday,startTime:i.startTime,endTime:i.endTime,timezone:a.studio.data()?.timezone,capacity:i.capacity,startsOn:i.effectiveFrom,endsOn:i.endsOn});
    const version={...value,className:String(cls.data()?.name??"Class"),trainerName:String(trainer.data()?.displayName??"Trainer"),effectiveKey:versionKey(i.effectiveFrom,n),approvedBy:p.uid,approvedAtMs:Date.now()};
    tx.create(ref.collection("revisions").doc(version.effectiveKey),version);
    tx.set(ref,{...(old.exists?old.data():version),revision:n,latestEffectiveFrom:i.effectiveFrom,work:work("materialization",Number(old.data()?.work?.generation??0)+1),updatedAt:FieldValue.serverTimestamp()});
    wakeFixedStudio(tx,a.studioId);
    audit(tx,a.studioId,p.uid,"fixed.series_approved",ref.id,{after:version});return {id:ref.id,revision:n};
  });
}
export async function requestFixedChange(p:Principal,raw:unknown,operationId:string) {
  const i=fixedSetupSchemas["fixed.request"].parse(raw);
  return mutate(p,"fixed.request",i,operationId,async(tx,a)=>{
    const root=`studios/${a.studioId}`,ref=db().doc(`${root}/fixedSchedules/${p.uid}`),old=await tx.get(ref);stale(Number(old.data()?.revision??0),i.expectedRevision);
    if(i.startsOn<studioDate(new Date(),String(a.studio.data()?.timezone))||i.endsOn&&i.endsOn<i.startsOn) throw new Error("INVALID_EFFECTIVE_DATES");
    await selectedSeries(tx,root,i.seriesIds,i.startsOn);
    const req={customerUid:p.uid,baseRevision:i.expectedRevision,seriesIds:i.seriesIds,startsOn:i.startsOn,endsOn:i.endsOn,status:"pending",createdAt:FieldValue.serverTimestamp()};
    tx.create(ref.collection("requests").doc(operationId),req);
    if(!old.exists) tx.create(ref,fixedScheduleSchema.parse({schemaVersion:1,studioId:a.studioId,customerUid:p.uid,status:"pending",revision:0,approval:null,boundSubscriptionId:null,selections:i.seriesIds.map(seriesId=>({seriesId})),startsOn:i.startsOn,endsOn:i.endsOn}));
    audit(tx,a.studioId,p.uid,"fixed.change_requested",operationId);return {id:operationId};
  });
}
export async function approveFixedSchedule(p:Principal,raw:unknown,operationId:string) {
  const i=fixedSetupSchemas["fixed.schedule.approve"].parse(raw);
  return mutate(p,"fixed.schedule.approve",i,operationId,async(tx,a)=>{
    const root=`studios/${a.studioId}`,ref=db().doc(`${root}/fixedSchedules/${i.customerUid}`),old=await tx.get(ref),n=Number(old.data()?.revision??0)+1;
    stale(n-1,i.expectedRevision);
    const today=studioDate(new Date(),String(a.studio.data()?.timezone));
    if(i.effectiveFrom<today||old.data()?.approval&&i.effectiveFrom<=today) throw new Error("FUTURE_EFFECTIVE_DATE_REQUIRED");
    const [member,sub,req]=await Promise.all([tx.get(db().doc(`${root}/members/${i.customerUid}`)),tx.get(db().doc(`${root}/subscriptions/${i.boundSubscriptionId}`)),i.requestId?tx.get(ref.collection("requests").doc(i.requestId)):Promise.resolve(null)]);
    if(member.data()?.status!=="active"||!member.data()?.roles?.includes("customer")) throw new Error("CUSTOMER_NOT_ELIGIBLE");eligibleSub(sub,i.customerUid);
    if(req&&(!req.exists||req.data()?.status!=="pending"||req.data()?.customerUid!==i.customerUid||req.data()?.baseRevision!==i.expectedRevision||JSON.stringify(req.data()?.seriesIds)!==JSON.stringify(i.seriesIds))) throw new Error("FIXED_REQUEST_CHANGED");
    await selectedSeries(tx,root,i.seriesIds,i.effectiveFrom);
    const value=fixedScheduleSchema.parse({schemaVersion:1,studioId:a.studioId,customerUid:i.customerUid,status:"active",revision:n,approval:{actorUid:p.uid,approvedAtMs:Date.now()},boundSubscriptionId:i.boundSubscriptionId,selections:i.seriesIds.map(seriesId=>({seriesId})),startsOn:i.effectiveFrom,endsOn:i.endsOn});
    const version={...value,effectiveKey:versionKey(i.effectiveFrom,n)};
    tx.create(ref.collection("revisions").doc(version.effectiveKey),version);
    tx.set(ref,{...(old.data()?.approval?old.data():value),status:old.data()?.status==="paused"?"paused":"active",activationStartsOn:!old.data()?.approval||["cancelled","expired"].includes(old.data()?.status)?i.effectiveFrom:old.data()?.activationStartsOn??old.data()?.startsOn,revision:n,latestEffectiveFrom:i.effectiveFrom,work:work("allocation",Number(old.data()?.work?.generation??0)+1),updatedAt:FieldValue.serverTimestamp()});
    if(req) tx.update(req.ref,{status:"approved",approvedRevision:n,approvedBy:p.uid,approvedAt:FieldValue.serverTimestamp()});
    audit(tx,a.studioId,p.uid,"fixed.schedule_approved",i.customerUid,{after:version});return {id:i.customerUid,revision:n};
  });
}
export async function changeFixedState(p:Principal,raw:unknown,operationId:string) {
  const i=fixedSetupSchemas["fixed.state"].parse(raw);
  return mutate(p,"fixed.state",i,operationId,async(tx,a)=>{
    if(!a.roles.some(r=>r==="owner"||r==="staff")&&p.uid!==i.customerUid) throw new Error("FORBIDDEN_FIXED_SETUP");
    const ref=db().doc(`studios/${a.studioId}/fixedSchedules/${i.customerUid}`),old=await tx.get(ref);if(!old.exists) throw new Error("FIXED_SCHEDULE_NOT_FOUND");
    const data=old.data()!;stale(data.revision,i.expectedRevision);
    if(i.status==="active"&&data.status!=="paused"||i.status==="paused"&&data.status!=="active"||i.status==="cancelled"&&!["pending","active","paused"].includes(data.status)) throw new Error("FIXED_STATE_TRANSITION_INVALID");
    if(i.status==="active") {
      const today=studioDate(new Date(),String(a.studio.data()?.timezone)),date=data.activationStartsOn&&data.activationStartsOn>today?data.activationStartsOn:today;
      const v=await effectiveFixedVersion(tx,ref,date);if(!v||v.endsOn&&v.endsOn<today) throw new Error("FIXED_SCHEDULE_EXPIRED");
      const [sub,member]=await Promise.all([tx.get(db().doc(`studios/${a.studioId}/subscriptions/${v.boundSubscriptionId}`)),tx.get(db().doc(`studios/${a.studioId}/members/${i.customerUid}`))]);
      if(member.data()?.status!=="active"||!member.data()?.roles?.includes("customer"))throw new Error("CUSTOMER_NOT_ELIGIBLE");eligibleSub(sub,i.customerUid);
    }
    if(i.status!=="active")tx.update(ref,{offerClosureRevision:FieldValue.increment(1)});
    tx.update(ref,{status:i.status,revision:data.revision+1,work:work("allocation",Number(data.work?.generation??0)+1),updatedAt:FieldValue.serverTimestamp()});
    audit(tx,a.studioId,p.uid,"fixed.schedule_state_changed",i.customerUid,{after:{status:i.status}});return {id:i.customerUid,revision:data.revision+1};
  });
}

export function datedSlotFingerprint(d:DocumentData) { return createHash("sha256").update(JSON.stringify([d.classId,d.trainerUid,d.localDate,d.startTime,d.endTime,d.capacity,d.status,d.confirmedBookingCount??0])).digest("hex"); }
export async function changeFixedRequest(p:Principal,raw:unknown,operationId:string) {
  const i=fixedSetupSchemas["fixed.request.state"].parse(raw);
  return mutate(p,"fixed.request.state",i,operationId,async(tx,a)=>{
    const operator=a.roles.some(r=>r==="owner"||r==="staff");
    if(i.status==="rejected"&&!operator||i.status==="withdrawn"&&p.uid!==i.customerUid)throw new Error("FORBIDDEN_FIXED_SETUP");
    const ref=db().doc(`studios/${a.studioId}/fixedSchedules/${i.customerUid}/requests/${i.requestId}`),req=await tx.get(ref);
    if(req.data()?.status!=="pending"||req.data()?.customerUid!==i.customerUid)throw new Error("FIXED_REQUEST_CHANGED");
    tx.update(ref,{status:i.status,reviewedBy:p.uid,reviewedAt:FieldValue.serverTimestamp()});audit(tx,a.studioId,p.uid,"fixed.request_reviewed",i.requestId,{after:{status:i.status}});return {id:i.requestId};
  });
}
async function queueFor(tx:Transaction,root:string,slotId:string) { const q=await tx.get(db().collection(`${root}/waitlists`).where("slotId","==",slotId).where("status","==","active").limit(101));if(q.size>100)throw new Error("IMPACT_TOO_LARGE");return q; }
function closeQueue(tx:Transaction,queue:FirebaseFirestore.QuerySnapshot) { for(const entry of queue.docs) tx.update(entry.ref,{status:"ineligible",terminalReason:"slot_cancelled",terminalAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()}); }
async function exceptionImpact(tx:Transaction,studioId:string,i:{localDate:string;scope:string;scopeId:string|null}) {
  const slots=await tx.get(db().collection(`studios/${studioId}/slots`).where("localDate","==",i.localDate).limit(101));if(slots.size>100)throw new Error("IMPACT_TOO_LARGE");
  const affected=slots.docs.filter(s=>s.data().status==="published"&&(i.scope==="studio"||i.scope==="series"&&(s.data().fixedIdentity??s.data().fixedSeriesOrigin)?.seriesId===i.scopeId||i.scope==="trainer"&&s.data().trainerUid===i.scopeId));
  const fingerprint=createHash("sha256").update(JSON.stringify([studioId,i.localDate,i.scope,i.scopeId,affected.map(s=>[s.id,datedSlotFingerprint(s.data())]).sort(([a],[b])=>a.localeCompare(b))])).digest("hex");return {affected,fingerprint};
}
export async function previewFixedException(p:Principal,raw:unknown) {
  const i=z.object({localDate:z.iso.date(),scope:z.enum(["studio","series","trainer"]),scopeId:z.string().nullable()}).parse(raw);
  return withFirestoreQuota(()=>db().runTransaction(async tx=>{const a=await readStudioActor(tx,p,["owner","staff"],"FORBIDDEN_FIXED_SETUP"),impact=await exceptionImpact(tx,a.studioId,i);return {...i,fingerprint:impact.fingerprint,slots:impact.affected.map(s=>({id:s.id,className:String(s.data().className??"Class"),startTime:String(s.data().startTime??""),booked:Number(s.data().confirmedBookingCount??0)}))};}));
}
export async function recordFixedException(p:Principal,raw:unknown,operationId:string) {
  const i=fixedSetupSchemas["fixed.exception"].parse(raw);
  return mutate(p,"fixed.exception",i,operationId,async(tx,a)=>{
    if(i.localDate<studioDate(new Date(),String(a.studio.data()?.timezone))||i.scope!=="studio"&&!i.scopeId) throw new Error("INVALID_EXCEPTION");
    if(i.scope!=="studio") {
      const target=await tx.get(db().doc(`studios/${a.studioId}/${i.scope==="series"?"slotSeries":"members"}/${i.scopeId}`));
      if(!target.exists||i.scope==="trainer"&&!target.data()?.roles?.includes("trainer"))throw new Error("INVALID_EXCEPTION");
    }
    const root=`studios/${a.studioId}`,{affected,fingerprint}=await exceptionImpact(tx,a.studioId,i);
    if(fingerprint!==i.fingerprint)throw new Error("FIXED_REVISION_CHANGED");
    if(affected.some(s=>Number(s.data().confirmedBookingCount??0)>0||s.data().startsAt.toMillis()<=Date.now())) throw new Error("BOOKED_CHANGE_REQUIRES_RECONCILIATION");
    const queues:FirebaseFirestore.QuerySnapshot[]=[];let queueEntries=0;
    for(const s of affected){const queue=await queueFor(tx,root,s.id);queueEntries+=queue.size;if(queueEntries>100)throw new Error("IMPACT_TOO_LARGE");queues.push(queue);}
    // Placement and exception creation share Studio revision, including empty Slot ranges.
    tx.update(a.studio.ref,{fixedExceptionRevision:FieldValue.increment(1)});
    tx.create(db().doc(`${root}/scheduleExceptions/${operationId}`),{...i,studioId:a.studioId,createdBy:p.uid,createdAt:FieldValue.serverTimestamp()});
    for(let n=0;n<affected.length;n++){tx.update(affected[n].ref,{status:"cancelled",cancelledBy:p.uid,cancelledAt:FieldValue.serverTimestamp(),fixedExceptionId:operationId});closeQueue(tx,queues[n]);}
    wakeFixedConfiguration(tx,a.studioId);
    audit(tx,a.studioId,p.uid,"fixed.exception_recorded",operationId,{after:{...i,affectedSlotIds:affected.map(s=>s.id)}});return {id:operationId,cancelled:affected.length};
  });
}
export async function changeDatedFixedSlot(p:Principal,raw:unknown,operationId:string) {
  const i=fixedSetupSchemas["fixed.dated"].parse(raw);
  return mutate(p,"fixed.dated",i,operationId,async(tx,a)=>{
    const root=`studios/${a.studioId}`,ref=db().doc(`${root}/slots/${i.slotId}`),slot=await tx.get(ref),d=slot.data();
    if(!d?.fixedIdentity) throw new Error("MATERIALIZED_SLOT_REQUIRED");
    assertFixedIdentity({schemaVersion:1,studioId:a.studioId,seriesId:d.fixedIdentity.seriesId,localDate:d.fixedIdentity.localDate},d.fixedIdentity);
    if(fixedSlotId(d.fixedIdentity)!==ref.id)throw new Error("FIXED_SCHEDULE_CONFLICT");
    if(datedSlotFingerprint(d)!==i.fingerprint) throw new Error("FIXED_REVISION_CHANGED");
    if(Number(d.confirmedBookingCount??0)>0||d.startsAt.toMillis()<=Date.now()||["cancelled","completed"].includes(d.status)) throw new Error("BOOKED_CHANGE_REQUIRES_RECONCILIATION");
    const queue=await queueFor(tx,root,i.slotId);
    if(i.mode==="update"&&!queue.empty) throw new Error("WAITLIST_REVIEW_REQUIRED");
    const placement=i.mode==="update"?await prepareSlotPlacement(tx,a.studioId,a.studio.data()!,{classId:d.classId,trainerUid:i.trainerUid,localDate:i.localDate,startTime:i.startTime,endTime:i.endTime,capacity:i.capacity,status:d.status},slot,{start:reviewedLocalInstant(i.localDate,i.startTime,String(a.studio.data()?.timezone)),end:reviewedLocalInstant(i.localDate,i.endTime,String(a.studio.data()?.timezone))}):null;
    if(placement) placement.stage(ref,{updatedBy:p.uid,fixedAmendmentOperationId:operationId});else{tx.update(ref,{status:"cancelled",cancelledBy:p.uid,cancelledAt:FieldValue.serverTimestamp()});closeQueue(tx,queue);}
    wakeFixedStudio(tx,a.studioId);
    audit(tx,a.studioId,p.uid,"fixed.dated_change_confirmed",i.slotId,{before:{fingerprint:i.fingerprint},after:{...i}});return {id:i.slotId};
  });
}

/** Explicit Staff run only; no scheduler/worker route, financial effects or generation enablement. */
export async function materializeFixedSeries(p:Principal,seriesId:string) {
  fixedDocumentId.parse(seriesId);
  const runNow=new Date();let created=0,existing=0,review=0,skipped=0;
  for(let offset=0;offset<=28;offset++) {
    const result=await withFirestoreQuota(()=>retryClosedOperationTransaction(()=>db().runTransaction(async tx=>{
      const a=await readStudioActor(tx,p,["owner","staff"],"FORBIDDEN_FIXED_SETUP"),date=shiftLocalDate(studioDate(runNow,String(a.studio.data()?.timezone)),offset);
      return materializeFixedDate(tx,{studioId:a.studioId,studio:a.studio,seriesId,date,runNow,fence:()=>{},actorUid:p.uid});
    })));
    if(result==="created")created++;else if(result==="existing")existing++;else if(result==="review")review++;else skipped++;
  }
  return {created,existing,review,skipped};
}

export async function skipFixedOccurrence(p:Principal,raw:unknown,operationId:string) {
  const i=fixedSetupSchemas["fixed.skip"].parse(raw);
  return mutate(p,"fixed.skip",i,operationId,async(tx,a)=>{
    if(!a.roles.some(r=>r==="owner"||r==="staff")&&p.uid!==i.customerUid)throw new Error("FORBIDDEN_FIXED_SETUP");
    const root=`studios/${a.studioId}`,ref=db().doc(`${root}/fixedOccurrences/${i.occurrenceId}`),row=await tx.get(ref),owner=await tx.get(db().doc(`${root}/fixedSchedules/${i.customerUid}`));
    const value=fixedOccurrenceSchema.parse(row.data());if(value.identity.studioId!==a.studioId||value.identity.customerUid!==i.customerUid||value.originalStartsAtMs<=Date.now())throw new Error("FIXED_ATTRIBUTION_INVALID");
    const booked=await tx.get(db().collection(`${root}/bookings`).where("customerUid","==",i.customerUid).where("slotId","==",value.originalSlotId).where("status","==","confirmed").limit(1));
    if(!booked.empty||value.fulfillment.bookingId)throw new Error("BOOKING_REQUIRES_CANCELLATION");
    tx.set(ref,{...value,generation:{disposition:"blocked",originalBlocked:true,reason:"customer_skipped"},offer:value.offer.status==="open"?{...value.offer,status:"closed"}:value.offer});
    stageFixedHistory(tx,ref,"fixed.skipped","none",operationId);wakeFixedCustomer(tx,owner);audit(tx,a.studioId,p.uid,"fixed.occurrence_skipped",ref.id);return {id:ref.id};
  });
}
export const fixedSetupServices={"fixed.series.save":saveFixedSeries,"fixed.schedule.approve":approveFixedSchedule,"fixed.request":requestFixedChange,"fixed.state":changeFixedState,"fixed.request.state":changeFixedRequest,"fixed.skip":skipFixedOccurrence,"fixed.exception":recordFixedException,"fixed.dated":changeDatedFixedSlot};
async function customerChoice(root:string,member:DocumentSnapshot) {
  const id=member.data()?.activeSubscriptionId;
  const sub=typeof id==="string"&&!id.includes("/")?await readDocument(`${root}/subscriptions/${id}`):null;
  const d=sub?.data(),ends=d?.effectiveEndsAt??d?.endsAt;
  const eligible=member.data()?.status==="active"&&d?.customerUid===member.id&&d?.status==="active"&&typeof ends?.toMillis==="function"&&ends.toMillis()>Date.now();
  return {customerUid:member.id,customerName:String(member.data()?.displayName??"Customer"),subscriptionId:eligible?id:null,subscriptionName:eligible?String(d?.historicalTerms?.planName??"Active membership"):"No eligible membership"};
}
export async function fixedCustomerChoices(p:Principal,after?:string) {
  const a=await withFirestoreQuota(()=>db().runTransaction(tx=>readStudioActor(tx,p,["owner","staff"],"FORBIDDEN_FIXED_SETUP"))),root=`studios/${a.studioId}`;
  const {readPage}=await import("./firebase/pagination"),page=await readPage(db().collection(`${root}/members`).where("roles","array-contains","customer"),`${root}/members`,after,20);
  return {customers:page.docs.map(m=>({customerUid:m.id,customerName:String(m.data().displayName??"Customer")})),next:page.nextCursor};
}
/** Fresh, scoped approval context for the selected customer; no client revision guess. */
export async function fixedCustomerApproval(p:Principal,customerUid:string) {
  fixedDocumentId.parse(customerUid);
  const a=await withFirestoreQuota(()=>db().runTransaction(tx=>readStudioActor(tx,p,["owner","staff"],"FORBIDDEN_FIXED_SETUP"))),root=`studios/${a.studioId}`;
  const [member,schedule]=await Promise.all([readDocument(`${root}/members/${customerUid}`),readDocument(`${root}/fixedSchedules/${customerUid}`)]);
  if(!member.exists||member.data()?.status!=="active"||!member.data()?.roles?.includes("customer"))throw new Error("CUSTOMER_NOT_ELIGIBLE");
  const [latest,choice]=await Promise.all([readQuery(schedule.ref.collection("revisions").orderBy("revision","desc").limit(1)),customerChoice(root,member)]);
  const seriesIds:string[]=(latest.docs[0]?.data()?.selections??[]).map((s:{seriesId:string})=>fixedDocumentId.parse(s.seriesId));
  const selectedSeries=await Promise.all(seriesIds.map(async(id:string)=>{const ref=db().doc(`${root}/slotSeries/${id}`),version=await readQuery(ref.collection("revisions").orderBy("revision","desc").limit(1)),v=version.docs[0]?.data();if(v&&v.studioId!==a.studioId)throw new Error("FORBIDDEN_FIXED_SETUP");return v?{id,latest:{className:String(v.className??"Class"),trainerName:String(v.trainerName??"Trainer"),weekday:v.weekday,startTime:v.startTime,endTime:v.endTime,status:v.status,startsOn:v.startsOn}}:null;}));
  return {...choice,revision:Number(schedule.data()?.revision??0),hasApproval:Boolean(schedule.data()?.approval),seriesIds,selectedSeries:selectedSeries.filter((r):r is NonNullable<typeof r>=>r!==null)};
}
/** Selection pagination must not reload every customer, request and overview. */
export async function fixedSeriesChoices(p:Principal,after?:string){
  const staff=p.roles.some(r=>r==="owner"||r==="staff"),a=await withFirestoreQuota(()=>db().runTransaction(tx=>readStudioActor(tx,p,staff?["owner","staff"]:["customer"],"FORBIDDEN_FIXED_SETUP"))),root=`studios/${a.studioId}`;
  const {readPage}=await import("./firebase/pagination"),page=await readPage(db().collection(`${root}/slotSeries`).orderBy("__name__"),`${root}/slotSeries`,after,20);
  return {series:await Promise.all(page.docs.map(async row=>{const latest=await readQuery(row.ref.collection("revisions").orderBy("revision","desc").limit(1)),v=latest.docs[0]?.data()??row.data();if(v.studioId!==a.studioId)throw new Error("FORBIDDEN_FIXED_SETUP");return {id:row.id,latest:{className:String(v.className??"Class"),trainerName:String(v.trainerName??"Trainer"),weekday:v.weekday,startTime:v.startTime,endTime:v.endTime,status:v.status,startsOn:v.startsOn}};})),nextSeries:page.nextCursor};
}
/** Scoped bounded page reads; cursors remain stable document IDs. */
export async function getFixedSetupPage(p:Principal,after?:string,afterSchedules?:string,requestAfter?:string,requestCustomer?:string) {
  const staff=p.roles.some(r=>r==="owner"||r==="staff"),root=`studios/${p.studioId}`;
  await withFirestoreQuota(()=>db().runTransaction(tx=>readStudioActor(tx,p,staff?["owner","staff"]:["customer"],"FORBIDDEN_FIXED_SETUP")));
  const {readPage}=await import("./firebase/pagination");
  const [series,schedules,own,studio]=await Promise.all([
    readPage(db().collection(`${root}/slotSeries`).orderBy("__name__"),`${root}/slotSeries`,after,20),
    staff?readPage(db().collection(`${root}/fixedSchedules`).orderBy("__name__"),`${root}/fixedSchedules`,afterSchedules,20):Promise.resolve(null),
    !staff?readDocument(`${root}/fixedSchedules/${p.uid}`):Promise.resolve(null),
    readDocument(root),
  ]);
  const today=studioDate(new Date(),String(studio.data()?.timezone));
  const list=staff?schedules!.docs:own?.exists?[own]:[];
  const serial=(d:DocumentData)=>{const {work:privateWork,...visible}=d;void privateWork;return JSON.parse(JSON.stringify(visible,(_k,v)=>v&&typeof v.toDate==="function"?v.toDate().toISOString():v)) as DocumentData;};
  // Display-only request cache; shared Series references across the customer page
  // should not reread the same immutable version pages. Never used for mutations.
  const displayVersions=new Map<string,Promise<DocumentData|null>>();
  function displayVersion(id:string,date:string){const key=JSON.stringify([id,date]);let value=displayVersions.get(key);if(!value){value=withFirestoreQuota(()=>db().runTransaction(tx=>effectiveFixedVersion(tx,db().doc(`${root}/slotSeries/${id}`),date)));displayVersions.set(key,value);}return value;}
  const scheduleRowsPromise=Promise.all(list.map(async s=>{
    const requests=await readPage(s.ref.collection("requests").orderBy("__name__"),`${s.ref.path}/requests`,requestCustomer===s.id?requestAfter:undefined,20);
    const latest=await readQuery(s.ref.collection("revisions").orderBy("revision","desc").limit(1));
    const member=await readDocument(`${root}/members/${s.id}`),choice=await customerChoice(root,member);
    const current=await withFirestoreQuota(()=>db().runTransaction(tx=>effectiveFixedVersion(tx,s.ref,today)));
    // Resolve referenced Series even when outside the first directory page. Use
    // date-effective versions, not an unrelated latest/future template revision.
    async function details(pattern:DocumentData|null|undefined,date:string){
      if(!pattern)return [];
      if(!Array.isArray(pattern.selections))throw new Error("FIXED_PATTERN_INVALID");
      return Promise.all(pattern.selections.map(async(selection:{seriesId:string})=>{
        const id=fixedDocumentId.parse(selection.seriesId),v=await displayVersion(id,date);
        if(v&&v.studioId!==p.studioId)throw new Error("FORBIDDEN_FIXED_SETUP");
        return v?{seriesId:id,className:String(v.className??"Class"),trainerName:String(v.trainerName??"Trainer"),weekday:v.weekday,startTime:v.startTime,endTime:v.endTime,status:v.status,startsOn:v.startsOn}:{seriesId:id,className:"Weekly class unavailable",unavailable:true};
      }));
    }
    const future=latest.docs[0]?.data(),[currentDetails,latestDetails]=await Promise.all([details(current,today),details(future,future?.startsOn??today)]);
    return {id:s.id,...serial(s.data()!),choice,current:current?serial(current):null,latest:future?serial(future):null,currentDetails,latestDetails,requests:requests.docs.map(r=>({id:r.id,...serial(r.data())})),nextRequests:requests.nextCursor};
  }));
  const seriesRowsPromise=Promise.all(series.docs.map(async s=>{const [latest,reviews]=await Promise.all([readQuery(s.ref.collection("revisions").orderBy("revision","desc").limit(1)),readQuery(s.ref.collection("reviews").orderBy("localDate","desc").limit(20))]);return {id:s.id,...serial(s.data()),latest:latest.docs[0]?serial(latest.docs[0].data()):serial(s.data()),reviews:reviews.docs.map(r=>serial(r.data()))};}));
  const [scheduleRows,seriesRows,customers]=await Promise.all([scheduleRowsPromise,seriesRowsPromise,staff?fixedCustomerChoices(p):Promise.resolve(null)]);
  return {series:seriesRows,schedules:scheduleRows,nextSeries:series.nextCursor,nextSchedules:schedules?.nextCursor??null,customers:customers?.customers??[],nextCustomers:customers?.next??null,generationEnabled:studio.data()?.status==="active"&&studio.data()?.fixedScheduleGenerationEnabled===true};
}
