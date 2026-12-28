import "server-only";
import { randomUUID } from "node:crypto";
import { FieldValue,type DocumentReference,type Transaction } from "firebase-admin/firestore";
import { z } from "zod";
import type { Principal } from "./auth/server";
import { getAdminAuth,getAdminDb } from "./firebase/admin";
import { readStudioActor } from "./transaction-authority";
import { closureTransaction,studioOperation } from "./studio-closure-operations";
import { studioOperationSchemas,type NoticeRow } from "./studio-closure-contracts";
import { bookingNoticeId } from "./studio-closures";
import { fixedDocumentId } from "./fixed-schedule-contracts";
import { assertFixedInvocation } from "./fixed-allocation";
import { sendCancellationEmail,type MailOutcome } from "./booking-notice-email";
const db=getAdminDb,noticeId=z.string().regex(/^[a-f0-9]{64}$/);
type Lease={ref:DocumentReference;token:string;generation:number;attempt:number};
export class NoticeLeaseLostError extends Error{constructor(){super("NOTICE_LEASE_LOST");}}
export function emailRetryDelay(attempt:number){return [60000,300000,1800000][attempt-1]??1800000;}
function scope(ref:DocumentReference,d:FirebaseFirestore.DocumentData){const p=ref.path.split("/");if(ref.firestore!==db()||p.length!==4||p[0]!=="studios"||p[2]!=="bookingNotices"||d.schemaVersion!==1||d.studioId!==p[1]||bookingNoticeId(p[1],d.operationId,d.bookingId,d.customerUid)!==ref.id)throw new Error("INVALID_NOTICE_OWNER");fixedDocumentId.parse(p[1]);return p[1];}
async function readLease(tx:Transaction,l:Lease){const row=await tx.get(l.ref),d=row.data();if(!d)throw new NoticeLeaseLostError();scope(l.ref,d);const e=d.email;const check=()=>{if(e?.state!=="processing"||e.leaseToken!==l.token||!l.token||e.generation!==l.generation||e.attempts!==l.attempt||!Number.isFinite(e.leaseExpiresAtMs)||e.leaseExpiresAtMs<=Date.now())throw new NoticeLeaseLostError();};check();return {row,data:d,email:e,check};}
async function claim(ref:DocumentReference):Promise<Lease|null>{return closureTransaction(async tx=>{
 const row=await tx.get(ref);if(!row.exists)return null;const d=row.data()!;scope(ref,d);const e=d.email;if(!["pending","processing"].includes(e?.state)||!Number.isSafeInteger(e.attempts)||e.attempts<0||e.attempts>4||!Number.isSafeInteger(e.generation)||e.generation<1||!Number.isFinite(e.dueAtMs)||e.dueAtMs>Date.now())return null;
 let attempt=e.attempts+1;let reclaim=false;
 if(e.state==="processing"){
  if(e.leaseExpiresAtMs>Date.now())return null;
  const prior=await tx.get(ref.collection("attempts").doc(String(e.attempts)));
  if(prior.data()?.state!=="prepared") {tx.update(ref,{"email.state":"uncertain","email.leaseToken":null,"email.leaseExpiresAtMs":null,"email.lastError":"interrupted_dispatch",attention:true});if(prior.exists)tx.update(prior.ref,{state:"uncertain",recoveredAt:FieldValue.serverTimestamp()});return null;}
  attempt=e.attempts;reclaim=true; // Proven pre-dispatch interruption: reclaim this attempt, no extra retry.
 }
 if(attempt>4){tx.update(ref,{"email.state":"failed",attention:true});return null;}
 const attemptRef=ref.collection("attempts").doc(String(attempt));const existing=await tx.get(attemptRef);if(!reclaim&&existing.exists)throw new Error("NOTICE_ATTEMPT_CONFLICT");
 const token=randomUUID(),until=Date.now()+120000;
 tx.update(ref,{"email.state":"processing","email.attempts":attempt,"email.leaseToken":token,"email.leaseExpiresAtMs":until,"email.dueAtMs":until});
 if(reclaim)tx.update(attemptRef,{token,reclaimedAt:FieldValue.serverTimestamp()});else tx.create(attemptRef,{state:"prepared",attempt,token,preparedAt:FieldValue.serverTimestamp()});return {ref,token,generation:e.generation,attempt};
 });}
