import "server-only";
import { randomUUID } from "node:crypto";
import { FieldValue, Timestamp, type DocumentReference } from "firebase-admin/firestore";
import { getAdminAuth, getAdminDb } from "@/lib/firebase/admin";
import { readQuery, withFirestoreQuota } from "@/lib/firebase/reads";
import { accountForStudio, type WhatsAppAccount } from "@/lib/whatsapp/config";
import { claimExpired, type TerminalState } from "./logic";
import { festivalRoot, verifyFestivalActor } from "./service";

type Target = { id: string; name: string; phone: string };
type SendSnapshot = { message: string; imageUrl: string; templateName: string; templateLanguage: string; phoneNumberId: string };
type Claim = { target: Target; token: string; ref: DocumentReference; snapshot: SendSnapshot; attempts: number };
const timestamp = () => Timestamp.now();
const withoutRetry = { nextAttemptAt: FieldValue.delete(), leaseUntil: FieldValue.delete() };

export async function sendFestivalTemplate(account: WhatsAppAccount, target: Target, snapshot: SendSnapshot) {
  try {
    const response = await fetch(`https://graph.facebook.com/${account.graphVersion}/${account.phoneNumberId}/messages`, {
      method: "POST", headers: { Authorization: `Bearer ${account.accessToken}`, "Content-Type": "application/json" }, signal: AbortSignal.timeout(15000),
      body: JSON.stringify({ messaging_product: "whatsapp", to: target.phone, type: "template", template: { name: snapshot.templateName, language: { code: snapshot.templateLanguage }, components: [
        { type: "header", parameters: [{ type: "image", image: { link: snapshot.imageUrl } }] },
        { type: "body", parameters: [{ type: "text", text: target.name.replace(/\s+/g, " ") }, { type: "text", text: snapshot.message.replace(/\s+/g, " ") }] },
      ] } }),
    });
    const data = await response.json().catch(() => null), providerMessageId = data?.messages?.[0]?.id;
    if (response.ok && typeof providerMessageId === "string") return { state: "accepted" as const, providerMessageId, retryable: false, error: "" };
    // Only explicit rejections are retryable. Ambiguous provider/server responses are not.
    return { state: response.status >= 500 || response.ok ? "unknown" as const : "failed" as const, retryable: !response.ok && response.status < 500,
      error: `WhatsApp response HTTP ${response.status}${typeof data?.error?.code === "number" ? ` (code ${data.error.code})` : ""}.`, rateLimited: response.status === 429 };
  } catch { return { state: "unknown" as const, retryable: false, error: "Provider outcome unconfirmed. Check WhatsApp before sending again." }; }
}

async function finish(studioId: string, runRef: DocumentReference, claim: Claim, state: TerminalState | "retry", details: Record<string, unknown>) {
  await withFirestoreQuota(() => getAdminDb().runTransaction(async tx => {
    const [job, run] = await Promise.all([tx.get(claim.ref), tx.get(runRef)]);
    const prior = job.data()?.state;
    // A definitive late response can resolve a cancellation/lease uncertainty.
    if (!job.exists || job.data()?.token !== claim.token || (prior !== "sending" && !(prior === "unknown" && ["accepted", "failed"].includes(state)))) return;
    // Skipping before dispatch is an owner action, unlike recording a definitive
    // late provider response. An expired owner must leave that decision to recovery.
    if (state === "skipped" && !(job.data()?.leaseUntil?.toMillis() > Date.now())) return;
    tx.update(claim.ref, { ...withoutRetry, ...details, state, updatedAt: timestamp() });
    if (state !== "retry") tx.update(runRef, { [state]: Number(run.data()?.[state] || 0) + 1, ...(prior === "unknown" ? { unknown: Number(run.data()?.unknown || 0) - 1 } : {}) });
    tx.create(festivalRoot(studioId).collection("auditEvents").doc(`festival-job-${claim.token}`), { studioId, actorUid: "system:festival", action: "festival.recipient_processed", targetId: claim.ref.id, runId: runRef.id, result: state, createdAt: timestamp() });
  }));
}

