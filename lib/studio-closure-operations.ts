import "server-only";
import { randomUUID } from "node:crypto";
import { FieldValue,type Transaction } from "firebase-admin/firestore";
import { z } from "zod";
import type { Principal } from "./auth/server";
import { getAdminDb } from "./firebase/admin";
import { withFirestoreQuota } from "./firebase/reads";
import { retryClosedOperationTransaction } from "./operation-retry";
import { readStudioActor } from "./transaction-authority";
import { operationReceiptPath } from "./operation-receipts";
import { LegacyOperationIntentUnverifiableError,OperationIntentConflictError } from "./operation-intent";
import { studioCanonical,studioOperationSchemas,type StudioOperationKind } from "./studio-closure-contracts";
export const closureTransaction=<T>(fn:(tx:Transaction)=>Promise<T>)=>withFirestoreQuota(()=>retryClosedOperationTransaction(()=>getAdminDb().runTransaction(fn)));
export async function issueStudioOperation(p:Principal,kind:StudioOperationKind,raw:unknown){
 const input=studioOperationSchemas[kind].parse(raw) as Record<string,unknown>,op=randomUUID();
 await closureTransaction(async tx=>{const a=await readStudioActor(tx,p,["owner","staff"],"FORBIDDEN_STUDIO_CLOSURE"),targetId=String(input.slotId??input.noticeId),target=await tx.get(getAdminDb().doc(`studios/${a.studioId}/${kind==="notice.reconcile"?"bookingNotices":"slots"}/${targetId}`));if(!target.exists)throw new Error("CLOSURE_TARGET_NOT_FOUND");tx.create(getAdminDb().doc(operationReceiptPath(p,op)),{schemaVersion:1,kind,operationId:op,studioId:a.studioId,actorUid:p.uid,canonical:studioCanonical(kind,input),request:input,context:{targetId},status:"issued",provenance:"new",issuedAt:FieldValue.serverTimestamp()});});return op;
}
export async function studioOperation<T>(p:Principal,kind:StudioOperationKind,input:Record<string,unknown>,op:string,fn:(tx:Transaction,a:Awaited<ReturnType<typeof readStudioActor>>)=>Promise<T>){
 z.string().uuid().parse(op);
 return closureTransaction(async tx=>{const a=await readStudioActor(tx,p,["owner","staff"],"FORBIDDEN_STUDIO_CLOSURE"),ref=getAdminDb().doc(operationReceiptPath(p,op)),r=(await tx.get(ref)).data();if(!r)throw new LegacyOperationIntentUnverifiableError();if(r.schemaVersion!==1||r.kind!==kind||r.operationId!==op||r.studioId!==a.studioId||r.actorUid!==p.uid||r.canonical!==studioCanonical(kind,input)||r.context?.targetId!==String(input.slotId??input.noticeId)||!["issued","committed"].includes(r.status))throw new OperationIntentConflictError();if(r.status==="committed")return r.result as T;const result=await fn(tx,a);tx.update(ref,{status:"committed",result,committedAt:FieldValue.serverTimestamp()});return result;});
}
