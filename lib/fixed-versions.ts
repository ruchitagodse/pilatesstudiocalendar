import "server-only";
import type { Transaction,DocumentReference,DocumentSnapshot,DocumentData } from "firebase-admin/firestore";
/** Cache only reads in ONE transaction attempt; no request/global stale snapshots. */
export function fixedVersionReader(tx:Transaction){
 const owners=new Map<string,{rows:DocumentData[];after?:DocumentSnapshot;pages:number;complete:boolean}>();
 return async(ref:DocumentReference,date:string):Promise<DocumentData|null>=>{
  let state=owners.get(ref.path);if(!state){state={rows:[],pages:0,complete:false};owners.set(ref.path,state);}
  while(true){const match=state.rows.find(v=>v.startsOn<=date);if(match)return match;if(state.complete)return null;if(state.pages>=5)throw new Error("REVISION_REVIEW_REQUIRED");
   let q=ref.collection("revisions").orderBy("revision","desc").limit(20);if(state.after)q=q.startAfter(state.after);const page=await tx.get(q);state.rows.push(...page.docs.map(d=>d.data()));state.pages++;state.complete=page.size<20;state.after=page.docs.at(-1);
  }
 };
}
export async function effectiveFixedVersion(tx:Transaction,ref:DocumentReference,date:string){return fixedVersionReader(tx)(ref,date);}
