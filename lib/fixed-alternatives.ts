import "server-only";
import { randomUUID } from "node:crypto";
import { FieldValue,Timestamp,type DocumentSnapshot,type Transaction } from "firebase-admin/firestore";
import { z } from "zod";
import type { Principal } from "./auth/server";
import { getAdminDb } from "./firebase/admin";
import { withFirestoreQuota } from "./firebase/reads";
import { readStudioActor } from "./transaction-authority";
import { retryClosedOperationTransaction } from "./operation-retry";
import { operationReceiptPath } from "./operation-receipts";
import { LegacyOperationIntentUnverifiableError,OperationIntentConflictError } from "./operation-intent";
import { fixedBookingId,fixedDocumentId,fixedOccurrenceId,fixedOccurrenceSchema,fixedScheduleSchema,fixedSlotId } from "./fixed-schedule-contracts";
import { alternativeCanonical,alternativeConfirmationSchema,alternativeDeadlineValid,type AlternativeConfirmation,type AlternativePage,type FixedOccurrencePage } from "./fixed-alternative-contracts";
import { effectiveFixedVersion } from "./fixed-versions";
import { fixedDependencyFingerprint } from "./fixed-allocation";
import { addCalendarDays } from "./subscription-lifecycle-logic";
import { studioDate } from "./fixed-setup-time";
import { readFixedBookingLink,stageFixedHistory,stageFixedQueueChange } from "./fixed-booking-links";
import { prepareNewReservation,readHeldReservation } from "./reservation-accounting";

const db=getAdminDb,kind="fixed.alternative.confirm";
const transaction=<T>(fn:(tx:Transaction)=>Promise<T>)=>withFirestoreQuota(()=>retryClosedOperationTransaction(()=>db().runTransaction(fn)));
const uuid=z.string().uuid();
function usable(sub:DocumentSnapshot,uid:string){const d=sub.data(),end=d?.effectiveEndsAt??d?.endsAt;return sub.exists&&d?.customerUid===uid&&d.status==="active"&&typeof end?.toMillis==="function"&&end.toMillis()>Date.now()&&Number.isSafeInteger(d.availableCredits)&&d.availableCredits>0;}
function cycle(row:DocumentSnapshot){const d=row.data(),op=typeof d?.operationId==="string"?d.operationId:null,at=typeof d?.createdAt?.toMillis==="function"?d.createdAt.toMillis():null;return op||at!==null?JSON.stringify([op,at]):null;}

async function readOffer(tx:Transaction,p:Principal,id:string){
  const a=await readStudioActor(tx,p,["customer"],"FORBIDDEN_FIXED_ALTERNATIVE"),root=`studios/${a.studioId}`;
  const [row,owner]=await Promise.all([tx.get(db().doc(`${root}/fixedOccurrences/${uuid.parse(id)}`)),tx.get(db().doc(`${root}/fixedSchedules/${p.uid}`))]);
  if(!row.exists)throw new Error("FIXED_OFFER_NOT_FOUND");
  const value=fixedOccurrenceSchema.parse(row.data());
  if(value.identity.studioId!==a.studioId||value.identity.customerUid!==p.uid||fixedOccurrenceId(value.identity)!==row.id)throw new Error("FORBIDDEN_FIXED_ALTERNATIVE");
  const [pattern,series,original,entry]=await Promise.all([effectiveFixedVersion(tx,owner.ref,value.identity.localDate),effectiveFixedVersion(tx,db().doc(`${root}/slotSeries/${value.identity.seriesId}`),value.identity.localDate),tx.get(db().doc(`${root}/slots/${value.originalSlotId}`)),tx.get(db().doc(`${root}/waitlists/${value.originalSlotId}_${p.uid}`))]);
  const timezone=String(a.studio.data()?.timezone),fingerprint=fixedDependencyFingerprint(a.studioId,owner.data()??{},pattern,series,original.data(),value.identity.seriesId,timezone);
  if(owner.exists){const s=fixedScheduleSchema.parse(owner.data());if(s.studioId!==a.studioId||s.customerUid!==p.uid)throw new Error("FORBIDDEN_FIXED_ALTERNATIVE");}
  if(pattern&&(pattern.studioId!==a.studioId||pattern.customerUid!==p.uid))throw new Error("FIXED_ATTRIBUTION_INVALID");
  let status:AlternativePage["status"]=value.offer.status==="none"?"closed":value.offer.status;
  if(value.fulfillment.bookingId)status=value.offer.status==="accepted"?"accepted":"fulfilled";
  else if(status==="open"&&(!owner.exists||owner.data()?.studioId!==a.studioId||owner.data()?.customerUid!==p.uid||owner.data()?.status!=="active"||fingerprint!==value.offer.relevantFingerprint))status="closed";
  else if(status==="open"&&!alternativeDeadlineValid(value.offer.deadlineMs!))status="expired";
  const sub=pattern?.boundSubscriptionId?await tx.get(db().doc(`${root}/subscriptions/${fixedDocumentId.parse(pattern.boundSubscriptionId)}`)):null;
  return {...a,root,row,owner,value,pattern,original,entry,timezone,status,sub,canReserve:sub?usable(sub,p.uid):false};
}
type Offer=Awaited<ReturnType<typeof readOffer>>;
function requireOpen(o:Offer){if(o.status!=="open")throw new Error(o.status==="expired"?"FIXED_OFFER_EXPIRED":o.value.fulfillment.bookingId?"FIXED_OCCURRENCE_FULFILLED":"FIXED_OFFER_CLOSED");}

