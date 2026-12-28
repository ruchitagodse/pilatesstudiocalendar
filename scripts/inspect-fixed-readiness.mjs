// Read-only support tool. Explicit target confirmation prevents accidental default-project reads.
import { cert,initializeApp,deleteApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
const arg=name=>process.argv.find(v=>v.startsWith(`--${name}=`))?.slice(name.length+3);
const projectId=arg("project"),studioId=arg("studio");
if(!projectId||projectId!==process.env.FIREBASE_PROJECT_ID||!studioId||!/^[A-Za-z0-9_-]+$/.test(studioId))throw new Error("Explicit --project matching FIREBASE_PROJECT_ID and --studio are required.");
const app=initializeApp({projectId,...(!process.env.FIRESTORE_EMULATOR_HOST?{credential:cert({projectId,clientEmail:process.env.FIREBASE_CLIENT_EMAIL,privateKey:process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g,"\n")})}:{})});
try{
 const db=getFirestore(app),studio=db.doc(`studios/${studioId}`),row=await studio.get();if(!row.exists)throw new Error("Studio not found.");
 const data=row.data(),now=Date.now(),report={projectId,studioId,generationEnabled:data.status==="active"&&data.fixedScheduleGenerationEnabled===true,studioStatus:data.status,sweeps:{series:data.fixedSeriesSweep,allocation:data.fixedAllocationSweep},due:{}};
 for(const [collection,state,due] of [["slotSeries","work.state","work.dueAtMs"],["fixedSchedules","work.state","work.dueAtMs"],["slots","fixedClosure.state","fixedClosure.dueAtMs"],["bookingNotices","email.state","email.dueAtMs"]]){
  const rows=await studio.collection(collection).where(state,"in",["pending","processing"]).where(due,"<=",now).orderBy(due).limit(21).get();
  report.due[collection]={sampled:rows.size,atLeast21:rows.size===21,oldestDueAgeMs:rows.empty?0:Math.max(0,now-rows.docs[0].get(due)),sample:rows.docs.slice(0,20).map(r=>({id:r.id,state:r.get(state),dueAtMs:r.get(due),error:r.data().work?.lastError??r.data().fixedClosure?.lastError??null}))};
 }
 console.log(JSON.stringify(report,null,2));
}finally{await deleteApp(app);}
