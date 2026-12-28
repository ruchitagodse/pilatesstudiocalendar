"use client";

import { useEffect, useRef, useState } from "react";
import type { AutomationKey, AutomationSettingsView } from "@/lib/whatsapp/automation-settings";
import styles from "./settings.module.css";

const controls: { key: AutomationKey; label: string; description: string }[] = [
  { key: "enabled", label: "All WhatsApp automations", description: "Master control for all messages below." },
  { key: "bookingReminders", label: "Booking reminders", description: "Remind customers before their confirmed classes." },
  { key: "waitlistConfirmations", label: "Waitlist confirmations", description: "Notify customers after a waitlisted place becomes a confirmed booking." },
  { key: "classCancellationAlerts", label: "Class cancellation alerts", description: "Notify affected customers when the studio cancels their class." },
  { key: "bookingConfirmations", label: "Booking confirmations", description: "Send after a booking is successfully confirmed." },
  { key: "rescheduleConfirmations", label: "Reschedule confirmations", description: "Confirm the new class after a successful reschedule." },
  { key: "customerCancellationConfirmations", label: "Customer cancellation confirmations", description: "Confirm cancellation and the actual session credit outcome." },
  { key: "membershipActivations", label: "Membership activation confirmations", description: "Confirm the assigned plan, validity and allocated sessions." },
  { key: "membershipRenewals", label: "Membership renewal confirmations", description: "Confirm the new membership after staff completes renewal." },
  { key: "membershipPauses", label: "Membership pause confirmations", description: "Confirm a completed pause and updated validity." },
  { key: "membershipResumptions", label: "Membership resume confirmations", description: "Confirm a completed resume and updated validity." },
  { key: "expiryReminders", label: "Membership expiry reminders", description: "One reminder each at 15, 7 and 1 calendar day before effective expiry, checked daily. Paused memberships are skipped." },
];

async function settingsApi(init?: RequestInit): Promise<AutomationSettingsView> {
  const response = await fetch("/api/studio/whatsapp/automations", { cache: "no-store", ...init });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Unable to load automation settings.");
  return data;
}

export function AutomationSettingsPanel() {
  const [data, setData] = useState<AutomationSettingsView | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const lock = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    settingsApi({ signal: controller.signal }).then(setData).catch(error => {
      if (!controller.signal.aborted) setError(error.message);
    }).finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, []);

  async function refresh() {
    if (lock.current) return;
    lock.current = true; setBusy(true); setNotice("");
    try { setData(await settingsApi()); setError(""); }
    catch (error) { setError((error as Error).message); }
    finally { lock.current = false; setBusy(false); }
  }

  async function change(key: AutomationKey) {
    if (!data || !data.canEdit || lock.current || error) return;
    lock.current = true; setBusy(true); setNotice("");
    try {
      const result = await settingsApi({ method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ requestId: crypto.randomUUID(), revision: data.revision, key, value: !data.settings[key] }) });
      setData(result);
      setNotice(`${controls.find(control => control.key === key)!.label} saved ${result.settings[key] ? "On" : "Off"}.`);
    } catch (error) { setError((error as Error).message); }
    finally { lock.current = false; setBusy(false); }
  }

  return <section className={styles.panel} aria-label="WhatsApp automation controls" aria-busy={busy}>
    <p className={styles.note}>Action confirmations are attempted after the task completes successfully. Expiry reminders are checked daily at 15, 7 and 1 day before current expiry. Customers must save their number and WhatsApp permission in Profile. Class reminders still require a frequent scheduler; the daily expiry job does not provide four-hour class reminders.</p>
    <p>All switches start Off. Changes save immediately. Manual inbox messages and festival campaigns have separate controls.</p>
    {error && <p role="alert" className={styles.error}>{error} Refresh before making another change.</p>}
    <p role="status" aria-live="polite">{busy ? (data ? "Saving or refreshing settings…" : "Loading settings…") : notice}</p>
    <button type="button" disabled={busy} onClick={() => void refresh()}>Refresh settings</button>
    {data && <>
      {!data.accessGranted && <p role="note">WhatsApp automation access is disabled by Super Admin. Automatic messages are stopped. Contact your platform administrator to request access. Your saved switches are retained.</p>}
      {!data.isOwner && <p>Only the studio Owner can change these settings.</p>}
      <p>{data.settings.enabled ? "Master switch is On. Each message also needs its own switch On." : "Master switch is Off. All automations are disabled, including any individual switches set to On."}</p>
      <div className={styles.controls}>{controls.map(({ key, label, description }) => <div className={styles.row} key={key}>
        <div><h2 id={`${key}-label`}>{label}</h2><p id={`${key}-description`}>{description}{key !== "enabled" && !data.settings.enabled ? " Paused by the master switch." : ""}</p></div>
        <button type="button" role="switch" aria-checked={data.settings[key]} aria-labelledby={`${key}-label`} aria-describedby={`${key}-description`} disabled={busy || !!error || !data.canEdit} onClick={() => void change(key)} className={styles.switch}>
          <span className={styles.track} aria-hidden="true"><span /></span><span aria-hidden="true">{data.settings[key] ? "On" : "Off"}</span>
        </button>
      </div>)}</div>
    </>}
  </section>;
}
