import "server-only";
import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { FieldValue, Timestamp, type DocumentData, type DocumentReference, type Transaction } from "firebase-admin/firestore";
import { getAdminAuth,getAdminDb } from "./firebase/admin";
import { readQuery,withFirestoreQuota } from "./firebase/reads";
import { retryClosedOperationTransaction } from "./operation-retry";
import { readFixedGenerationGate,readFixedOwnerLease,FixedWorkerLeaseLostError } from "./fixed-schedule-guards";
import { fixedDocumentId,fixedOccurrenceId,fixedSlotId,fixedOccurrenceSchema,fixedScheduleSchema,fixedSeriesSchema,fixedBookingId,fixedReservationOperationId,assertFixedIdentity,type FixedOccurrence } from "./fixed-schedule-contracts";
import { effectiveFixedVersion,fixedVersionReader } from "./fixed-versions";
import { reviewedLocalInstant,shiftLocalDate,studioDate } from "./fixed-setup-time";
import { addCalendarDays } from "./subscription-lifecycle-logic";
import { readFixedBookingLink,wakeFixedCustomer } from "./fixed-booking-links";
import { prepareNewReservation,readHeldReservation } from "./reservation-accounting";
import { reconcileOwnedSubscription } from "./entitlements";
import { operationReceiptPath } from "./operation-receipts";
import { OperationIntentConflictError } from "./operation-intent";
import { tryRecoverWaitlistSlot } from "./waitlist-recovery";
import { enqueueWaitlistRecovery } from "./waitlist-recovery-tasks";