/** Derive future plans, not just existing occurrence/Booking documents. */
async function plannedElsewhere(tx:Transaction,o:Offer,target:DocumentSnapshot){
  const d=target.data()!,date=studioDate(d.startsAt.toDate(),o.timezone),identity=d.fixedIdentity??d.fixedSeriesOrigin;
  const dates=[...new Set([date,...(typeof identity?.localDate==="string"?[identity.localDate]:[])])];
  for(const localDate of dates){
    if(o.owner.data()?.activationStartsOn&&localDate<o.owner.data()!.activationStartsOn)continue;
    const raw=await effectiveFixedVersion(tx,o.owner.ref,localDate);if(!raw)continue;
    const pattern=fixedScheduleSchema.parse(raw);if(pattern.studioId!==o.studioId||pattern.customerUid!==o.value.identity.customerUid)throw new Error("FIXED_ATTRIBUTION_INVALID");
    if(pattern.endsOn&&localDate>pattern.endsOn)continue;
    if(pattern.selections.length>64)throw new Error("FIXED_ALTERNATIVE_REVIEW_REQUIRED");
    for(const selection of pattern.selections){
      const i={schemaVersion:1 as const,studioId:o.studioId,customerUid:pattern.customerUid,seriesId:selection.seriesId,localDate};
      if(fixedOccurrenceId(i)===o.row.id)continue;
      const series=await effectiveFixedVersion(tx,db().doc(`${o.root}/slotSeries/${selection.seriesId}`),localDate);
      if(!series||series.studioId!==o.studioId||series.weekday!==new Date(`${localDate}T12:00:00Z`).getUTCDay()||series.endsOn&&series.endsOn<localDate)continue;
      if(target.id===fixedSlotId({schemaVersion:1,studioId:o.studioId,seriesId:selection.seriesId,localDate})||identity?.studioId===o.studioId&&identity.seriesId===selection.seriesId&&identity.localDate===localDate)return true;
    }
  }
  return false;
}
async function targetContext(tx:Transaction,o:Offer,id:string){
  const target=await tx.get(db().doc(`${o.root}/slots/${uuid.parse(id)}`)),d=target.data(),now=new Date();
  if(!target.exists||id===o.value.originalSlotId||d?.status!=="published"||d.fixedClosure!=null||typeof d.startsAt?.toMillis!=="function"||typeof d.endsAt?.toMillis!=="function"||d.startsAt.toMillis()<=now.getTime()||d.startsAt.toMillis()>=addCalendarDays(now,14,o.timezone).getTime())throw new Error("ALTERNATIVE_SLOT_UNAVAILABLE");
  if(!Number.isSafeInteger(d.capacity)||d.capacity<1||!Number.isSafeInteger(d.confirmedBookingCount??0)||Number(d.confirmedBookingCount??0)<0||d.endsAt.toMillis()<=d.startsAt.toMillis())throw new Error("ALTERNATIVE_SLOT_UNAVAILABLE");
  if(await plannedElsewhere(tx,o,target))throw new Error("ALTERNATIVE_PLANNED_OCCURRENCE");
  const [bookings,trainer,exceptions]=await Promise.all([tx.get(db().collection(`${o.root}/bookings`).where("customerUid","==",o.value.identity.customerUid).where("slotId","==",id).where("status","==","confirmed").limit(2)),tx.get(db().doc(`${o.root}/members/${fixedDocumentId.parse(d.trainerUid)}`)),tx.get(db().collection(`${o.root}/scheduleExceptions`).where("localDate","==",studioDate(d.startsAt.toDate(),o.timezone)).limit(101))]);
  if(exceptions.size>100)throw new Error("FIXED_ALTERNATIVE_REVIEW_REQUIRED");
  if(trainer.data()?.status!=="active"||!trainer.data()?.roles?.includes("trainer")||exceptions.docs.some(e=>e.data().scope==="studio"||e.data().scope==="trainer"&&e.data().scopeId===d.trainerUid||e.data().scope==="series"&&e.data().scopeId===(d.fixedIdentity??d.fixedSeriesOrigin)?.seriesId))throw new Error("ALTERNATIVE_SLOT_UNAVAILABLE");
  if(bookings.size>1)throw new Error("FIXED_ATTRIBUTION_INVALID");
  const existing=bookings.docs[0];
  if(existing?.data().fixedOccurrenceId&&existing.data().fixedOccurrenceId!==o.row.id)throw new Error("ALTERNATIVE_ALREADY_ATTRIBUTED");
  if(!existing&&(!o.canReserve||Number(d.confirmedBookingCount??0)>=Number(d.capacity??0)))throw new Error(o.canReserve?"SLOT_FULL":"NO_AVAILABLE_CREDIT");
  return {target,existing,subscriptionId:existing?fixedDocumentId.parse(existing.data().subscriptionId):fixedDocumentId.parse(o.sub?.id)};
}
function checkConsent(o:Offer,input:AlternativeConfirmation){if(input.withdrawOriginal&&(!o.entry.exists||o.entry.data()?.customerUid!==o.value.identity.customerUid||o.entry.data()?.slotId!==o.value.originalSlotId||cycle(o.entry)!==input.waitlistCycle||!["active","withdrawn"].includes(o.entry.data()?.status)))throw new Error("WAITLIST_CYCLE_CHANGED");}
const bindingSchema=z.object({studioId:fixedDocumentId,customerUid:fixedDocumentId,occurrenceId:uuid,targetSlotId:uuid,subscriptionId:fixedDocumentId,existingBookingId:fixedDocumentId.nullable()}).strict();
type Binding=z.infer<typeof bindingSchema>;
function binding(o:Offer,t:Awaited<ReturnType<typeof targetContext>>):Binding{return {studioId:o.studioId,customerUid:o.value.identity.customerUid,occurrenceId:o.row.id,targetSlotId:t.target.id,subscriptionId:t.subscriptionId,existingBookingId:t.existing?.id??null};}
function sameBinding(actual:unknown,expected:Binding){const parsed=bindingSchema.safeParse(actual);if(!parsed.success)return false;const context=parsed.data;return (["studioId","customerUid","occurrenceId","targetSlotId","subscriptionId","existingBookingId"] as const).every(field=>context[field]===expected[field]);}

