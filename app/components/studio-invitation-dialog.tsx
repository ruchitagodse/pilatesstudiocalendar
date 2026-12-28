"use client";
import { useIssuedOperation } from "@/app/components/use-issued-operation";

import { useActionState, useEffect, useRef, useState } from "react";
import { createInvitationAction, type TeamActionState } from "@/app/studio/team/actions";
import { StudioAction, StudioIcon } from "./studio-icon";
import styles from "./studio-class-library.module.css";

export function StudioInvitationDialog({ role, onClose }: { role: "customer" | "trainer" | "staff"; onClose: () => void }) {
  const [state, action, pending] = useActionState(useIssuedOperation("invitation.create", createInvitationAction), {} as TeamActionState);
  const [operationId] = useState(() => crypto.randomUUID());
  const [copied, setCopied] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);
  async function copyLink() {
    if (!state.invitationPath) return;
    try { await navigator.clipboard.writeText(state.invitationPath); setCopied(true); } catch { setCopied(false); }
  }
  return <dialog ref={dialog} className={styles.dialog} aria-labelledby="quick-invitation-title" onCancel={(event) => { event.preventDefault(); if (!pending) onClose(); }}>
    <header><h2 id="quick-invitation-title">Invite {role === "staff" ? "staff member" : role}</h2><button type="button" className={styles.button} disabled={pending} onClick={onClose} aria-label="Close invitation"><StudioIcon name="close" /></button></header>
    <div className={styles.body}>
      <p className={styles.note}>We’ll email an invitation. They’ll appear in your studio after accepting it.</p>
      <form id="quick-studio-invitation" action={action} className={styles.form}>
        <input type="hidden" name="operationId" value={operationId} /><input type="hidden" name="roles" value={role} />
        <label>Name<input name="displayName" maxLength={100} autoComplete="name" disabled={pending || !!state.invitationPath} /></label>
        <label>Email<input name="email" type="email" required autoComplete="email" disabled={pending || !!state.invitationPath} /></label>
        {state.error && <p role="alert">{state.error}</p>}
        {state.success && <p role="status">{state.success}</p>}
        {state.invitationPath && <><label>Invitation link<input readOnly value={state.invitationPath} onFocus={(event) => event.target.select()} /></label><button type="button" className={styles.button} onClick={copyLink}><StudioAction icon={copied ? "check" : "copy"}>{copied ? "Link copied" : "Copy invitation link"}</StudioAction></button></>}
      </form>
    </div>
    <footer><button type="button" className={styles.button} disabled={pending} onClick={onClose}>{state.invitationPath ? "Done" : "Cancel"}</button><button type="submit" form="quick-studio-invitation" className={`${styles.button} ${styles.primary}`} disabled={pending || !!state.invitationPath}>{pending ? "Sending…" : "Send invitation"}</button></footer>
  </dialog>;
}
