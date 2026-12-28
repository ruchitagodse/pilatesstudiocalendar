import "server-only";
import { createHash } from "node:crypto";
import { FieldValue, type DocumentData, type DocumentReference, type DocumentSnapshot, type Transaction } from "firebase-admin/firestore";
import { getAdminDb } from "./firebase/admin";
import { effectiveFixedVersion } from "./fixed-versions";
import { assertFixedIdentity, fixedOccurrenceId, fixedOccurrenceSchema, fixedSlotId, type FixedOccurrence } from "./fixed-schedule-contracts";

export function wakeFixedCustomer(tx:Transaction,owner:DocumentSnapshot) {
  if(!owner.exists)return;
  tx.update(owner.ref,{"work.kind":"allocation","work.state":"pending","work.generation":FieldValue.increment(1),"work.attempts":0,"work.dueAtMs":Date.now(),"work.leaseToken":null,"work.leaseExpiresAtMs":null,"work.cursor":null});
}
export function wakeFixedStudio(tx:Transaction,studioId:string) {
  tx.update(getAdminDb().doc(`studios/${studioId}`),{"fixedAllocationSweep.state":"pending","fixedAllocationSweep.generation":FieldValue.increment(1),"fixedAllocationSweep.cursor":null,"fixedAllocationSweep.dueAtMs":Date.now()});
}
/** Relevant configuration only: financial Slot writes must not restart Series scans. */
export function wakeFixedConfiguration(tx:Transaction,studioId:string) {
  wakeFixedStudio(tx,studioId);
  tx.update(getAdminDb().doc(`studios/${studioId}`),{"fixedSeriesSweep.state":"pending","fixedSeriesSweep.generation":FieldValue.increment(1),"fixedSeriesSweep.cursor":null,"fixedSeriesSweep.dueAtMs":Date.now()});
}
export function stageFixedQueueChange(tx:Transaction,studioId:string,slot:DocumentSnapshot|null) {
  if(!slot?.exists)return;
  tx.update(slot.ref,{fixedQueueRevision:FieldValue.increment(1)});
  if(slot.data()?.fixedIdentity)wakeFixedStudio(tx,studioId);
}
export async function readFixedWake(tx:Transaction,studioId:string,customerUid:string) {
  const owner=await tx.get(getAdminDb().doc(`studios/${studioId}/fixedSchedules/${customerUid}`));return ()=>wakeFixedCustomer(tx,owner);
}
export function emptyFixedOccurrence(studioId:string,customerUid:string,slot:DocumentSnapshot):FixedOccurrence {
  const i=slot.data()!.fixedIdentity;
  assertFixedIdentity({schemaVersion:1,studioId,seriesId:i.seriesId,localDate:i.localDate},i);
  if(fixedSlotId(i)!==slot.id)throw new Error("FIXED_SCHEDULE_CONFLICT");
  return fixedOccurrenceSchema.parse({identity:{...i,customerUid},originalSlotId:slot.id,originalStartsAtMs:slot.data()!.startsAt.toMillis(),generation:{disposition:"pending",originalBlocked:false,reason:null},offer:{status:"none",fullAtMs:null,deadlineMs:null,relevantFingerprint:null},fulfillment:{bookingId:null,subscriptionId:null}});
}
export function stageFixedHistory(tx:Transaction,ref:DocumentReference,kind:string,bookingId:string,eventId:string,detail:DocumentData={}) {
  const id=createHash("sha256").update(JSON.stringify([kind,bookingId,eventId])).digest("hex");
  tx.create(ref.collection("history").doc(id),{kind,bookingId,eventId,...detail,createdAt:FieldValue.serverTimestamp()});
}

