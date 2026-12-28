import "server-only";
import { randomUUID } from "node:crypto";
import { FieldValue,type Transaction,type DocumentSnapshot } from "firebase-admin/firestore";
import { getAdminDb } from "./firebase/admin";
import { effectiveFixedVersion } from "./fixed-versions";
import { fixedSeriesSchema,fixedSlotId,assertFixedIdentity } from "./fixed-schedule-contracts";
import { reviewedLocalInstant } from "./fixed-setup-time";
import { addCalendarDays } from "./subscription-lifecycle-logic";
import { prepareSlotPlacement } from "./schedule";
import { wakeFixedStudio } from "./fixed-booking-links";
const db=getAdminDb;
function audit(tx:Transaction,studioId:string,actorUid:string,action:string,targetId:string,detail:FirebaseFirestore.DocumentData={}){tx.create(db().doc(`studios/${studioId}/auditEvents/${randomUUID()}`),{action,actorUid,targetId,...detail,result:"success",createdAt:FieldValue.serverTimestamp()});}
export async function materializeFixedDate(tx:Transaction,input:{studioId:string;studio:DocumentSnapshot;seriesId:string;date:string;runNow:Date;fence:()=>void;actorUid:string}){
 const {studioId,studio,seriesId,date,runNow,fence,actorUid}=input,tz=String(studio.data()?.timezone),root=`studios/${studioId}`,seriesRef=db().doc(`${root}/slotSeries/${seriesId}`),head=await tx.get(seriesRef),v=await effectiveFixedVersion(tx,seriesRef,date);
      if(!head.exists||!v||v.status!=="active"||v.endsOn&&date>v.endsOn||new Date(`${date}T12:00:00Z`).getUTCDay()!==v.weekday) return "skipped";
      const series=fixedSeriesSchema.parse(v);if(series.studioId!==studioId||head.data()?.studioId!==studioId)throw new Error("FORBIDDEN_FIXED_SETUP");
      const identity={schemaVersion:1 as const,studioId:studioId,seriesId,localDate:date},slotRef=db().doc(`${root}/slots/${fixedSlotId(identity)}`),slot=await tx.get(slotRef);
      if(slot.exists){assertFixedIdentity(identity,slot.data()?.fixedIdentity);return "existing";}
      const exceptions=await tx.get(db().collection(`${root}/scheduleExceptions`).where("localDate","==",date).limit(101));if(exceptions.size>100)throw new Error("IMPACT_TOO_LARGE");
      if(exceptions.docs.some(e=>e.data().scope==="studio"||e.data().scope==="series"&&e.data().scopeId===seriesId||e.data().scope==="trainer"&&e.data().scopeId===series.trainerUid))return "skipped";
      let start:Date,end:Date;
      try{start=reviewedLocalInstant(date,series.startTime,tz);end=reviewedLocalInstant(date,series.endTime,tz);}catch(error){
        const code=error instanceof Error?error.message:"INVALID_LOCAL_TIME";
        if(!["NONEXISTENT_STUDIO_TIME","AMBIGUOUS_STUDIO_TIME"].includes(code))throw error;
        const notice=seriesRef.collection("reviews").doc(`${date}_${v.revision}`),old=await tx.get(notice);
        if(!old.exists){fence();tx.create(notice,{localDate:date,code,revision:v.revision,createdAt:FieldValue.serverTimestamp()});audit(tx,studioId,actorUid,"fixed.time_review_required",seriesId,{after:{date,code}});}return "review";
      }
      if(start<=runNow||start.getTime()<=Date.now()||start>=addCalendarDays(runNow,28,tz)) return "skipped";
      const placement=await prepareSlotPlacement(tx,studioId,studio.data()!,{classId:series.classId,trainerUid:series.trainerUid,localDate:date,startTime:series.startTime,endTime:series.endTime,capacity:series.capacity,status:"published"},undefined,{start,end});
      // A Studio write by exception recording conflicts with this read; trainer protocol also fences placement.
      fence();placement.stage(slotRef,{fixedIdentity:identity,fixedSeriesRevision:v.revision,createdBy:actorUid});
      wakeFixedStudio(tx,studioId);
      audit(tx,studioId,actorUid,"fixed.slot_materialized",slotRef.id,{after:{seriesId,localDate:date,revision:v.revision}});return "created";
}
