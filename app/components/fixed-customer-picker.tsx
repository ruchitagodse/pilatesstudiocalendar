"use client";
import { useId, useRef, useState } from "react";
import { loadFixedCustomersAction } from "@/app/fixed-actions";
import styles from "./fixed-setup.module.css";

type Customer = {customerUid:string;customerName:string};
/** Immediate local search over the loaded page; membership is loaded only after selection. */
export function FixedCustomerPicker({customers,value,onChange,name}:{customers:Customer[];value?:string;onChange?:(uid:string)=>void;name?:string}) {
  const [chosen,setChosen]=useState(value??""),[query,setQuery]=useState("");
  const selected=value??chosen,id=useId(),details=useRef<HTMLDetailsElement>(null);
  const matches=customers.filter(c=>c.customerName.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  return <div className={styles.picker}><span id={id}>Customer</span>{name&&<input type="hidden" name={name} value={selected}/>}
    <details ref={details}><summary aria-labelledby={`${id} ${id}-choice`}><span id={`${id}-choice`}>{customers.find(c=>c.customerUid===selected)?.customerName??"Select a customer"}</span></summary>
      <label className={styles.field}>Search loaded customers<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search by name…"/></label>
      <fieldset className={styles.customerOptions}><legend>Choose customer</legend>{matches.map(c=><label key={c.customerUid}><input type="radio" name={`${id}-customer`} value={c.customerUid} checked={selected===c.customerUid} onChange={()=>{setChosen(c.customerUid);onChange?.(c.customerUid);if(details.current){details.current.open=false;details.current.querySelector("summary")?.focus();}}}/><span>{c.customerName}</span></label>)}</fieldset>
      {!matches.length&&<p role="status">No matching customers on this page. Load more customers to continue.</p>}
    </details>
  </div>;
}

export function FixedReservationReview({customers,nextCustomers,selected}:{customers:Customer[];nextCustomers:string|null;selected:string}) {
  const [pages,setPages]=useState({source:customers,items:[] as Customer[],next:nextCustomers}),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const page=pages.source===customers?pages:{source:customers,items:[],next:nextCustomers};
  const directory=[...customers,...page.items.filter(c=>!customers.some(base=>base.customerUid===c.customerUid))];
  const [value,setValue]=useState(selected);
  return <><form className={styles.form}><input type="hidden" name="section" value="reservations"/><div className={styles.wide}><FixedCustomerPicker customers={directory} value={value} onChange={setValue} name="occurrenceCustomer"/></div><button disabled={!value}>View reservations and offers</button></form>
    {page.next&&<button type="button" disabled={busy} onClick={async()=>{setBusy(true);setError("");try{const result=await loadFixedCustomersAction(page.next!);if("customers" in result)setPages({source:customers,items:[...page.items,...result.customers],next:result.next});else setError(result.error??"Unable to load customers.");}catch{setError("Unable to load customers. Try again.");}finally{setBusy(false);}}}>{busy?"Loading customers…":"More customers"}</button>}
    {error&&<p role="alert">{error}</p>}
  </>;
}