export async function settleCancellationEmail(l:Lease,outcome:MailOutcome){return closureTransaction(async tx=>{
 const c=await readLease(tx,l),attempt=await tx.get(l.ref.collection("attempts").doc(String(l.attempt)));if(attempt.data()?.token!==l.token)throw new NoticeLeaseLostError();c.check();
 const state=outcome.status==="failed"?(l.attempt<4?"pending":"failed"):outcome.status;
 tx.update(l.ref,{"email.state":state,"email.leaseToken":null,"email.leaseExpiresAtMs":null,"email.dueAtMs":Date.now()+emailRetryDelay(l.attempt),"email.lastError":outcome.status==="submitted"?null:outcome.code,attention:outcome.status!=="submitted",...(outcome.status==="submitted"?{"email.submittedAt":FieldValue.serverTimestamp()}:{} )});
 tx.update(attempt.ref,{state:outcome.status,code:outcome.code,completedAt:FieldValue.serverTimestamp()});
 tx.create(db().doc(`studios/${c.data.studioId}/auditEvents/cancellation-email-${l.ref.id}-${l.attempt}`),{action:"booking.cancellation_email",actorUid:"system:booking-notice",targetId:l.ref.id,result:outcome.status,after:{attempt:l.attempt,code:outcome.code},createdAt:FieldValue.serverTimestamp()});
 });}