export async function issueAlternativeConfirmation(p:Principal,raw:unknown){
  const input=alternativeConfirmationSchema.parse(raw),operationId=randomUUID();
  await transaction(async tx=>{const o=await readOffer(tx,p,input.occurrenceId);requireOpen(o);const t=await targetContext(tx,o,input.targetSlotId);checkConsent(o,input);
    if(!alternativeDeadlineValid(o.value.offer.deadlineMs!))throw new Error("FIXED_OFFER_EXPIRED");
    tx.create(db().doc(operationReceiptPath(p,operationId)),{schemaVersion:1,kind,operationId,studioId:o.studioId,actorUid:p.uid,canonical:alternativeCanonical(input),context:binding(o,t),request:input,status:"issued",provenance:"new",issuedAt:FieldValue.serverTimestamp()});});return operationId;
}
const resultSchema=z.object({bookingId:fixedDocumentId,subscriptionId:fixedDocumentId,targetSlotId:uuid,withdrawn:z.boolean(),adopted:z.boolean(),bookingStatus:z.string()}).strict();
type Result=z.infer<typeof resultSchema>;
export async function confirmAlternative(p:Principal,raw:unknown,operationId:string):Promise<Result>{
  const input=alternativeConfirmationSchema.parse(raw);uuid.parse(operationId);
  return transaction(async tx=>{
    const a=await readStudioActor(tx,p,["customer"],"FORBIDDEN_FIXED_ALTERNATIVE"),receiptRef=db().doc(operationReceiptPath(p,operationId)),receipt=(await tx.get(receiptRef)).data();
    if(!receipt)throw new LegacyOperationIntentUnverifiableError();
    if(receipt.schemaVersion!==1||receipt.kind!==kind||receipt.operationId!==operationId||receipt.studioId!==a.studioId||receipt.actorUid!==p.uid||receipt.canonical!==alternativeCanonical(input)||!["issued","committed"].includes(receipt.status))throw new OperationIntentConflictError();
    if(receipt.status==="committed"){
      const r=resultSchema.parse(receipt.result);
      if(r.targetSlotId!==input.targetSlotId||r.withdrawn&&!input.withdrawOriginal||!sameBinding(receipt.context,{studioId:a.studioId,customerUid:p.uid,occurrenceId:input.occurrenceId,targetSlotId:input.targetSlotId,subscriptionId:r.subscriptionId,existingBookingId:r.adopted?r.bookingId:null}))throw new OperationIntentConflictError();
      const b=await tx.get(db().doc(`studios/${a.studioId}/bookings/${r.bookingId}`));
      if(!b.exists||b.data()?.customerUid!==p.uid||b.data()?.subscriptionId!==r.subscriptionId||b.data()?.slotId!==input.targetSlotId||b.data()?.fixedOccurrenceId!==input.occurrenceId)throw new Error("FIXED_ATTRIBUTION_INVALID");
      return {...r,bookingStatus:String(b.data()!.status)};
    }
    const o=await readOffer(tx,p,input.occurrenceId);requireOpen(o);const t=await targetContext(tx,o,input.targetSlotId);checkConsent(o,input);
    if(!sameBinding(receipt.context,binding(o,t)))throw new OperationIntentConflictError();
    let stage:()=>void,bookingId:string;
    if(t.existing){
      const b=t.existing,sub=await tx.get(db().doc(`${o.root}/subscriptions/${t.subscriptionId}`)),reservation=await tx.get(sub.ref.collection("ledger").doc(fixedDocumentId.parse(b.data().reservationLedgerId)));
      await readHeldReservation(tx,{studioId:o.studioId,booking:b,slot:t.target,subscription:sub,reservation});
      const link=await readFixedBookingLink(tx,{studioId:o.studioId,customerUid:p.uid,slot:t.target,bookingRef:b.ref,bookingData:b.data(),alternativeOccurrence:o.row});
      bookingId=b.id;stage=()=>link.stageCreated(sub.id,operationId);
    }else{
      bookingId=fixedBookingId({studioId:o.studioId,occurrenceId:o.row.id,operationId});
      const prepared=await prepareNewReservation(tx,{studioId:o.studioId,customerUid:p.uid,actorUid:p.uid,operationId,slot:t.target,subscription:o.sub!,bookingRef:db().doc(`${o.root}/bookings/${bookingId}`),alternativeOccurrence:o.row});stage=()=>{
        prepared.stage();tx.create(db().doc(`${o.root}/auditEvents/alternative-credit-${operationId}`),{action:"credit.reserved",actorUid:p.uid,targetId:t.subscriptionId,result:"success",after:{bookingId,amount:-1,balanceAfter:prepared.balanceAfter},createdAt:FieldValue.serverTimestamp()});
      };
    }
    // Trusted per-attempt acceptance time; no claim about later physical commit time.
    const acceptedCheckAtMs=Date.now();if(!alternativeDeadlineValid(o.value.offer.deadlineMs!,acceptedCheckAtMs))throw new Error("FIXED_OFFER_EXPIRED");
    stage();let withdrawn=false;
    if(input.withdrawOriginal&&o.entry.data()?.status==="active"){
      stageFixedQueueChange(tx,o.studioId,o.original);tx.update(o.entry.ref,{status:"withdrawn",terminalReason:"alternative_confirmed_with_consent",terminalAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp(),alternativeOperationId:operationId});withdrawn=true;
      tx.create(db().doc(`${o.root}/auditEvents/alternative-withdrawal-${operationId}`),{action:"waitlist.withdrawn",actorUid:p.uid,targetId:o.entry.id,result:"success",after:{slotId:o.value.originalSlotId,occurrenceId:o.row.id,waitlistCycle:input.waitlistCycle},createdAt:FieldValue.serverTimestamp()});
    }
    const result={bookingId,subscriptionId:t.subscriptionId,targetSlotId:t.target.id,withdrawn,adopted:Boolean(t.existing),bookingStatus:"confirmed"};
    stageFixedHistory(tx,o.row.ref,"fixed.alternative_accepted",bookingId,operationId,{actorUid:p.uid,originalSlotId:o.value.originalSlotId,targetSlotId:t.target.id,subscriptionId:t.subscriptionId,withdrawOriginal:input.withdrawOriginal,waitlistCycle:input.waitlistCycle,acceptedCheckAtMs,deadlineMs:o.value.offer.deadlineMs});
    tx.create(db().doc(`${o.root}/auditEvents/alternative-${operationId}`),{action:t.existing?"fixed.existing_booking_linked":"booking.confirmed",actorUid:p.uid,targetId:bookingId,result:"success",after:{occurrenceId:o.row.id,targetSlotId:t.target.id,withdrawn,acceptedCheckAtMs},createdAt:FieldValue.serverTimestamp()});
    tx.update(receiptRef,{status:"committed",result,committedAt:FieldValue.serverTimestamp()});return result;
  });
}

