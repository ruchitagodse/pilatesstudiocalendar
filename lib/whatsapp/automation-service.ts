import "server-only";
import { Timestamp } from "firebase-admin/firestore";
import type { Principal } from "@/lib/auth/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { withFirestoreQuota } from "@/lib/firebase/reads";
import { readStudioActor } from "@/lib/transaction-authority";
import { automationChangeSchema, resolveAutomationSettings } from "./automation-settings";
import { resolveAutomationAccess } from "./automation-access";

export async function readAutomationSettings(principal: Principal) {
  return withFirestoreQuota(() => getAdminDb().runTransaction(async tx => {
    const { studioId, roles, studio } = await readStudioActor(tx, principal, ["owner", "staff"], "Access denied.");
    const doc = await tx.get(getAdminDb().doc(`studios/${studioId}/settings/whatsappAutomation`));
    const accessGranted = resolveAutomationAccess(studio.data()).enabled, isOwner = roles.includes("owner");
    return { settings: resolveAutomationSettings(doc.data()), revision: doc.data()?.revision ?? 0, canEdit: isOwner && accessGranted, accessGranted, isOwner };
  }));
}

export async function changeAutomationSetting(principal: Principal, raw: unknown) {
  const input = automationChangeSchema.parse(raw);
  return withFirestoreQuota(() => getAdminDb().runTransaction(async tx => {
    const { studioId, studio } = await readStudioActor(tx, principal, ["owner"], "Access denied.");
    if (!resolveAutomationAccess(studio.data()).enabled) throw new Error("WhatsApp automation access is disabled by Super Admin.");
    const root = getAdminDb().doc(`studios/${studioId}`);
    const ref = root.collection("settings").doc("whatsappAutomation");
    const operation = root.collection("whatsappAutomationOperations").doc(input.requestId);
    const [doc, prior] = await Promise.all([tx.get(ref), tx.get(operation)]);
    const settings = resolveAutomationSettings(doc.data());
    const revision = doc.data()?.revision ?? 0;
    const fingerprint = JSON.stringify(input);
    if (prior.exists) {
      if (prior.data()?.fingerprint !== fingerprint || prior.data()?.actorUid !== principal.uid) throw new Error("Request ID already used.");
      return { settings, revision, canEdit: true, accessGranted: true, isOwner: true };
    }
    if (input.revision !== revision) throw new Error("Settings changed. Refresh before making another change.");
    const next = { ...settings, [input.key]: input.value };
    const now = Timestamp.now();
    const enabledSince = { ...(doc.data()?.enabledSince || {}) };
    if (input.value && !settings[input.key]) enabledSince[input.key] = now.toMillis();
    tx.set(ref, { ...next, enabledSince, revision: revision + 1, updatedAt: now, updatedBy: principal.uid });
    tx.create(operation, { fingerprint, actorUid: principal.uid, createdAt: now });
    tx.create(root.collection("auditEvents").doc(`whatsapp-automation-${input.requestId}`), {
      action: "whatsapp.automation_settings_updated", actorUid: principal.uid, studioId,
      targetId: "settings/whatsappAutomation", createdAt: now, result: "success",
      before: settings, after: next,
    });
    return { settings: next, revision: revision + 1, canEdit: true, accessGranted: true, isOwner: true };
  }));
}