async function deliver(ref:DocumentReference){const lease=await claim(ref);if(!lease)return "not_due";
 let dispatch=false;
 try{
  const before=await closureTransaction(tx=>readLease(tx,lease));let recipient=before.email.recipient;
  if(!z.email().safeParse(recipient).success)recipient=(await getAdminAuth().getUser(before.data.customerUid)).email;
  if(!z.email().safeParse(recipient).success){await settleCancellationEmail(lease,{status:"failed",code:"recipient_unavailable"});return "failed";}
  const send=await closureTransaction(async tx=>{const c=await readLease(tx,lease),attempt=await tx.get(ref.collection("attempts").doc(String(lease.attempt)));if(attempt.data()?.state!=="prepared"||attempt.data()?.token!==lease.token)throw new NoticeLeaseLostError();c.check();tx.update(ref,{"email.recipient":recipient});tx.update(attempt.ref,{state:"sending",dispatchedAt:FieldValue.serverTimestamp()});return {noticeId:ref.id,recipient:String(recipient),studioName:String(c.data.studioName),message:String(c.data.message),reason:String(c.data.reason)};});
  dispatch=true;const outcome=await sendCancellationEmail(send);await settleCancellationEmail(lease,outcome);return outcome.status;
 }catch(error){if(error instanceof NoticeLeaseLostError)return "superseded";await settleCancellationEmail(lease,{status:dispatch?"uncertain":"failed",code:dispatch?"dispatch_result_unconfirmed":"recipient_lookup_failed"}).catch(()=>undefined);return dispatch?"uncertain":"failed";}
}
export async function processStudioNotices(p:Principal){const a=await closureTransaction(tx=>readStudioActor(tx,p,["owner","staff"],"FORBIDDEN_STUDIO_CLOSURE")),rows=await closureTransaction(tx=>tx.get(db().collection(`studios/${a.studioId}/bookingNotices`).where("email.state","in",["pending","processing"]).where("email.dueAtMs","<=",Date.now()).orderBy("email.dueAtMs").limit(10)));const results=[];const deadline=Date.now()+40000;for(const r of rows.docs){if(Date.now()>=deadline)break;results.push(await deliver(r.ref));}return results;}
export async function processCancellationNotices(authorization:string,options:{studioId?:string;deadlineMs?:number;maxOwners?:number}={}){assertFixedInvocation(authorization);const base=options.studioId?db().collection(`studios/${fixedDocumentId.parse(options.studioId)}/bookingNotices`):db().collectionGroup("bookingNotices"),rows=await closureTransaction(tx=>tx.get(base.where("email.state","in",["pending","processing"]).where("email.dueAtMs","<=",Date.now()).orderBy("email.dueAtMs").limit(Math.min(options.maxOwners??10,10))));const results=[];const deadline=options.deadlineMs??Date.now()+40000;for(const r of rows.docs){if(Date.now()>=deadline)break;try{results.push(await deliver(r.ref));}catch{results.push("failed");}}return results;}
export async function reconcileNotice(p:Principal,raw:unknown,op:string){const i=studioOperationSchemas["notice.reconcile"].parse(raw);return studioOperation(p,"notice.reconcile",i,op,async(tx,a)=>{const ref=db().doc(`studios/${a.studioId}/bookingNotices/${i.noticeId}`),row=await tx.get(ref),d=row.data();if(!d)throw new Error("CLOSURE_TARGET_NOT_FOUND");scope(ref,d);if(d.email.state!=="uncertain"||d.email.attempts!==i.attempt)throw new Error("NOTICE_REVIEW_CHANGED");const submitted=i.outcome==="confirmed_submitted";tx.update(ref,{"email.state":submitted?"submitted":i.attempt<4?"pending":"failed","email.generation":FieldValue.increment(1),"email.leaseToken":null,"email.leaseExpiresAtMs":null,"email.dueAtMs":Date.now()+emailRetryDelay(i.attempt),"email.lastError":submitted?null:"confirmed_failed_by_staff",attention:!submitted});tx.update(ref.collection("attempts").doc(String(i.attempt)),{state:submitted?"submitted":"failed",reviewedBy:p.uid,reviewedAt:FieldValue.serverTimestamp(),reviewReason:i.reason});tx.create(db().doc(`studios/${a.studioId}/auditEvents/notice-review-${op}`),{action:"booking.cancellation_email_reviewed",actorUid:p.uid,targetId:i.noticeId,result:"success",after:i,createdAt:FieldValue.serverTimestamp()});return {noticeId:i.noticeId};});}
function dto(row:FirebaseFirestore.QueryDocumentSnapshot):NoticeRow{const d=row.data();scope(row.ref,d);return {id:row.id,customerUid:String(d.customerUid),bookingId:String(d.bookingId),message:String(d.message),outcome:String(d.creditOutcome),emailStatus:String(d.email.state),attempts:Number(d.email.attempts),dueAtMs:Number(d.email.dueAtMs),attention:Boolean(d.attention),replacementId:d.replacementId??null};}
export async function noticePage(p:Principal,options:{staff?:boolean;after?:string}={}){return closureTransaction(async tx=>{
 const a=await readStudioActor(tx,p,options.staff?["owner","staff"]:["customer"],"FORBIDDEN_STUDIO_CLOSURE");let query=db().collection(`studios/${a.studioId}/bookingNotices`).where(options.staff?"attention":"customerUid","==",options.staff?true:p.uid).orderBy("createdAt","desc").orderBy("__name__","desc").limit(21);
 if(options.after){const cursor=await tx.get(db().doc(`studios/${a.studioId}/bookingNotices/${noticeId.parse(options.after)}`));if(!cursor.exists||(options.staff?cursor.data()?.attention!==true:cursor.data()?.customerUid!==p.uid))throw new Error("INVALID_NOTICE_CURSOR");query=query.startAfter(cursor);}
 const rows=await tx.get(query);return {rows:rows.docs.slice(0,20).map(dto),next:rows.size>20?rows.docs[19].id:null};
 });}