/** Read all linkage/coordination before any financial or Incident writes. */
export async function readFixedBookingLink(tx:Transaction,input:{studioId:string;customerUid:string;slot:DocumentSnapshot;bookingRef:DocumentReference;bookingData?:DocumentData;automatic?:boolean;alternativeOccurrence?:DocumentSnapshot}) {
  const {studioId,customerUid,slot,bookingRef,bookingData,automatic=false}=input,db=getAdminDb(),root=`studios/${studioId}`;
  const [owner,member]=await Promise.all([tx.get(db.doc(`${root}/fixedSchedules/${customerUid}`)),tx.get(db.doc(`${root}/members/${customerUid}`))]);
  const revision=member.data()?.bookingPlacementRevision??0;
  if(!Number.isSafeInteger(revision)||revision<0||revision>=Number.MAX_SAFE_INTEGER)throw new Error("INVALID_PLACEMENT_REVISION");
  let occurrence:FixedOccurrence|null=null,occurrenceRef:DocumentReference|null=null,exists=false;
  if(input.alternativeOccurrence) {
    const row=input.alternativeOccurrence;occurrence=fixedOccurrenceSchema.parse(row.data());
    if(!row.exists||row.ref.parent.path!==`${root}/fixedOccurrences`||row.id!==fixedOccurrenceId(occurrence.identity)||occurrence.identity.studioId!==studioId||occurrence.identity.customerUid!==customerUid||occurrence.offer.status!=="open"||occurrence.fulfillment.bookingId||bookingData?.fixedOccurrenceId&&bookingData.fixedOccurrenceId!==row.id)throw new Error("FIXED_ATTRIBUTION_INVALID");
    occurrenceRef=row.ref;exists=true;
  } else if(bookingData?.fixedOccurrenceId) {
    occurrenceRef=db.doc(`${root}/fixedOccurrences/${bookingData.fixedOccurrenceId}`);
    const snapshot=await tx.get(occurrenceRef);exists=snapshot.exists;
    if(!exists)throw new Error("FIXED_ATTRIBUTION_INVALID");
    occurrence=fixedOccurrenceSchema.parse(snapshot.data());
    if(occurrence.identity.studioId!==studioId||occurrence.identity.customerUid!==customerUid||occurrence.fulfillment.bookingId!==bookingRef.id)throw new Error("FIXED_ATTRIBUTION_INVALID");
  } else if(slot.data()?.fixedIdentity&&owner.exists&&owner.data()?.approval) {
    const base=emptyFixedOccurrence(studioId,customerUid,slot),ref=db.doc(`${root}/fixedOccurrences/${fixedOccurrenceId(base.identity)}`),stored=await tx.get(ref);
    if(stored.exists) {occurrence=fixedOccurrenceSchema.parse(stored.data());assertFixedIdentity(base.identity,occurrence.identity);exists=true;occurrenceRef=ref;}
    else {
      const pattern=await effectiveFixedVersion(tx,owner.ref,base.identity.localDate);
      if(pattern?.selections?.some((s:{seriesId:string})=>s.seriesId===base.identity.seriesId)&&(!pattern.endsOn||base.identity.localDate<=pattern.endsOn)&&(!owner.data()?.activationStartsOn||base.identity.localDate>=owner.data()?.activationStartsOn)) {occurrence=base;occurrenceRef=ref;}
    }
  }
  const linked=Boolean(occurrence&&(!occurrence.fulfillment.bookingId||occurrence.fulfillment.bookingId===bookingRef.id));
  function common() {
    if(member.exists)tx.update(member.ref,{bookingPlacementRevision:FieldValue.increment(1)});
    if(!automatic){wakeFixedCustomer(tx,owner);if(slot.data()?.fixedIdentity)wakeFixedStudio(tx,studioId);}
  }
  function save(value:FixedOccurrence,kind:string,eventId:string,bookingId=bookingRef.id) {
    if(!occurrenceRef)return;
    tx.set(occurrenceRef,fixedOccurrenceSchema.parse(value));
    stageFixedHistory(tx,occurrenceRef,kind,bookingId,eventId,{subscriptionId:value.fulfillment.subscriptionId});
  }
  return {
    owner,occurrence,occurrenceRef,exists,linked,
    bookingMetadata:linked&&occurrenceRef?{fixedOccurrenceId:occurrenceRef.id,...(!bookingData&&(automatic||input.alternativeOccurrence)?{bookingOrigin:input.alternativeOccurrence?"fixed-alternative":"fixed"}:{})}:{},
    stageCreated(subscriptionId:string,eventId:string,coordination=true) {
      if(coordination)common();
      else if(!automatic&&slot.data()?.fixedIdentity)wakeFixedStudio(tx,studioId);
      if(!linked||!occurrence||!occurrenceRef)return;
      const value={...occurrence,generation:occurrence.generation.originalBlocked?occurrence.generation:{disposition:"pending" as const,originalBlocked:false,reason:null},offer:occurrence.offer.status==="open"?{...occurrence.offer,status:input.alternativeOccurrence?"accepted" as const:"closed" as const}:occurrence.offer,fulfillment:{bookingId:bookingRef.id,subscriptionId}};
      save(value,input.alternativeOccurrence?"fixed.alternative_fulfilled":automatic?(bookingData?"fixed.adopted":"fixed.reserved"):"fixed.original_fulfilled",eventId);
      if(bookingData)tx.update(bookingRef,{fixedOccurrenceId:occurrenceRef.id});
    },
    stageTerminal(subscriptionId:string,eventId:string,kind:"cancelled"|"consumed"|"voided"|"studio_cancelled") {
      common();if(!linked||!occurrence||!occurrenceRef)return;
      const value={...occurrence,offer:occurrence.offer.status==="open"?{...occurrence.offer,status:"closed" as const}:occurrence.offer,fulfillment:{bookingId:bookingRef.id,subscriptionId},generation:kind==="consumed"?occurrence.generation:{disposition:"blocked" as const,originalBlocked:true,reason:kind}};
      save(value,`fixed.${kind}`,eventId);tx.update(bookingRef,{fixedOccurrenceId:occurrenceRef.id});
    },
    stageMove(subscriptionId:string,target:DocumentReference,eventId:string) {
      common();if(!linked||!occurrence||!occurrenceRef)return;
      save({...occurrence,offer:occurrence.offer.status==="open"?{...occurrence.offer,status:"closed"}:occurrence.offer,fulfillment:{bookingId:target.id,subscriptionId},generation:{disposition:"blocked",originalBlocked:true,reason:"rescheduled-away"}},"fixed.rescheduled",eventId,target.id);
      tx.update(bookingRef,{fixedOccurrenceId:occurrenceRef.id});
    },
  };
}
