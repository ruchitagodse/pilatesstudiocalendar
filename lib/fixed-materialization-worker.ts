import "server-only";
import { randomUUID } from "node:crypto";
import { FieldValue,type DocumentReference } from "firebase-admin/firestore";
import { z } from "zod";
import { getAdminDb } from "./firebase/admin";
import { closureTransaction } from "./studio-closure-operations";
import { readFixedGenerationGate,readFixedOwnerLease,FixedWorkerLeaseLostError } from "./fixed-schedule-guards";
import { fixedDocumentId } from "./fixed-schedule-contracts";
import { assertFixedInvocation } from "./fixed-allocation";
import { materializeFixedDate } from "./fixed-materialization";
import { studioDate,shiftLocalDate } from "./fixed-setup-time";
import { readQuery } from "./firebase/reads";
const db=getAdminDb,period=900000,cursor=z.tuple([z.number().int().safe(),z.number().int().min(0).max(29),z.string().min(1)]);
type Lease={ref:DocumentReference;token:string;generation:number};
function owner(ref:DocumentReference){const p=ref.path.split("/");if(ref.firestore!==db()||p.length!==4||p[0]!=="studios"||p[2]!=="slotSeries")throw new Error("INVALID_FIXED_WORKER_OWNER");return {studioId:fixedDocumentId.parse(p[1]),seriesId:fixedDocumentId.parse(p[3])};}
async function claim(ref:DocumentReference):Promise<Lease|null>{const {studioId}=owner(ref);return closureTransaction(async tx=>{const [gate,row]=await Promise.all([readFixedGenerationGate(tx,studioId),tx.get(ref)]),w=row.data()?.work;if(!row.exists||!w||w.kind!=="materialization"||!["pending","processing"].includes(w.state)||!Number.isFinite(w.dueAtMs)||w.dueAtMs>Date.now()||!Number.isSafeInteger(w.generation)||w.generation<1||w.state==="processing"&&w.leaseExpiresAtMs>Date.now())return null;if(row.data()?.studioId!==studioId)throw new Error("FIXED_OWNER_INELIGIBLE");if(!gate.enabled){tx.update(ref,{"work.state":"pending","work.dueAtMs":Date.now()+period,"work.leaseToken":null,"work.leaseExpiresAtMs":null});return null;}const token=randomUUID(),until=Date.now()+120000;tx.update(ref,{"work.state":"processing","work.leaseToken":token,"work.leaseExpiresAtMs":until,"work.dueAtMs":until,"work.attempts":Number(w.attempts??0)+1});return {ref,token,generation:w.generation};});}
async function run(ref:DocumentReference,deadline:number){const lease=await claim(ref);if(!lease)return {status:"not_due",created:0};const {studioId,seriesId}=owner(ref);let created=0;
 try{for(let n=0;n<29&&Date.now()<deadline;n++){
  const result=await closureTransaction(async tx=>{const c=await readFixedOwnerLease(tx,lease),studio=await tx.get(db().doc(`studios/${studioId}`)),tz=String(studio.data()?.timezone),raw=c.owner.data()?.work?.cursor,v=raw?cursor.parse(JSON.parse(raw)):[Date.now(),0,tz] as [number,number,string];
   if(v[2]!==tz)throw new Error("MATERIALIZATION_TIMEZONE_CHANGED");
   if(v[1]>=29)return "finish";
   const date=shiftLocalDate(studioDate(new Date(v[0]),tz),v[1]),outcome=await materializeFixedDate(tx,{studioId,studio,seriesId,date,runNow:new Date(v[0]),fence:c.checkLease,actorUid:"system:fixed"});c.checkLease();tx.update(ref,{"work.cursor":JSON.stringify([v[0],v[1]+1,tz])});return outcome;
  });if(result==="created")created++;if(result==="finish")break;
 }
 await closureTransaction(async tx=>{const c=await readFixedOwnerLease(tx,lease),raw=c.owner.data()!.work.cursor,v=raw?cursor.parse(JSON.parse(raw)):null,studio=await tx.get(db().doc(`studios/${studioId}`)),latest=await tx.get(ref.collection("revisions").orderBy("revision","desc").limit(1)),value=latest.docs[0]?.data(),today=studioDate(new Date(),String(studio.data()?.timezone)),done=Boolean(v&&v[1]>=29),inactive=value&&value.startsOn<=today&&(value.status!=="active"||value.endsOn&&value.endsOn<today);c.checkLease();tx.update(ref,{"work.state":done&&inactive?"complete":"pending","work.cursor":done?null:raw??null,"work.leaseToken":null,"work.leaseExpiresAtMs":null,"work.dueAtMs":Date.now()+(done&&v&&Date.now()-v[0]<period?period:0),"work.lastError":FieldValue.delete()});});return {status:"processed",created};
 }catch(e){if(e instanceof FixedWorkerLeaseLostError||e instanceof Error&&e.message==="FIXED_GENERATION_DISABLED")return {status:"superseded",created};await closureTransaction(async tx=>{const c=await readFixedOwnerLease(tx,lease);c.checkLease();tx.update(ref,{"work.state":"pending","work.leaseToken":null,"work.leaseExpiresAtMs":null,"work.dueAtMs":Date.now()+60000,"work.lastError":"fixed_materialization_failed",...(e instanceof Error&&e.message==="MATERIALIZATION_TIMEZONE_CHANGED"?{"work.cursor":null}:{})});}).catch(()=>undefined);return {status:"failed",created};}
}
export async function processFixedMaterialization(authorization:string,options:{studioId?:string;deadlineMs?:number;maxOwners?:number}={}){
 assertFixedInvocation(authorization);const deadline=options.deadlineMs??Date.now()+40000;
 const studios=options.studioId?{docs:[await readQuery(db().doc(`studios/${fixedDocumentId.parse(options.studioId)}`))].filter(d=>d.exists&&d.data()?.status==="active"&&d.data()?.fixedScheduleGenerationEnabled===true&&d.data()?.fixedSeriesSweep?.state==="pending"&&d.data()?.fixedSeriesSweep?.dueAtMs<=Date.now())}:await readQuery(db().collection("studios").where("status","==","active").where("fixedScheduleGenerationEnabled","==",true).where("fixedSeriesSweep.state","==","pending").where("fixedSeriesSweep.dueAtMs","<=",Date.now()).orderBy("fixedSeriesSweep.dueAtMs").limit(10));
 for(const studio of studios.docs){if(Date.now()>=deadline)break;await closureTransaction(async tx=>{
  const gate=await readFixedGenerationGate(tx,studio.id);if(!gate.enabled)return;
  const sweep=gate.studio.data()?.fixedSeriesSweep;let q=studio.ref.collection("slotSeries").orderBy("__name__").limit(21);if(sweep?.cursor)q=q.startAfter(sweep.cursor);
  const rows=await tx.get(q);for(const row of rows.docs.slice(0,20)){if(row.data().studioId!==studio.id)throw new Error("FIXED_OWNER_INELIGIBLE");tx.update(row.ref,{"work.kind":"materialization","work.state":"pending","work.generation":FieldValue.increment(1),"work.attempts":0,"work.dueAtMs":Date.now(),"work.leaseToken":null,"work.leaseExpiresAtMs":null,"work.cursor":null});}
  tx.update(studio.ref,{"fixedSeriesSweep.state":rows.size>20?"pending":"complete","fixedSeriesSweep.cursor":rows.size>20?rows.docs[19].id:null});
 });}
 const base=options.studioId?db().collection(`studios/${fixedDocumentId.parse(options.studioId)}/slotSeries`):db().collectionGroup("slotSeries"),rows=await closureTransaction(tx=>tx.get(base.where("work.state","in",["pending","processing"]).where("work.dueAtMs","<=",Date.now()).orderBy("work.dueAtMs").limit(Math.max(1,Math.min(options.maxOwners??10,20))))),results=[];
 for(const r of rows.docs){if(Date.now()>=deadline)break;try{results.push(await run(r.ref,deadline));}catch{results.push({status:"failed",created:0});}}return results;
}