async function claimTarget(studioId: string, runRef: DocumentReference, account: WhatsAppAccount): Promise<Claim | null> {
  const root = festivalRoot(studioId);
  return withFirestoreQuota(() => getAdminDb().runTransaction(async tx => {
    const runSnap = await tx.get(runRef), run = runSnap.data();
    if (!run || !["queued", "running"].includes(run.state) || run.dueAt.toMillis() > Date.now()) return null;
    const authority = await Promise.all([tx.get(root), tx.get(root.collection("members").doc(run.actorUid))]);
    if (authority[0].data()?.status !== "active" || authority[1].data()?.status !== "active" || !authority[1].data()?.roles?.some((role: string) => ["owner", "staff"].includes(role))) {
      tx.update(runRef, { state: "blocked" });
      tx.create(root.collection("auditEvents").doc(`festival-blocked-${runRef.id}`), { studioId, actorUid: "system:festival", action: "festival.send_blocked", targetId: runRef.id, createdAt: timestamp() });
      return null;
    }
    const due = await tx.get(runRef.collection("jobs").where("nextAttemptAt", "<=", timestamp()).orderBy("nextAttemptAt").limit(1));
    const old = due.docs[0];
    if (old && old.data().state === "sending") {
      if (claimExpired({ state: "sending", leaseUntil: old.data().leaseUntil?.toMillis() }, Date.now())) {
        tx.update(old.ref, { ...withoutRetry, state: "unknown", retryable: false, error: "Worker interrupted after reserving this send. Verify the outcome manually." });
        tx.update(runRef, { unknown: (run.unknown || 0) + 1 });
        tx.create(root.collection("auditEvents").doc(`festival-expired-${old.id}-${old.data().token}`), { studioId, actorUid: "system:festival", action: "festival.send_uncertain", targetId: old.id, runId: runRef.id, createdAt: timestamp() });
      }
      return null;
    }
    let target: Target, ref: DocumentReference, attempts: number;
    if (old?.data().state === "retry") { target = old.data().target; ref = old.ref; attempts = old.data().attempts || 0; }
    else {
      if (run.cursor >= run.total) {
        const completed = (run.accepted || 0) + (run.failed || 0) + (run.unknown || 0) + (run.skipped || 0);
        if (completed >= run.total) {
          const state = run.failed || run.unknown ? "attention" : "completed";
          tx.update(runRef, { state, completedAt: timestamp() });
          if (run.mode !== "test") tx.update(root.collection("festivalCampaigns").doc(run.campaignId), { status: state === "attention" ? "needs_attention" : "completed", updatedAt: timestamp() });
          tx.create(root.collection("auditEvents").doc(`festival-complete-${runRef.id}-${run.accepted}-${run.failed}-${run.unknown}`), { studioId, actorUid: "system:festival", action: "festival.send_completed", targetId: runRef.id, result: state, createdAt: timestamp() });
        }
        return null;
      }
      target = run.audience[run.cursor]; ref = runRef.collection("jobs").doc(String(run.cursor).padStart(5, "0")); attempts = 0;
    }
    const contact = await tx.get(root.collection("festivalRecipients").doc(target.id));
    const suppressed = contact.data()?.optedOut === true || contact.data()?.active === false || (run.mode !== "test" && !contact.exists);
    const template = account.templates.find(t => t.name === run.snapshot.templateName && t.language === run.snapshot.templateLanguage && t.header === "image" && t.parameters === 2);
    const unavailable = account.phoneNumberId !== run.snapshot.phoneNumberId || !template;
    const token = randomUUID();
    if (suppressed || unavailable) {
      tx.set(ref, { target, state: "skipped", error: suppressed ? "Recipient is inactive or opted out." : "WhatsApp connection or template changed.", retryable: false, updatedAt: timestamp() });
      tx.update(runRef, { state: "running", ...(!old ? { cursor: run.cursor + 1 } : {}), skipped: (run.skipped || 0) + 1 });
      tx.create(root.collection("auditEvents").doc(`festival-skip-${token}`), { studioId, actorUid: "system:festival", action: "festival.recipient_skipped", targetId: ref.id, runId: runRef.id, createdAt: timestamp() });
      return null;
    }
    const lease = Timestamp.fromMillis(Date.now() + 120000);
    tx.set(ref, { target, state: "sending", token, attempts: attempts + 1, leaseUntil: lease, nextAttemptAt: lease, updatedAt: timestamp() });
    tx.update(runRef, { state: "running", ...(!old ? { cursor: run.cursor + 1 } : {}) });
    tx.create(root.collection("auditEvents").doc(`festival-claim-${token}`), { studioId, actorUid: "system:festival", action: "festival.send_reserved", targetId: ref.id, runId: runRef.id, createdAt: timestamp() });
    return { target, ref, token, snapshot: run.snapshot as SendSnapshot, attempts: attempts + 1 };
  }));
}