type Lease={ref:DocumentReference;token:string;generation:number};
type Candidate={identity:{schemaVersion:1;studioId:string;customerUid:string;seriesId:string;localDate:string};slotId:string;startsAtMs:number};
const db=getAdminDb,period=15*60_000;
const transaction=<T>(work:(tx:Transaction)=>Promise<T>)=>withFirestoreQuota(()=>retryClosedOperationTransaction(()=>db().runTransaction(work)));
export function assertFixedInvocation(authorization:string) {
  const secret=process.env.CRON_SECRET??"",expected=Buffer.from(`Bearer ${secret}`),actual=Buffer.from(authorization);
  if(secret.length<32||expected.length!==actual.length||!timingSafeEqual(expected,actual))throw new Error("FORBIDDEN_FIXED_WORKER");
}
function ownerPath(ref:DocumentReference) { const p=ref.path.split("/");if(p.length!==4||p[0]!=="studios"||p[2]!=="fixedSchedules"||ref.firestore!==db())throw new Error("INVALID_FIXED_WORKER_OWNER");return {studioId:fixedDocumentId.parse(p[1]),customerUid:fixedDocumentId.parse(p[3])}; }
function scope(data:DocumentData,studioId:string,customerUid:string) { if(data.studioId!==studioId||data.customerUid!==customerUid||data.schemaVersion!==1)throw new Error("FIXED_OWNER_INELIGIBLE"); }
export function automaticNoticeAllowed(startsAtMs:number,nowMs=Date.now()) { return startsAtMs-nowMs>=86_400_000; }
export function allocationCandidateOrder(a:Candidate,b:Candidate) { return a.startsAtMs-b.startsAtMs||(a.identity.seriesId<b.identity.seriesId?-1:a.identity.seriesId>b.identity.seriesId?1:0)||(fixedOccurrenceId(a.identity)<fixedOccurrenceId(b.identity)?-1:fixedOccurrenceId(a.identity)>fixedOccurrenceId(b.identity)?1:0); }
export function fixedDependencyFingerprint(studioId:string,root:DocumentData,pattern:DocumentData|null,series:DocumentData|null,slot:DocumentData|undefined,seriesId:string,timezone:string) {
  return createHash("sha256").update(JSON.stringify([studioId,root.customerUid,root.offerClosureRevision??0,root.activationStartsOn??null,Boolean(pattern?.selections?.some((s:{seriesId:string})=>s.seriesId===seriesId)),pattern?.boundSubscriptionId??null,pattern?.endsOn??null,series?.classId??null,series?.trainerUid??null,series?.weekday??null,series?.startTime??null,series?.endTime??null,series?.endsOn??null,timezone,slot?.classId??null,slot?.trainerUid??null,slot?.localDate??null,slot?.startTime??null,slot?.endTime??null,slot?.capacity??null,slot?.status??null])).digest("hex");
}
async function claim(ref:DocumentReference):Promise<Lease|null> {
  const {studioId,customerUid}=ownerPath(ref);
  return transaction(async tx=>{
    const [gate,owner]=await Promise.all([readFixedGenerationGate(tx,studioId),tx.get(ref)]);if(!gate.enabled||!owner.exists)return null;
    const d=owner.data()!;scope(d,studioId,customerUid);const w=d.work;
    if(!w||w.kind!=="allocation"||!["pending","processing"].includes(w.state)||!Number.isSafeInteger(w.generation)||w.generation<1||!Number.isFinite(w.dueAtMs)||w.dueAtMs>Date.now())return null;
    if(w.state==="processing"&&w.leaseExpiresAtMs>Date.now())return null;
    const token=randomUUID(),until=Date.now()+120_000;
    tx.update(ref,{"work.state":"processing","work.leaseToken":token,"work.leaseExpiresAtMs":until,"work.dueAtMs":until,"work.attempts":Number(w.attempts??0)+1});return {ref,token,generation:w.generation};
  });
}
async function readLease(tx:Transaction,lease:Lease) {
  const context=await readFixedOwnerLease(tx,lease);if(context.kind!=="allocation")throw new Error("INVALID_FIXED_WORKER_OWNER");
  scope(context.owner.data()!,context.studioId,context.ownerId);
  const [member,studio]=await Promise.all([tx.get(db().doc(`studios/${context.studioId}/members/${context.ownerId}`)),tx.get(db().doc(`studios/${context.studioId}`))]);
  return {...context,member,studio,root:context.owner.data()!};
}
async function settle(lease:Lease,failed=false,immediate=false) {
  try{return await transaction(async tx=>{
    const c=await readLease(tx,lease);c.checkLease();
    tx.update(lease.ref,{"work.state":["cancelled","expired","pending"].includes(c.root.status)?"complete":"pending","work.leaseToken":null,"work.leaseExpiresAtMs":null,"work.dueAtMs":Date.now()+(immediate?1000:failed?60_000:period),"work.lastError":failed?"fixed_allocation_failed":FieldValue.delete(),"work.cursor":null});return true;
  });}catch(e){if(e instanceof FixedWorkerLeaseLostError||e instanceof Error&&e.message==="FIXED_GENERATION_DISABLED")return false;throw e;}
}
async function plan(lease:Lease,runNow:Date) {
  return transaction(async tx=>{
    const version=fixedVersionReader(tx),c=await readLease(tx,lease),tz=String(c.studio.data()?.timezone),today=studioDate(runNow,tz),end=addCalendarDays(runNow,14,tz).getTime(),root=`studios/${c.studioId}`,candidates:Candidate[]=[],bindings=new Set<string>();
    const latest=await tx.get(lease.ref.collection("revisions").orderBy("revision","desc").limit(1));
    if(latest.docs[0]?.data().boundSubscriptionId)bindings.add(latest.docs[0].data().boundSubscriptionId);
    for(let day=0;day<=14;day++) {
      const date=shiftLocalDate(today,day);if(c.root.activationStartsOn&&date<c.root.activationStartsOn)continue;
      const value=await version(lease.ref,date);if(!value)continue;
      const pattern=fixedScheduleSchema.parse(value);scope(pattern,c.studioId,c.ownerId);
      if(pattern.endsOn&&date>pattern.endsOn)continue;
      if(pattern.boundSubscriptionId)bindings.add(pattern.boundSubscriptionId);
      if(pattern.selections.length>64)throw new Error("FIXED_CANDIDATE_BUDGET_EXCEEDED");
      for(const selection of pattern.selections) {
        const series=await version(db().doc(`${root}/slotSeries/${selection.seriesId}`),date);if(!series)continue;
        const v=fixedSeriesSchema.parse(series);if(v.studioId!==c.studioId)throw new Error("FIXED_OWNER_INELIGIBLE");
        if(v.weekday!==new Date(`${date}T12:00:00Z`).getUTCDay()||v.endsOn&&date>v.endsOn)continue;
        const identity={schemaVersion:1 as const,studioId:c.studioId,customerUid:c.ownerId,seriesId:selection.seriesId,localDate:date},slotId=fixedSlotId({schemaVersion:1,studioId:c.studioId,seriesId:selection.seriesId,localDate:date}),slot=await tx.get(db().doc(`${root}/slots/${slotId}`));
        let start:number;
        try{start=slot.exists?slot.data()!.startsAt.toMillis():reviewedLocalInstant(date,v.startTime,tz).getTime();}catch{continue;}
        if(start<=runNow.getTime()||start>=end)continue;
        candidates.push({identity,slotId,startsAtMs:start});if(candidates.length>128)throw new Error("FIXED_CANDIDATE_BUDGET_EXCEEDED");
      }
    }
    c.checkLease();return {candidates:candidates.sort(allocationCandidateOrder),bindings:[...bindings],revision:c.root.revision,timezone:tz,end};
  });
}
async function reconcileBinding(lease:Lease,subscriptionId:string) {
  return transaction(async tx=>{
    const c=await readLease(tx,lease);if(c.member.data()?.status!=="active"||!c.member.data()?.roles?.includes("customer"))return;
    const sub=await tx.get(db().doc(`studios/${c.studioId}/subscriptions/${fixedDocumentId.parse(subscriptionId)}`));
    if(!sub.exists||sub.data()?.customerUid!==c.ownerId)throw new Error("SUBSCRIPTION_OWNERSHIP_INVALID");
    c.checkLease();await reconcileOwnedSubscription(tx,c.studioId,c.ownerId,sub);
  });
}
async function reconcileOffers(lease:Lease) {
  // Complete bounded pages; offer cursor never advances candidate allocation order.
  let after:string|undefined;
  for(let page=0;page<5;page++) {
    const result=await transaction(async tx=>{
      const c=await readLease(tx,lease),root=`studios/${c.studioId}`;
      let q=db().collection(`${root}/fixedOccurrences`).where("identity.customerUid","==",c.ownerId).where("offer.status","==","open").orderBy("__name__").limit(21);
      if(after)q=q.startAfter(after);
      const rows=await tx.get(q),changes:Array<{ref:DocumentReference;value:FixedOccurrence}>=[];
      for(const row of rows.docs.slice(0,20)) {
        const value=fixedOccurrenceSchema.parse(row.data());if(value.identity.studioId!==c.studioId||value.identity.customerUid!==c.ownerId)throw new Error("FIXED_ATTRIBUTION_INVALID");
        const [p,s,slot]=await Promise.all([effectiveFixedVersion(tx,lease.ref,value.identity.localDate),effectiveFixedVersion(tx,db().doc(`${root}/slotSeries/${value.identity.seriesId}`),value.identity.localDate),tx.get(db().doc(`${root}/slots/${value.originalSlotId}`))]);
        const fingerprint=fixedDependencyFingerprint(c.studioId,c.root,p,s,slot.data(),value.identity.seriesId,String(c.studio.data()?.timezone));
        const status=c.root.status!=="active"||fingerprint!==value.offer.relevantFingerprint?"closed":Date.now()>=value.offer.deadlineMs!?"expired":null;
        if(status)changes.push({ref:row.ref,value:{...value,offer:{...value.offer,status}}});
      }
      c.checkLease();for(const change of changes)tx.set(change.ref,change.value);
      return {after:rows.docs[Math.min(rows.size,20)-1]?.id,more:rows.size>20};
    });
    if(!result.more)return;after=result.after;
  }
  // No financial work on an incompletely reviewed offer backlog; no hidden cursor.
  throw new Error("FIXED_OFFER_REVIEW_BUDGET_EXCEEDED");
}
async function allocate(lease:Lease,candidate:Candidate,planned:Awaited<ReturnType<typeof plan>>) {
  return transaction(async tx=>{
    const c=await readLease(tx,lease),root=`studios/${c.studioId}`;
    if(c.root.revision!==planned.revision||c.studio.data()?.timezone!==planned.timezone)throw new FixedWorkerLeaseLostError();
    const [patternValue,seriesValue,slot,stored,ownBookings]=await Promise.all([
      effectiveFixedVersion(tx,lease.ref,candidate.identity.localDate),effectiveFixedVersion(tx,db().doc(`${root}/slotSeries/${candidate.identity.seriesId}`),candidate.identity.localDate),tx.get(db().doc(`${root}/slots/${candidate.slotId}`)),tx.get(db().doc(`${root}/fixedOccurrences/${fixedOccurrenceId(candidate.identity)}`)),tx.get(db().collection(`${root}/bookings`).where("customerUid","==",c.ownerId).where("slotId","==",candidate.slotId).where("status","==","confirmed"))]);
    const ref=stored.ref;
    let occurrence:FixedOccurrence=stored.exists?fixedOccurrenceSchema.parse(stored.data()):fixedOccurrenceSchema.parse({identity:candidate.identity,originalSlotId:candidate.slotId,originalStartsAtMs:candidate.startsAtMs,generation:{disposition:"pending",originalBlocked:false,reason:null},offer:{status:"none",fullAtMs:null,deadlineMs:null,relevantFingerprint:null},fulfillment:{bookingId:null,subscriptionId:null}});
    assertFixedIdentity(candidate.identity,occurrence.identity);
    if(occurrence.fulfillment.bookingId)return "fulfilled";
    const existing=ownBookings.docs[0];
    if(existing&&(!existing.data().fixedOccurrenceId||existing.data().fixedOccurrenceId===ref.id)) {
      const data=existing.data(),subscription=await tx.get(db().doc(`${root}/subscriptions/${data.subscriptionId}`)),reservation=await tx.get(subscription.ref.collection("ledger").doc(data.reservationLedgerId));
      await readHeldReservation(tx,{studioId:c.studioId,booking:existing,slot,subscription,reservation});
      const link=await readFixedBookingLink(tx,{studioId:c.studioId,customerUid:c.ownerId,slot,bookingRef:existing.ref,bookingData:data,automatic:true});
      if(!link.linked)throw new Error("FIXED_ATTRIBUTION_INVALID");c.checkLease();link.stageCreated(subscription.id,`adopt-${ref.id}`);return "adopted";
    }
    if(occurrence.generation.originalBlocked)return "blocked";
    const defer=(reason:string,skip=false)=>{c.checkLease();occurrence={...occurrence,generation:{disposition:skip?"skipped":"deferred",originalBlocked:false,reason}};tx.set(ref,occurrence);return reason;};
    if(existing)return defer("booking_already_attributed");
    if(c.root.status!=="active")return defer("schedule_inactive");
    if(c.member.data()?.status!=="active"||!c.member.data()?.roles?.includes("customer"))return defer("membership_inactive");
    if(!patternValue||!seriesValue||!patternValue.selections?.some((s:{seriesId:string})=>s.seriesId===candidate.identity.seriesId))return defer("pattern_changed");
    const pattern=fixedScheduleSchema.parse(patternValue),series=fixedSeriesSchema.parse(seriesValue);scope(pattern,c.studioId,c.ownerId);
    if(series.studioId!==c.studioId)throw new Error("FIXED_OWNER_INELIGIBLE");
    if(series.weekday!==new Date(`${candidate.identity.localDate}T12:00:00Z`).getUTCDay()||series.endsOn&&candidate.identity.localDate>series.endsOn)return defer("pattern_changed",true);
    if(pattern.endsOn&&candidate.identity.localDate>pattern.endsOn||c.root.activationStartsOn&&candidate.identity.localDate<c.root.activationStartsOn)return defer("outside_effective_dates",true);
    const sub=await tx.get(db().doc(`${root}/subscriptions/${pattern.boundSubscriptionId}`)),ends=sub.data()?.effectiveEndsAt??sub.data()?.endsAt;
    if(!sub.exists||sub.data()?.customerUid!==c.ownerId)throw new Error("SUBSCRIPTION_OWNERSHIP_INVALID");
    if(sub.data()?.status!=="active"||typeof ends?.toMillis!=="function"||ends.toMillis()<=Date.now())return defer("subscription_ineligible");
    if(!slot.exists)return defer("missing_slot");
    const d=slot.data()!;assertFixedIdentity({schemaVersion:1,studioId:c.studioId,seriesId:candidate.identity.seriesId,localDate:candidate.identity.localDate},d.fixedIdentity);
    if(d.status!=="published"||d.fixedClosure!=null)return defer("slot_unavailable",true);
    const start=d.startsAt.toMillis(),end=d.endsAt.toMillis();
    if(start>=planned.end||start<=Date.now()||!automaticNoticeAllowed(start))return defer("automatic_notice");
    if(d.classId!==series.classId||d.trainerUid!==series.trainerUid||d.localDate!==candidate.identity.localDate||d.startTime!==series.startTime||d.endTime!==series.endTime||d.timezone!==planned.timezone||start!==reviewedLocalInstant(candidate.identity.localDate,series.startTime,planned.timezone).getTime()||end!==reviewedLocalInstant(candidate.identity.localDate,series.endTime,planned.timezone).getTime())return defer("configuration_review");
    const [exceptions,trainer]=await Promise.all([tx.get(db().collection(`${root}/scheduleExceptions`).where("localDate","==",candidate.identity.localDate).limit(101)),tx.get(db().doc(`${root}/members/${d.trainerUid}`))]);
    if(exceptions.size>100)throw new Error("FIXED_CANDIDATE_BUDGET_EXCEEDED");
    if(exceptions.docs.some(e=>e.data().scope==="studio"||e.data().scope==="series"&&e.data().scopeId===candidate.identity.seriesId||e.data().scope==="trainer"&&e.data().scopeId===d.trainerUid))return defer("studio_exception",true);
    if(trainer.data()?.status!=="active"||!trainer.data()?.roles?.includes("trainer"))return defer("trainer_unavailable",true);
    if(Number(d.confirmedBookingCount??0)>=Number(d.capacity??0)) {
      const fullAtMs=Date.now();occurrence={...occurrence,originalStartsAtMs:start,generation:{disposition:"blocked",originalBlocked:true,reason:"full"},offer:{status:"open",fullAtMs,deadlineMs:Math.min(fullAtMs+86_400_000,start),relevantFingerprint:fixedDependencyFingerprint(c.studioId,c.root,pattern,series,d,candidate.identity.seriesId,planned.timezone)}};
      c.checkLease();tx.set(ref,fixedOccurrenceSchema.parse(occurrence));return "full";
    }
    const [queue,recovery]=await Promise.all([tx.get(db().collection(`${root}/waitlists`).where("slotId","==",slot.id).where("status","==","active").limit(1)),tx.get(db().doc(`${root}/waitlistRecovery/${slot.id}`))]);
    if(!queue.empty||recovery.exists&&["pending","processing"].includes(recovery.data()?.state)) {if(!queue.empty&&(!recovery.exists||recovery.data()?.state==="complete")) {c.checkLease();enqueueWaitlistRecovery(tx,c.studioId,slot.id,"system:fixed");}return defer("queue_recovery");}
    if(Number(sub.data()?.availableCredits??0)<1)return defer("insufficient_sessions");
    const overlaps=await tx.get(db().collection(`${root}/bookings`).where("customerUid","==",c.ownerId).where("status","==","confirmed").where("slotEndsAt",">",Timestamp.fromMillis(start)).where("slotStartsAt","<",Timestamp.fromMillis(end)).limit(1));
    if(!overlaps.empty)return defer("customer_overlap");
    const operationId=fixedReservationOperationId(c.studioId,ref.id,sub.id),bookingId=fixedBookingId({studioId:c.studioId,occurrenceId:ref.id,operationId}),bookingRef=db().doc(`${root}/bookings/${bookingId}`),receiptRef=db().doc(operationReceiptPath({studioId:c.studioId},operationId));
    const intent=[c.studioId,c.ownerId,sub.id,slot.id,ref.id,bookingId],canonical=JSON.stringify(intent),receipt=(await tx.get(receiptRef)).data();
    if(receipt){if(receipt.schemaVersion!==1||receipt.operationId!==operationId||receipt.kind!=="fixed.reserve"||receipt.actorUid!=="system:fixed"||receipt.studioId!==c.studioId||receipt.canonical!==canonical||receipt.status!=="committed")throw new OperationIntentConflictError();throw new Error("FIXED_COMMITTED_ATTRIBUTION_MISSING");}
    const prepared=await prepareNewReservation(tx,{studioId:c.studioId,customerUid:c.ownerId,actorUid:"system:fixed",operationId,slot,subscription:sub,bookingRef,automaticFixed:true});
    if(!prepared.fixedLink.linked)throw new Error("FIXED_ATTRIBUTION_INVALID");
    c.checkLease();if(!automaticNoticeAllowed(start))return defer("automatic_notice");
    prepared.stage();tx.create(receiptRef,{schemaVersion:1,operationId,studioId:c.studioId,actorUid:"system:fixed",kind:"fixed.reserve",canonical,request:{customerUid:c.ownerId,subscriptionId:sub.id,slotId:slot.id,occurrenceId:ref.id,bookingId},context:{subscriptionId:sub.id},result:{bookingId},status:"committed",provenance:"new",committedAt:FieldValue.serverTimestamp()});
    tx.create(db().doc(`${root}/auditEvents/fixed-${operationId}`),{action:"booking.confirmed",actorUid:"system:fixed",targetId:bookingId,createdAt:FieldValue.serverTimestamp(),result:"success",after:{slotId:slot.id,subscriptionId:sub.id,occurrenceId:ref.id}});
    tx.create(db().doc(`${root}/auditEvents/fixed-credit-${operationId}`),{action:"credit.reserved",actorUid:"system:fixed",targetId:sub.id,createdAt:FieldValue.serverTimestamp(),result:"success",after:{bookingId,amount:-1,balanceAfter:prepared.balanceAfter}});return "booked";
  });
}

