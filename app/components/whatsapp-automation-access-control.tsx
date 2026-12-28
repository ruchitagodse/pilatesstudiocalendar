"use client";

import { useRef, useState } from "react";
import { whatsappAutomationAccessAction } from "@/app/super-admin/actions";
import styles from "./sprint-one.module.css";

export function WhatsAppAutomationAccessControl({ studioId, studioName, access }: {
  studioId: string; studioName: string; access: { enabled: boolean; revision: number };
}) {
  const [current, setCurrent] = useState(access), [pending, setPending] = useState(false);
  const [error, setError] = useState(""), [notice, setNotice] = useState("");
  const lock = useRef(false), uncertain = useRef<{ requestId: string; studioId: string; revision: number; enabled: boolean } | null>(null);
  async function change() {
    if (lock.current) return;
    lock.current = true; setPending(true); setError(""); setNotice("");
    const intent = uncertain.current || { requestId: crypto.randomUUID(), studioId, revision: current.revision, enabled: !current.enabled };
    uncertain.current = intent;
    try {
      const response = await whatsappAutomationAccessAction(intent);
      if (response.error || !response.result) {
        uncertain.current = null;
        setError(response.error || "Unable to save access. Refresh the page.");
      } else {
        uncertain.current = null; setCurrent(response.result.access);
        setNotice(response.result.access.enabled ? "Access granted. The studio Owner can manage automation switches." : "Access removed. All automatic WhatsApp messages are stopped.");
      }
    } catch { setError("Unable to confirm the saved access. Retry the same change or refresh the page."); }
    finally { lock.current = false; setPending(false); }
  }
  return <section aria-label={`WhatsApp automation access for ${studioName}`}>
    <h3>WhatsApp automation access</h3>
    <p className={styles.muted}>Grant access so the studio Owner can manage the master switch and individual triggers. Removing access stops automatic messages and retains the studio’s preferences.</p>
    <button type="button" role="switch" aria-checked={current.enabled} aria-label={`WhatsApp automation access for ${studioName}`} disabled={pending} onClick={() => void change()} className={styles.smallButton}>
      {pending ? "Saving…" : current.enabled ? "Access On" : "Access Off"}
    </button>
    {error && <p role="alert" className={styles.formError}>{error}</p>}
    <p role="status" aria-live="polite">{notice}</p>
  </section>;
}