const cursorSchema=z.object({occurrenceId:uuid,phase:z.enum(["preferred","other"]),after:uuid.nullable()}).strict();
export async function discoverAlternatives(p:Principal,occurrenceId:string,cursor?:string):Promise<AlternativePage>{
  const c=cursor?cursorSchema.parse(JSON.parse(Buffer.from(cursor,"base64url").toString("utf8"))):{occurrenceId,phase:"preferred" as const,after:null};
  if(c.occurrenceId!==occurrenceId||cursor&&cursor.length>1024)throw new Error("INVALID_ALTERNATIVE_CURSOR");
  return transaction(async tx=>{
    const o=await readOffer(tx,p,occurrenceId),base={status:o.status,deadlineMs:o.value.offer.deadlineMs,choices:[],next:null,waitlistCycle:o.entry.data()?.status==="active"?cycle(o.entry):null,canReserve:o.canReserve};
    if(o.status!=="open")return base;
    let phase=c.phase,after=c.after,scanned=0;const choices:AlternativePage["choices"]=[],now=new Date(),horizon=addCalendarDays(now,14,o.timezone);
    while(choices.length<12&&scanned<80){
      let q=db().collection(`${o.root}/slots`).where("status","==","published").where("startsAt",">",Timestamp.fromDate(now)).where("startsAt","<",Timestamp.fromDate(horizon)).orderBy("startsAt").orderBy("__name__").limit(1);
      if(phase==="preferred")q=q.where("localDate","==",o.original.data()?.localDate??o.value.identity.localDate).where("classId","==",o.original.data()?.classId??"");
      if(after){const old=await tx.get(db().doc(`${o.root}/slots/${after}`));if(!old.exists||!old.data()?.startsAt)throw new Error("INVALID_ALTERNATIVE_CURSOR");q=q.startAfter(old);}
      const page=await tx.get(q),slot=page.docs[0];
      if(!slot){if(phase==="preferred"){phase="other";after=null;continue;}return {...base,choices};}
      after=slot.id;scanned++;
      const preferred=slot.data().localDate===(o.original.data()?.localDate??o.value.identity.localDate)&&slot.data().classId===o.original.data()?.classId&&slot.data().startTime!==o.original.data()?.startTime;
      if(phase==="other"&&preferred||phase==="preferred"&&!preferred)continue;
      try{const t=await targetContext(tx,o,slot.id),d=t.target.data()!;choices.push({id:slot.id,className:String(d.className??"Class"),trainerName:String(d.trainerName??"Trainer"),localDate:studioDate(d.startsAt.toDate(),o.timezone),startTime:String(d.startTime??""),endTime:String(d.endTime??""),timezone:o.timezone,available:Math.max(0,Number(d.capacity)-Number(d.confirmedBookingCount??0)),alreadyBooked:Boolean(t.existing),preferred});}
      catch(e){if(!(e instanceof Error)||!["ALTERNATIVE_SLOT_UNAVAILABLE","ALTERNATIVE_PLANNED_OCCURRENCE","ALTERNATIVE_ALREADY_ATTRIBUTED","SLOT_FULL","NO_AVAILABLE_CREDIT"].includes(e.message))throw e;}
    }
    return {...base,choices,next:Buffer.from(JSON.stringify({occurrenceId,phase,after})).toString("base64url")};
  });
}