/** Trusted internal runner; no route, cron configuration or production setter is installed. */
export async function processFixedCustomer(authorization:string,ref:DocumentReference,deadlineMs=Date.now()+40000) {return runCustomer(authorization,ref,3,deadlineMs);}
async function activeAccount(uid:string) {
  try{return !(await getAdminAuth().getUser(uid)).disabled;}catch(error){if(typeof error==="object"&&error!==null&&"code" in error&&error.code==="auth/user-not-found")return false;throw error;}
}
async function deferUnavailableOwner(ref:DocumentReference,reason:string) {
  const {studioId,customerUid}=ownerPath(ref);
  await transaction(async tx=>{const owner=await tx.get(ref);if(!owner.exists||owner.data()?.work?.kind!=="allocation")return;scope(owner.data()!,studioId,customerUid);
    tx.update(ref,{"work.state":"pending","work.generation":FieldValue.increment(1),"work.leaseToken":null,"work.leaseExpiresAtMs":null,"work.dueAtMs":Date.now()+period,"work.lastError":reason});});
}
async function expireFixedSchedule(lease:Lease) {
  return transaction(async tx=>{
    const c=await readLease(tx,lease);if(!["active","paused"].includes(c.root.status))return false;
    const versions=await tx.get(lease.ref.collection("revisions").orderBy("revision","desc").limit(101)),today=studioDate(new Date(),String(c.studio.data()?.timezone));
    if(versions.empty)return false;
    const rows=versions.docs.map(d=>d.data());
    if(rows.length>100&&rows[0].startsOn>today)return false; // insufficient proof: never expire a future approval from an old snapshot
    const relevant=new Set<string>();
    for(const point of [today,...rows.slice(0,100).map(v=>v.startsOn as string)]) {
      const date=[today,point,c.root.activationStartsOn??today].sort().at(-1)!;
      const version=rows.find(v=>v.startsOn<=date);
      if(version&&(!version.endsOn||version.endsOn>=date))relevant.add(version.boundSubscriptionId);
    }
    for(const id of relevant) {
      const sub=await tx.get(db().doc(`studios/${c.studioId}/subscriptions/${fixedDocumentId.parse(id)}`));
      if(!sub.exists||sub.data()?.customerUid!==c.ownerId)throw new Error("SUBSCRIPTION_OWNERSHIP_INVALID");
      const ends=sub.data()?.effectiveEndsAt??sub.data()?.endsAt;
      if(["active","paused"].includes(sub.data()?.status)&&typeof ends?.toMillis==="function"&&ends.toMillis()>Date.now())return false;
      if(sub.data()?.status!=="inactive"&&!(sub.data()?.status==="active"&&typeof ends?.toMillis==="function"&&ends.toMillis()<=Date.now()))return false;
    }
    c.checkLease();tx.update(lease.ref,{status:"expired",expiryReason:relevant.size?"subscription_inactive":"schedule_end",offerClosureRevision:FieldValue.increment(1)});wakeFixedCustomer(tx,c.owner);
    tx.create(db().doc(`studios/${c.studioId}/auditEvents/${randomUUID()}`),{action:"fixed.schedule_expired",actorUid:"system:fixed",targetId:c.ownerId,createdAt:FieldValue.serverTimestamp(),result:"success"});return true;
  });
}
async function runCustomer(authorization:string,ref:DocumentReference,restarts:number,deadlineMs:number):Promise<{status:string;booked:number;outcomes?:Record<string,number>}> {
  assertFixedInvocation(authorization);const {studioId,customerUid}=ownerPath(ref);
  const gate=await transaction(tx=>readFixedGenerationGate(tx,studioId));if(!gate.enabled){await deferUnavailableOwner(ref,"generation_disabled");return {status:"disabled",booked:0};}
  if(!await activeAccount(customerUid)) {
    await deferUnavailableOwner(ref,"account_unavailable");
    return {status:"account_disabled",booked:0};
  }
  const lease=await claim(ref);if(!lease)return {status:"not_due",booked:0};
  let booked=0;const outcomes:Record<string,number>={};
  try {
    await reconcileOffers(lease);const runNow=new Date(),planned=await plan(lease,runNow),deadline=Math.min(deadlineMs,Date.now()+40_000);
    for(const binding of planned.bindings)await reconcileBinding(lease,binding);
    for(const candidate of planned.candidates) {
      if(Date.now()>=deadline){await settle(lease,false,true);return {status:"pending",booked,outcomes};}
      await tryRecoverWaitlistSlot(studioId,candidate.slotId);
      if(!await activeAccount(customerUid)){await settle(lease,true);return {status:"account_disabled",booked,outcomes};}
      const result=await allocate(lease,candidate,planned);outcomes[result]=(outcomes[result]??0)+1;if(result==="booked")booked++;
    }
    if(await expireFixedSchedule(lease))return {status:"expired",booked,outcomes};
    await settle(lease);return {status:"processed",booked,outcomes};
  } catch(error) {
    if(error instanceof FixedWorkerLeaseLostError){if(!booked&&restarts>0)return runCustomer(authorization,ref,restarts-1,deadlineMs);return {status:"superseded",booked,outcomes};}
    if(error instanceof Error&&error.message==="FIXED_GENERATION_DISABLED")return {status:"superseded",booked,outcomes};
    await settle(lease,true).catch(()=>undefined);throw error;
  }
}

