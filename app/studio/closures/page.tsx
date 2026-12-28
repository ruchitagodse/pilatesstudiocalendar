import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { requireWorkspace } from "@/lib/auth/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { readQuery } from "@/lib/firebase/reads";
import { closureRows,previewStudioClosure } from "@/lib/studio-closures";
import { noticePage } from "@/lib/booking-notices";
import { CancellationEmailAttention,StudioClosureProgress,StudioClosureReview } from "@/app/components/studio-closure-panel";
import styles from "@/app/components/studio-closure.module.css";
export default async function StudioClosuresPage({searchParams}:{searchParams:Promise<{slot?:string;after?:string}>}){
 await connection();let p;try{p=await requireWorkspace("/studio");}catch{redirect("/access-denied");}const q=await searchParams;
 const [rows,notices,trainers]=await Promise.all([closureRows(p,q.slot),noticePage(p,{staff:true,after:q.after}),readQuery(getAdminDb().collection(`studios/${p.studioId}/members`).where("roles","array-contains","trainer").where("status","==","active"))]);
 const choices=trainers.docs.map(t=>({id:t.id,name:String(t.data().displayName??"Trainer")}));let preview=null,error="";if(q.slot)try{preview=await previewStudioClosure(p,q.slot);}catch{error="That session could not be reviewed in your studio. Refresh or return to Schedule.";}
 return <main className={styles.page}><header className={styles.header}><Link href="/studio/schedule" className={styles.back}>← Back to Schedule</Link><h1>Studio cancellation and recovery</h1><p>Review session impact, follow cancellation progress, and manage email delivery.</p></header><section className={styles.panel} aria-labelledby="closure-session-heading"><h2 id="closure-session-heading">Review a session</h2><form className={styles.form}><label>Session ID<input name="slot" required defaultValue={q.slot}/></label><button>Review cancellation impact</button></form></section>{error&&<p role="alert">{error}</p>}{preview&&<StudioClosureReview key={preview.fingerprint} preview={preview} trainers={choices}/>}<StudioClosureProgress rows={rows} trainers={choices}/><CancellationEmailAttention rows={notices.rows}/>{notices.next&&<Link href={`?after=${encodeURIComponent(notices.next)}`}>More email failures and uncertain results</Link>}</main>;
}