export async function getFixedOccurrencePage(p:Principal,options:{customerUid?:string;after?:string}={}):Promise<FixedOccurrencePage>{
  return transaction(async tx=>{
    const staff=Boolean(options.customerUid)&&p.roles.some(r=>r==="owner"||r==="staff"),a=await readStudioActor(tx,p,staff?["owner","staff"]:["customer"],"FORBIDDEN_FIXED_ALTERNATIVE"),uid=staff?fixedDocumentId.parse(options.customerUid):p.uid,root=`studios/${a.studioId}`;
    if(!staff&&options.customerUid&&options.customerUid!==uid)throw new Error("FORBIDDEN_FIXED_ALTERNATIVE");
    let q=db().collection(`${root}/fixedOccurrences`).where("identity.customerUid","==",uid).orderBy("originalStartsAtMs","desc").orderBy("__name__","desc").limit(21);
    if(options.after){const cursor=await tx.get(db().doc(`${root}/fixedOccurrences/${uuid.parse(options.after)}`));if(!cursor.exists||cursor.data()?.identity?.customerUid!==uid)throw new Error("INVALID_ALTERNATIVE_CURSOR");q=q.startAfter(cursor);}
    const page=await tx.get(q),owner=await tx.get(db().doc(`${root}/fixedSchedules/${uid}`)),rows:FixedOccurrencePage["rows"]=[];
    for(const row of page.docs.slice(0,20)){
      const v=fixedOccurrenceSchema.parse(row.data());if(v.identity.studioId!==a.studioId||v.identity.customerUid!==uid||fixedOccurrenceId(v.identity)!==row.id)throw new Error("FIXED_ATTRIBUTION_INVALID");
      const [slot,b]=await Promise.all([tx.get(db().doc(`${root}/slots/${v.originalSlotId}`)),v.fulfillment.bookingId?tx.get(db().doc(`${root}/bookings/${v.fulfillment.bookingId}`)):null]);
      if(b?.exists&&b.data()?.customerUid!==uid)throw new Error("FIXED_ATTRIBUTION_INVALID");
      let offerStatus:string=v.offer.status;
      if(offerStatus==="open"){
        const [pattern,series]=await Promise.all([effectiveFixedVersion(tx,owner.ref,v.identity.localDate),effectiveFixedVersion(tx,db().doc(`${root}/slotSeries/${v.identity.seriesId}`),v.identity.localDate)]);
        if(owner.data()?.status!=="active"||owner.data()?.studioId!==a.studioId||owner.data()?.customerUid!==uid||fixedDependencyFingerprint(a.studioId,owner.data()??{},pattern,series,slot.data(),v.identity.seriesId,String(a.studio.data()?.timezone))!==v.offer.relevantFingerprint)offerStatus="closed";
        else if(!alternativeDeadlineValid(v.offer.deadlineMs!))offerStatus="expired";
      }
      rows.push({id:row.id,customerUid:uid,className:String(slot.data()?.className??"Class"),localDate:v.identity.localDate,startTime:String(slot.data()?.startTime??""),endTime:String(slot.data()?.endTime??""),timezone:String(a.studio.data()?.timezone),generationReason:v.generation.reason,offerStatus,deadlineMs:v.offer.deadlineMs,bookingId:v.fulfillment.bookingId,bookingStatus:b?.exists?String(b.data()?.status):null,bookingSummary:b?.exists?`${String(b.data()?.className??"Class")} · ${String(b.data()?.localDate??"")} ${String(b.data()?.startTime??"")}–${String(b.data()?.endTime??"")} · ${String(b.data()?.trainerName??"Trainer")}`:null});
    }
    return {rows,next:page.size>20?page.docs[19].id:null};
  });
}
