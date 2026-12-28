"use client";
import { prepareExternalOperationAction } from "@/app/operation-actions";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { StudioAction, StudioIcon } from "@/app/components/studio-icon";
import styles from "./whatsapp.module.css";

type Chat = { id: string; to: string; name: string; preview: string; unread: number; updatedAt: number };
type Entry = { id: string; body: string; direction: string; status: string; error: string; type: string; createdAt: number };
type Inbox = { configured: boolean; displayNumber: string; templates: { name: string; language: string; parameters: number }[]; conversations: Chat[]; nextCursor: string | null };
type History = { entries: Entry[]; canReply: boolean; lastInboundId: string; readVersion: number; nextCursor: string | null };
type Intent = { requestId: string; to: string; body: string; templateName?: string; parameters: string[]; consent: true };
async function api<T>(query = "", init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/studio/whatsapp${query}`, { cache: "no-store", ...init });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error || "Unable to load WhatsApp."), { status: response.status });
  return data;
}
export function WhatsAppInbox({ timezone }: { timezone: string }) {
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [selected, setSelected] = useState<Chat | null>(null);
  const [history, setHistory] = useState<History | null>(null);
  const [search, setSearch] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [body, setBody] = useState("");
  const [template, setTemplate] = useState("");
  const [parameters, setParameters] = useState<string[]>([]);
  const [to, setTo] = useState("");
  const [consent, setConsent] = useState(false);
  const [compose, setCompose] = useState(false);
  const [pending, setPending] = useState<Intent | null>(null);
  const selectedId = useRef<string | null>(null);
  const sendLock = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    api<Inbox>("", { signal: controller.signal }).then(setInbox).catch(error => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, []);
  const date = (value: number) => new Date(value).toLocaleString("en-IN", { timeZone: timezone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  async function loadInbox(older = false) {
    setBusy(true); setError("");
    try {
      const data = await api<Inbox>(older && inbox?.nextCursor ? `?cursor=${inbox.nextCursor}` : "");
      setInbox(current => older && current ? { ...data, conversations: [...current.conversations, ...data.conversations].filter((c, index, all) => all.findIndex(other => other.id === c.id) === index) } : data);
    } catch (error) { setError((error as Error).message); } finally { setBusy(false); }
  }
  async function loadChat(chat: Chat, older = false) {
    selectedId.current = chat.id;
    setSelected(chat); setCompose(false); setError(""); setBusy(true);
    try {
      const data = await api<History>(`?conversation=${chat.id}${older && history?.nextCursor ? `&cursor=${history.nextCursor}` : ""}`);
      if (selectedId.current !== chat.id) return;
      setHistory(current => older && current ? { ...data, entries: [...data.entries, ...current.entries].filter((entry, index, all) => all.findIndex(other => other.id === entry.id) === index) } : data);
      if (!older && data.lastInboundId && data.entries.some(entry => entry.id === data.lastInboundId)) {
        await api("", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: chat.id, lastInboundId: data.lastInboundId, readVersion: data.readVersion }) });
        setInbox(current => current ? { ...current, conversations: current.conversations.map(c => c.id === chat.id ? { ...c, unread: 0 } : c) } : current);
      }
    } catch (error) { if (selectedId.current === chat.id) setError((error as Error).message); } finally { setBusy(false); }
  }
  async function send() {
    if (sendLock.current) return;
    const intent = pending ? { ...pending } : { requestId: crypto.randomUUID(), to: selected?.to || to.trim().replace(/^\+/, ""), body: body.trim(), ...(template ? { templateName: template } : {}), parameters, consent: true as const };
    if (!pending && !consent) { setError("Confirm the customer can be contacted."); return; }
    sendLock.current = true; setBusy(true);
    try {
    if (!pending) {
      const prepared = await prepareExternalOperationAction("whatsapp.send", intent);
      if (!prepared.operationId) { setError(prepared.error || "Unable to prepare send."); sendLock.current=false; setBusy(false); return; }
      intent.requestId = prepared.operationId;
    }
    setPending(intent); setError(""); setNotice("");
      const result = await api<{ conversationId: string; message: string }>("", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(intent) });
      setPending(null); setBody(""); setParameters([]); setConsent(false);
      setNotice(result.message === "accepted" ? "Accepted by WhatsApp. Delivery will be confirmed separately; use Refresh to check." : result.message === "sending" || result.message === "unknown" ? "Send outcome is unconfirmed. Check WhatsApp before creating another send." : "WhatsApp rejected this send. Review the message status.");
      const chat = { id: result.conversationId, to: intent.to, name: intent.to, preview: "", unread: 0, updatedAt: 0 };
      await loadChat(chat); await loadInbox();
    } catch (error) {
      if ([403, 422].includes((error as { status?: number }).status || 0)) setPending(null);
      setError((error as Error).message);
    } finally { sendLock.current = false; setBusy(false); }
  }
  const filtered = inbox?.conversations.filter(chat => (!unreadOnly || chat.unread > 0) && `${chat.name} ${chat.to} ${chat.preview}`.toLowerCase().includes(search.toLowerCase())) || [];
  const templateDefinition = inbox?.templates.find(t => t.name === template);
  const replyAllowed = !!template || !!history?.canReply;
  return <main className={styles.page}>
    <nav aria-label="WhatsApp"><Link href="/studio/whatsapp/automations">Automation settings</Link></nav>
    <header className={styles.title}><div><span className={styles.eyebrow}>Customer conversations</span><h1>WhatsApp</h1><p>{inbox?.configured ? `Studio number: ${inbox.displayNumber}` : "A shared inbox for your studio’s customer messages."}</p></div><button className={styles.primary} disabled={!inbox?.configured || busy || !!pending} onClick={() => { setSelected(null); selectedId.current = null; setHistory(null); setCompose(true); setTemplate(inbox?.templates[0]?.name || ""); setParameters(Array(inbox?.templates[0]?.parameters || 0).fill("")); setBody(""); setConsent(false); }}><StudioAction icon="add">New message</StudioAction></button></header>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {notice && <p className={styles.notice} role="status">{notice}</p>}
    {!inbox && !error && <InboxSkeleton />}
    {!inbox && error && <button disabled={busy} onClick={() => void loadInbox()}>Try again</button>}
    {inbox && !inbox.configured && <aside className={styles.connectionNotice} role="note"><StudioIcon name="info" /><p><strong>WhatsApp is not connected.</strong> Your chats will appear here once your studio’s number is connected. Sending is unavailable until then.</p><button disabled={busy} onClick={() => void loadInbox()}>{busy ? "Checking…" : "Check connection"}</button></aside>}
    {inbox && <div className={`${styles.inbox} ${selected || compose ? styles.chatOpen : ""}`}>
      <aside className={styles.contacts} aria-label="WhatsApp conversations">
        <div className={styles.listHeader}><h2>Chats</h2><button className={styles.iconButton} aria-label="Refresh conversations" title="Refresh conversations" disabled={busy} onClick={() => void loadInbox()}><StudioIcon name="history" /></button></div>
        <div className={styles.tools}><label><StudioIcon name="search" /><span className="sr-only">Search loaded conversations</span><input type="search" placeholder="Search chats" value={search} onChange={e => setSearch(e.target.value)} /></label></div>
        <div className={styles.filters}><button aria-pressed={!unreadOnly} onClick={() => setUnreadOnly(false)}>All</button><button aria-pressed={unreadOnly} onClick={() => setUnreadOnly(true)}>Unread</button></div>
        <div className={styles.chatList} aria-busy={busy}>{filtered.map(chat => <button disabled={!!pending || busy} className={`${styles.contact} ${selected?.id === chat.id ? styles.active : ""}`} key={chat.id} aria-pressed={selected?.id === chat.id} onClick={() => { setHistory(null); setBody(""); setTemplate(""); setParameters([]); setConsent(false); void loadChat(chat); }}><span className={styles.avatar}>{chat.name.slice(0, 2).toUpperCase()}</span><span className={styles.contactText}><strong>{chat.name}</strong><small>+{chat.to}</small><span>{chat.preview}</span></span>{chat.unread > 0 && <span className={styles.badge} aria-label={`${chat.unread} unread messages`}>{chat.unread}</span>}</button>)}{!filtered.length && <p className={styles.empty}>{!inbox && !error ? "Loading conversations…" : search || unreadOnly ? "No matching loaded conversations." : "No conversations yet."}</p>}</div>
        {inbox?.nextCursor && <button disabled={busy} onClick={() => void loadInbox(true)}>Load more conversations</button>}
      </aside>
      <section className={styles.conversation} aria-label="Selected conversation">
        {selected || compose ? <>
          <header className={styles.chatHeader}><button disabled={!!pending || busy} onClick={() => { setSelected(null); selectedId.current = null; setCompose(false); setHistory(null); }}><StudioAction icon="back">Chats</StudioAction></button><strong>{selected?.name || "New template message"}</strong>{selected && <button disabled={busy} onClick={() => void loadChat(selected)}>Refresh chat</button>}</header>
          <div className={styles.messages} role="log" aria-label="Message history" aria-busy={busy}>
            {history?.nextCursor && selected && <button disabled={busy} onClick={() => void loadChat(selected, true)}>Load older messages</button>}
            {history?.entries.map(entry => <article key={entry.id} className={`${styles.bubble} ${entry.direction === "outgoing" ? styles.outgoing : ""}`}><p>{entry.body}</p>{!["text", "template"].includes(entry.type) && <small>{entry.type} · Preview unavailable</small>}<footer>{date(entry.createdAt)} · {entry.status === "accepted" ? "Accepted by WhatsApp" : entry.status === "sending" ? "Processing — do not resend" : entry.status}</footer>{entry.error && <p className={styles.error}>{entry.error}</p>}</article>)}
            {compose && <p className={styles.empty}>Start a conversation using a configured, approved template.</p>}
          </div>
          <form className={styles.composer} onSubmit={e => { e.preventDefault(); void send(); }}>
            <fieldset disabled={busy || !!pending || !inbox?.configured}>
              {compose && <label>Customer WhatsApp number<input required value={to} onChange={e => setTo(e.target.value)} inputMode="tel" placeholder="919876543210" maxLength={16} /></label>}
              <label>Message type<select value={template} onChange={e => { setTemplate(e.target.value); setParameters(Array(inbox?.templates.find(t => t.name === e.target.value)?.parameters || 0).fill("")); }}><option value="" disabled={compose}>Text reply</option>{inbox?.templates.map(t => <option key={t.name} value={t.name}>{t.name} · {t.language}</option>)}</select></label>
              {templateDefinition ? Array.from({ length: templateDefinition.parameters }, (_, index) => <label key={index}>Template parameter {index + 1}<input required maxLength={1024} value={parameters[index] || ""} onChange={e => setParameters(current => Array.from({ length: templateDefinition.parameters }, (_, i) => i === index ? e.target.value : current[i] || ""))} /></label>) : <label>Message<textarea required rows={3} maxLength={4096} value={body} disabled={!history?.canReply} onChange={e => setBody(e.target.value)} placeholder="Type a reply…" /></label>}
              {!template && !history?.canReply && <p className={styles.hint}>Text replies need a customer message within the last 24 hours. Select an approved template to contact this customer.</p>}
              {compose && !inbox?.templates.length && <p className={styles.hint}>No approved templates are configured for your studio yet.</p>}
              <label className={styles.consent}><input type="checkbox" required checked={consent} onChange={e => setConsent(e.target.checked)} />I confirm this customer can be contacted on WhatsApp for this message.</label>
            </fieldset>
            {pending && <p className={styles.hint}>The last request needs a status check. Retry checks the same request and will not send it twice.</p>}
            <button className={styles.send} type="submit" disabled={busy || !inbox?.configured || (!pending && (!consent || !replyAllowed || (compose && !template)))}><StudioAction icon="arrow">{busy ? "Working…" : pending ? "Check pending request" : "Send message"}</StudioAction></button>
          </form>
        </> : <div className={styles.welcome}><span className={styles.setupIcon}><StudioIcon name="users" /></span><h2>Your conversations, in one place</h2><p>Select a chat to read messages and reply.</p><small>Refresh chats to see new messages and delivery updates.</small></div>}
      </section>
    </div>}
  </main>;
}

export function InboxSkeleton() {
  return <div className={styles.skeletonPanel} role="status" aria-label="Loading WhatsApp"><span className="sr-only">Loading WhatsApp…</span><div className={styles.skeletonList} aria-hidden="true"><div className={styles.skeletonSearch} />{[0, 1, 2].map(row => <div className={styles.skeletonRow} key={row}><span /><div><i /><i /></div></div>)}</div><div className={styles.skeletonDetail} aria-hidden="true"><span /><i /><i /></div></div>;
}