export async function processFestivalStudio(studioId: string, deadline = Date.now() + 120000) {
  const account = accountForStudio(studioId); if (!account) return 0;
  const runs = await readQuery(festivalRoot(studioId).collection("festivalRuns").where("state", "in", ["queued", "running"]).where("dueAt", "<=", timestamp()).orderBy("dueAt").limit(2));
  let processed = 0;
  let activeRuns = runs.docs;
  // Small concurrent batches keep bulk sends moving while bounding a tick.
  for (let wave = 0; wave < 12 && activeRuns.length; wave++) {
    for (const run of activeRuns) {
      if (Date.now() >= deadline) return processed;
      await Promise.all(Array.from({ length: 4 }, async () => {
      const claim = await claimTarget(studioId, run.ref, account);
      if (!claim) return;
      const requestedBy = run.data()?.actorUid;
      const accountEnabled = await getAdminAuth().getUser(requestedBy).then(user => !user.disabled).catch(() => false);
      // Recheck cancellation and consent just before the external request.
      const permission = await withFirestoreQuota(() => getAdminDb().runTransaction(async tx => {
        const [latest, contact, job] = await Promise.all([tx.get(run.ref), tx.get(festivalRoot(studioId).collection("festivalRecipients").doc(claim.target.id)), tx.get(claim.ref)]);
        const owned = job.data()?.state === "sending" && job.data()?.token === claim.token && job.data()?.leaseUntil?.toMillis() > Date.now();
        if (!owned) return { owned: false, permitted: false };
        await verifyFestivalActor(tx, studioId, latest.data()?.actorUid || "invalid");
        return { owned: true, permitted: latest.data()?.state === "running" && contact.data()?.optedOut !== true && contact.data()?.active !== false };
      })).catch(() => ({ owned: false, permitted: false }));
      if (!permission.owned) return;
      const enabled = permission.permitted && accountEnabled;
      if (!enabled) { await finish(studioId, run.ref, claim, "skipped", { retryable: false, error: "Send cancelled, access revoked or recipient opted out." }); return; }
      const result = await sendFestivalTemplate(account, claim.target, claim.snapshot);
      const { rateLimited, ...details } = result;
      const retry = rateLimited && claim.attempts < 3;
      // If persistence fails, the lease expires to Unknown; the message is not resent.
      await finish(studioId, run.ref, claim, retry ? "retry" : result.state, { ...details, ...(retry ? { nextAttemptAt: Timestamp.fromMillis(Date.now() + 60000 * 2 ** claim.attempts) } : {}) });
      processed++;
      }));
    }
    const latest = await Promise.all(activeRuns.map(run => readQuery(run.ref)));
    activeRuns = activeRuns.filter((_, index) => ["queued", "running"].includes(latest[index].data()?.state));
  }
  return processed;
}
