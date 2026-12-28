import "server-only";
import type { DocumentReference,DocumentSnapshot,Transaction } from "firebase-admin/firestore";
import { getAdminDb } from "./firebase/admin";
export type ClosureLease={ref:DocumentReference;token:string;generation:number};
export class ClosureLeaseLostError extends Error{constructor(){super("STUDIO_CLOSURE_LEASE_LOST");}}
export async function readClosureLease(tx:Transaction,studioId:string,slot:DocumentSnapshot,lease:ClosureLease){
 if(lease.ref.firestore!==getAdminDb()||lease.ref.path!==slot.ref.path||slot.ref.parent.path!==`studios/${studioId}/slots`)throw new ClosureLeaseLostError();
 const current=await tx.get(lease.ref),d=current.data(),c=d?.fixedClosure;
 const check=()=>{if(!current.exists||d?.status!=="cancelled"||c?.schemaVersion!==1||c?.state!=="processing"||!lease.token||c.leaseToken!==lease.token||!Number.isSafeInteger(lease.generation)||lease.generation<1||c.generation!==lease.generation||!Number.isFinite(c.leaseExpiresAtMs)||c.leaseExpiresAtMs<=Date.now())throw new ClosureLeaseLostError();};check();return {slot:current,closure:c,check};
}
