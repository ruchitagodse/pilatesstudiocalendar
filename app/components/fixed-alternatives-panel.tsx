"use client";
import { useRef,useState } from "react";
import Link from "next/link";
import type { AlternativeChoice,AlternativePage,FixedOccurrencePage,FixedOccurrenceView } from "@/lib/fixed-alternative-contracts";
import { confirmAlternativeAction,loadAlternativesAction,loadFixedOccurrencesAction,prepareAlternativeAction } from "@/app/fixed-alternative-actions";
import styles from "./fixed-setup.module.css";

function Session({choice}:{choice:AlternativeChoice}){return <><strong>{choice.className}</strong><p>{choice.localDate} · {choice.startTime}–{choice.endTime} ({choice.timezone})<br/>Trainer: {choice.trainerName}<br/>{choice.alreadyBooked?"Already booked: link your existing reservation":`${choice.available} places currently available`}{choice.preferred?" · Same day and class":""}</p></>;}
export function AlternativeConfirmationFields({row,selected,hasWaitlist,busy}:{row:FixedOccurrenceView;selected:AlternativeChoice;hasWaitlist:boolean;busy:boolean}){return <fieldset className={styles.wide} disabled={busy}><legend>Confirm alternative session</legend><Session choice={selected}/><p>This replaces only the unresolved occurrence on {row.localDate} at {row.startTime}. Your weekly pattern is unchanged.</p>{hasWaitlist&&<><label><input name="withdrawOriginal" type="checkbox"/>Also withdraw my original session waitlist entry</label><p>If unchecked, that entry stays active. Later promotion may create another independent booking and reserve another membership session.</p></>}<label><input name="confirmed" type="checkbox" required/>I confirm this selected alternative session.</label></fieldset>;}
function Offer({row}:{row:FixedOccurrenceView}){
  const [page,setPage]=useState<AlternativePage|null>(null),[selected,setSelected]=useState<AlternativeChoice|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[success,setSuccess]=useState("");
  const operations=useRef(new Map<string,string>());
  async function load(more=false){setBusy(true);setError("");setSelected(null);try{const r=await loadAlternativesAction(row.id,more?page?.next??undefined:undefined);if("page" in r){setPage(previous=>more&&previous?{...r.page,choices:[...previous.choices,...r.page.choices.filter(c=>!previous.choices.some(old=>old.id===c.id))]}:r.page);}else setError(r.error);}catch{setError("Alternative lookup failed. Refresh to try again; availability has not been reserved.");}finally{setBusy(false);}}
  return <div>
    <button type="button" disabled={busy} onClick={()=>load()}>{busy?"Checking available sessions…":page?"Refresh alternatives":"Find alternatives"}</button>
    {error&&<p role="alert" className={styles.error}>{error}</p>}{success&&<p role="status" className={styles.success}>{success}</p>}
    {page&&<>
      <p role="status">{page.status==="open"?`Choose and confirm before ${new Date(page.deadlineMs!).toLocaleString("en-GB",{timeZone:row.timezone})} (${row.timezone}).`:page.status==="fulfilled"||page.status==="accepted"?"This occurrence already has a booking.":`This offer is ${page.status}.`}</p>
      {page.status==="open"?<>
        <p>Availability is advisory. Viewing or selecting a session holds no place and uses no membership sessions. Your future weekly pattern stays unchanged.</p>
        {!page.canReserve&&<p>No sessions are available for a new reservation. You may link an eligible booking you already hold.</p>}
        {!page.choices.length&&<p role="status">{page.next?"No suitable sessions on this page. Continue looking or refresh.":"No suitable alternatives are currently available. Refresh while this offer remains open, or book flexibly."}</p>}
        <ul>{page.choices.map(choice=><li key={choice.id}><Session choice={choice}/><button type="button" disabled={busy} onClick={()=>{setSelected(choice);setError("");}}>Review {choice.className} on {choice.localDate} at {choice.startTime}</button></li>)}</ul>
        {page.next&&<button type="button" disabled={busy} onClick={()=>load(true)}>More available sessions</button>}
        {selected&&<form className={styles.form} key={`${selected.id}:${page.waitlistCycle}`} action={async form=>{
          const withdrawOriginal=form.get("withdrawOriginal")==="on",input={occurrenceId:row.id,targetSlotId:selected.id,confirmed:true as const,withdrawOriginal,waitlistCycle:withdrawOriginal?page.waitlistCycle:null};
          if(form.get("confirmed")!=="on"){setError("Confirm the selected session before booking.");return;}
          setBusy(true);setError("");const key=JSON.stringify([row.id,selected.id,withdrawOriginal,input.waitlistCycle]);
          try{let op=operations.current.get(key);if(!op){const prepared=await prepareAlternativeAction(input);if(!("operationId" in prepared)){setError(prepared.error);setSelected(null);return;}op=prepared.operationId;operations.current.set(key,op);}const result=await confirmAlternativeAction(input,op);if("result" in result){setSuccess(`Confirmation recorded. Current booking status: ${result.result.bookingStatus}.`);setPage({...page,status:"accepted",choices:[],next:null});setSelected(null);}else{operations.current.delete(key);setError(result.error);setSelected(null);}}catch{setError("The result could not be confirmed. Retry this same confirmation to check its recorded result.");}finally{setBusy(false);}
        }}><AlternativeConfirmationFields row={row} selected={selected} hasWaitlist={Boolean(page.waitlistCycle)} busy={busy}/><button disabled={busy}>{busy?"Confirming…":selected.alreadyBooked?"Confirm and link existing booking":"Confirm alternative booking"}</button><button type="button" disabled={busy} onClick={()=>setSelected(null)}>Back to alternatives</button></form>}
      </>:<Link href="/customer">Browse flexible sessions</Link>}
    </>}
  </div>;
}
export function FixedAlternativesPanel({initial,staff=false}:{initial:FixedOccurrencePage;staff?:boolean}){
  const [page,setPage]=useState(initial),[busy,setBusy]=useState(false),[error,setError]=useState("");
  return <section className={styles.page} aria-label="Fixed schedule reservations and alternatives"><h2>Reserved sessions and alternatives</h2>
    {!page.rows.length&&<p>No fixed reservations or alternative offers yet. An approved weekly pattern alone does not confirm a place. Check Bookings for all confirmed sessions.</p>}
    {page.rows.map(row=><article className={styles.panel} key={row.id}><h3>{row.className} · {row.localDate}</h3><p>{row.startTime}–{row.endTime} ({row.timezone})</p><p>Offer: {row.offerStatus}. {row.bookingStatus?`Booking: ${row.bookingStatus}.`:row.generationReason?`Reservation: ${row.generationReason.replaceAll("_"," ")}.`:"Not reserved yet."}</p>{row.bookingSummary&&<p>Reserved session: {row.bookingSummary}</p>}{!staff&&!row.bookingId&&row.offerStatus==="open"?<Offer row={row}/>:!staff&&<Link href={row.bookingId?"/customer/bookings":"/customer"}>{row.bookingId?"Manage booking":"Browse flexible sessions"}</Link>}</article>)}
    {!staff&&page.next&&<button disabled={busy} type="button" onClick={async()=>{setBusy(true);try{const r=await loadFixedOccurrencesAction(page.next!);if("page" in r)setPage({rows:[...page.rows,...r.page.rows.filter(c=>!page.rows.some(old=>old.id===c.id))],next:r.page.next});else setError(r.error);}catch{setError("Unable to load reservation history. Try again.");}finally{setBusy(false);}}}>{busy?"Loading…":"More reservations"}</button>}
    {error&&<p role="alert">{error}</p>}
  </section>;
}
