"use client";
import { useEffect, useRef, useState } from "react";
import { consentText } from "@/lib/whatsapp/automation-logic";
import styles from "./whatsapp-preferences.module.css";

async function api(init?: RequestInit) {
  const response = await fetch("/api/customer/whatsapp", { cache: "no-store", ...init });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error || "Unable to load WhatsApp preferences."), { status: response.status });
  return data;
}
export function WhatsAppPreferences() {
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [validation, setValidation] = useState("");
  const [notice, setNotice] = useState("");
  const lock = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    api({ signal: controller.signal }).then(data => { setPhone(data.phone); setConsent(data.consent); setLoaded(true); })
      .catch(error => { if (!controller.signal.aborted) setError(error.message); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, []);
  async function refresh() {
    if (lock.current) return;
    lock.current = true; setBusy(true); setNotice(""); setValidation("");
    try { const data = await api(); setPhone(data.phone); setConsent(data.consent); setLoaded(true); setError(""); }
    catch (error) { setError((error as Error).message); }
    finally { lock.current = false; setBusy(false); }
  }
  async function save() {
    if (lock.current || !loaded || error) return;
    lock.current = true; setBusy(true); setNotice(""); setValidation("");
    try {
      await api({ method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ requestId: crypto.randomUUID(), phone, consent }) });
      setNotice(consent ? "WhatsApp permission saved. Messages depend on your studio’s automation settings." : "WhatsApp permission withdrawn. A message already being sent may still arrive.");
    } catch (error) {
      if ((error as { status?: number }).status === 400) setValidation((error as Error).message);
      else setError((error as Error).message);
    }
    finally { lock.current = false; setBusy(false); }
  }
  return <section className={styles.card} aria-labelledby="whatsapp-preferences-title" aria-busy={busy}>
    <h2 id="whatsapp-preferences-title">WhatsApp updates</h2>
    <p>Choose whether your studio can send you updates about your bookings.</p>
    {error && <p role="alert">{error} Refresh to check your saved preference.</p>}
    {validation && <p role="alert">{validation}</p>}
    <p role="status">{busy ? "Loading or saving preferences…" : notice}</p>
    <form onSubmit={event => { event.preventDefault(); void save(); }}>
      <fieldset disabled={busy || !loaded || !!error}>
        <label htmlFor="whatsapp-phone">Your WhatsApp number</label>
        <input id="whatsapp-phone" type="tel" inputMode="tel" autoComplete="tel" value={phone} maxLength={40} placeholder="+91 98765 43210" onChange={event => { setPhone(event.target.value); setConsent(false); setNotice(""); }} required={consent} />
        <label className={styles.permission}><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} /><span>{consentText}</span></label>
        <button type="submit">Save WhatsApp preference</button>
      </fieldset>
    </form>
    <button type="button" disabled={busy} onClick={() => void refresh()}>Refresh preference</button>
  </section>;
}