export async function processFixedAllocations(authorization:string,options:{studioId?:string;deadlineMs?:number;maxOwners?:number}={}) {
  assertFixedInvocation(authorization);
  // Durable coalesced Studio changes fan out in bounded, transactionally checkpointed pages.
  const studios=options.studioId?{docs:[await readQuery(db().doc(`studios/${fixedDocumentId.parse(options.studioId)}`))].filter(d=>d.exists&&d.data()?.status==="active"&&d.data()?.fixedScheduleGenerationEnabled===true&&d.data()?.fixedAllocationSweep?.state==="pending"&&d.data()?.fixedAllocationSweep?.dueAtMs<=Date.now())}:await readQuery(db().collection("studios").where("status","==","active").where("fixedScheduleGenerationEnabled","==",true).where("fixedAllocationSweep.state","==","pending").where("fixedAllocationSweep.dueAtMs","<=",Date.now()).orderBy("fixedAllocationSweep.dueAtMs").limit(10));
  for(const studio of studios.docs){if(Date.now()>=(options.deadlineMs??Infinity))break;await transaction(async tx=>{
    const gate=await readFixedGenerationGate(tx,studio.id);if(!gate.enabled)return;
    const sweep=gate.studio.data()?.fixedAllocationSweep;let query=studio.ref.collection("fixedSchedules").orderBy("__name__").limit(21);if(sweep?.cursor)query=query.startAfter(sweep.cursor);
    const rows=await tx.get(query);for(const owner of rows.docs.slice(0,20)){scope(owner.data(),studio.id,owner.id);wakeFixedCustomer(tx,owner);}
    tx.update(studio.ref,{"fixedAllocationSweep.state":rows.size>20?"pending":"complete","fixedAllocationSweep.cursor":rows.size>20?rows.docs[19].id:null});
  });
  }
  const base=options.studioId?db().collection(`studios/${fixedDocumentId.parse(options.studioId)}/fixedSchedules`):db().collectionGroup("fixedSchedules");
  const rows=await readQuery(base.where("work.state","in",["pending","processing"]).where("work.dueAtMs","<=",Date.now()).orderBy("work.dueAtMs").limit(Math.min(options.maxOwners??20,20)));
  const results=[];const deadline=options.deadlineMs??Date.now()+45_000;
  for(const owner of rows.docs){if(Date.now()>=deadline)break;try{results.push(await processFixedCustomer(authorization,owner.ref,deadline));}catch{await deferUnavailableOwner(owner.ref,"fixed_allocation_failed").catch(()=>undefined);results.push({status:"failed",booked:0});}}
  return results;
}
