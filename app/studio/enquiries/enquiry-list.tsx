"use client";
import { useState } from "react";
import Link from "next/link";
import { StudioAction, StudioIcon } from "@/app/components/studio-icon";
import styles from "./enquiries.module.css";

type Row = { id: string; name: string; phone: string; email: string; pageName: string; status: string; received: string };
export function EnquiryList({ rows }: { rows: Row[] }) {
  const [search, setSearch] = useState("");
  const filtered = rows.filter(row => `${row.name} ${row.phone} ${row.email} ${row.pageName}`.toLowerCase().includes(search.trim().toLowerCase()));
  return <section className={styles.panel} aria-label="Studio enquiries">
    <div className={styles.toolbar}><label className={styles.search}><StudioIcon name="search" /><span className="sr-only">Search this page of enquiries</span><input type="search" placeholder="Search name, phone or email" value={search} onChange={e => setSearch(e.target.value)} /></label><span className={styles.count}>{filtered.length} of {rows.length} on this page</span></div>
    <div className={styles.tableHeader} aria-hidden="true"><span>Contact</span><span>Source</span><span>Received</span><span>Status</span><span /></div>
    {filtered.map(row => <article className={styles.row} key={row.id}><div className={styles.contact}><span className={styles.avatar}><StudioIcon name="user" /></span><div><h2><Link prefetch={false} href={`/studio/enquiries/${row.id}`}>{row.name}</Link></h2><p>{row.phone || "Phone not supplied"}</p>{row.email && <p>{row.email}</p>}</div></div><div className={styles.source}><strong>Meta lead form</strong><span>{row.pageName}</span></div><time className={styles.received}>{row.received}</time><span className={styles.status}>{row.status}</span><Link prefetch={false} className={styles.open} href={`/studio/enquiries/${row.id}`} aria-label={`View enquiry from ${row.name}`}><StudioAction icon="arrow">View</StudioAction></Link></article>)}
    {!filtered.length && <div className={styles.empty}><span><StudioIcon name={search ? "search" : "users"} /></span><h2>{search ? "No matching enquiries" : "Your next customer starts here"}</h2><p>{search ? "Try a different name, phone number or email on this page." : "New Meta form submissions will appear here with their contact details and source."}</p>{search && <button onClick={() => setSearch("")}>Clear search</button>}</div>}
  </section>;
}
