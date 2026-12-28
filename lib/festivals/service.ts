import { operationTransactions, parseOperationInput, issueOperation } from "@/lib/operation-receipts";
import "server-only";
import { randomUUID } from "node:crypto";
import { FieldPath, FieldValue, Timestamp, type DocumentData, type Transaction } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { z } from "zod";
import type { Principal } from "@/lib/auth/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { readQuery, withFirestoreQuota } from "@/lib/firebase/reads";
import { accountForStudio } from "@/lib/whatsapp/config";
import { assertWhatsAppAuthority, keyFor } from "@/lib/whatsapp/logic";
import { campaignSchema, csvCell, festivalSchedule, idSchema, MAX_RECIPIENTS, nextYearDraft, normalizeFestivalPhone, operationSchema, selectAudience, type Contact } from "./logic";
import { parseRecipients, type ImportRow } from "./excel";

export const festivalRoot = (studioId: string) => getAdminDb().doc(`studios/${studioId}`);
const now = () => Timestamp.now();
export async function verifyFestivalActor(tx: Transaction, studioId: string, uid: string) {
  const root = festivalRoot(studioId);
  const [studio, member] = await Promise.all([tx.get(root), tx.get(root.collection("members").doc(uid))]);
  if (studio.data()?.status !== "active" || member.data()?.status !== "active" || !member.data()?.roles?.some((role: string) => role === "owner" || role === "staff")) throw new Error("Access denied.");
  return studio.data()!;
}
async function mutate(actor: Principal, requestId: string, intent: unknown, action: string, work: (tx: Transaction, studio: DocumentData) => Promise<string>) {
  const studioId = assertWhatsAppAuthority(actor); operationSchema.parse(requestId);
  const root = festivalRoot(studioId), op = root.collection("festivalOperations").doc(requestId);
  const bound = await parseOperationInput("festival.mutate", { ...(intent as Record<string, unknown>), operationId: requestId, operationKind: action });
  const fingerprint = keyFor(JSON.stringify(intent));
  return withFirestoreQuota(() => operationTransactions(actor, "festival.mutate", bound).runTransaction(async tx => {
    const [old, studio] = await Promise.all([tx.get(op), verifyFestivalActor(tx, studioId, actor.uid)]);
    if (old.exists) {
      if (old.data()?.actorUid !== actor.uid || old.data()?.fingerprint !== fingerprint) throw new Error("Request identity already used.");
      return String(old.data()?.targetId);
    }
    const targetId = await work(tx, studio);
    tx.create(op, { actorUid: actor.uid, fingerprint, targetId, createdAt: now() });
    tx.create(root.collection("auditEvents").doc(`festival-${requestId}`), { studioId, actorUid: actor.uid, action, targetId, createdAt: now() });
    return targetId;
  }));
}
function cleanDoc(data: DocumentData): Record<string, unknown> {
  return Object.fromEntries(Object.entries(data).map(([key, value]) => [key, value instanceof Timestamp ? value.toMillis() : value]));
}
export async function festivalPage(actor: Principal, kind: string, after?: string) {
  const studioId = assertWhatsAppAuthority(actor), root = festivalRoot(studioId);
  const collection = { campaigns: "festivalCampaigns", recipients: "festivalRecipients", lists: "festivalLists", creatives: "festivalCreatives", runs: "festivalRuns" }[kind];
  if (!collection) throw new Error("Invalid directory.");
  let query = root.collection(collection).orderBy(FieldPath.documentId()).limit(51);
  if (after) query = query.startAfter(idSchema.parse(after));
  const page = await readQuery(query);
  return { rows: page.docs.slice(0, 50).map(doc => { const { audience: _audience, ...data } = doc.data(); void _audience; return { ...cleanDoc(data), id: doc.id }; }), nextCursor: page.size > 50 ? page.docs[49].id : null };
}
export async function festivalConfig(actor: Principal) {
  const studioId = assertWhatsAppAuthority(actor), account = accountForStudio(studioId);
  const studio = await readQuery(festivalRoot(studioId));
  return { configured: !!account, workerConfigured: (process.env.CRON_SECRET || "").length >= 32, timezone: String(studio.data()?.timezone || "Asia/Kolkata"),
    templates: account?.templates.filter(t => t.header === "image" && t.parameters === 2).map(t => ({ name: t.name, language: t.language })) || [] };
}
export async function saveList(actor: Principal, raw: unknown) {
  const input = z.object({ requestId: operationSchema, name: z.string().trim().min(1).max(80) }).parse(raw);
  return mutate(actor, input.requestId, input, "festival.list_created", async tx => {
    const ref = festivalRoot(actor.studioId!).collection("festivalLists").doc(input.requestId);
    tx.create(ref, { name: input.name, createdAt: now(), createdBy: actor.uid }); return ref.id;
  });
}
export async function saveRecipient(actor: Principal, raw: unknown) {
  const input = z.object({ requestId: operationSchema, name: z.string().trim().min(1).max(120), phone: z.string().max(40), listIds: z.array(idSchema).max(20), active: z.boolean(), optedOut: z.boolean(), consent: z.boolean().default(false) }).parse(raw);
  const phone = normalizeFestivalPhone(input.phone); if (!phone) throw new Error("Enter a valid WhatsApp number.");
  return mutate(actor, input.requestId, input, "festival.recipient_saved", async tx => {
    const root = festivalRoot(actor.studioId!), ref = root.collection("festivalRecipients").doc(keyFor(phone));
    const [old, ...lists] = await Promise.all([tx.get(ref), ...input.listIds.map(id => tx.get(root.collection("festivalLists").doc(id)))]);
    if (lists.some(list => !list?.exists)) throw new Error("A recipient list no longer exists.");
    if (old.data()?.optedOut && !input.optedOut && !input.consent) throw new Error("Confirm renewed contact permission before removing an opt-out.");
    tx.set(ref, { name: input.name, phone, listIds: [...new Set(input.listIds)], active: input.active, optedOut: input.optedOut, updatedAt: now(), updatedBy: actor.uid, ...(!old.exists ? { createdAt: now() } : {}) }, { merge: true });
    return ref.id;
  });
}
export async function saveCampaign(actor: Principal, raw: unknown) {
  const input = campaignSchema.parse(raw);
  return mutate(actor, input.requestId, input, "festival.campaign_saved", async (tx, studio) => {
    const root = festivalRoot(actor.studioId!), ref = root.collection("festivalCampaigns").doc(input.id || input.requestId);
    const [old, creative, ...lists] = await Promise.all([tx.get(ref), ...(input.creativeId ? [tx.get(root.collection("festivalCreatives").doc(input.creativeId))] : [Promise.resolve(null)]), ...input.listIds.map(id => tx.get(root.collection("festivalLists").doc(id)))]);
    if (input.id && !old.exists) throw new Error("Campaign not found.");
    if (old.exists && (old.data()?.locked || old.data()?.status !== "draft")) throw new Error("Only unlocked drafts can be edited. Clone this campaign to reuse it.");
    if (input.creativeId && !creative?.exists) throw new Error("Choose a saved creative.");
    if (lists.some(list => !list?.exists)) throw new Error("A recipient list no longer exists.");
    const scheduledAt = input.date ? Timestamp.fromDate(festivalSchedule(input.date, studio.timezone || "Asia/Kolkata")) : null;
    if (input.date && Number(input.date.slice(0, 4)) !== input.year) throw new Error("Festival year must match its date.");
    const { requestId: _requestId, id: _id, ...fields } = input; void _requestId; void _id;
    tx.set(ref, { ...fields, imageUrl: creative?.data()?.imageUrl || "", scheduledAt, status: "draft", locked: false, updatedAt: now(), updatedBy: actor.uid, revision: (old.data()?.revision || 0) + 1, ...(!old.exists ? { createdAt: now(), createdBy: actor.uid } : {}) }, { merge: true });
    return ref.id;
  });
}
export async function campaignAction(actor: Principal, raw: unknown) {
  const input = z.object({ requestId: operationSchema, id: idSchema, action: z.enum(["approve", "reopen", "archive", "clone"]) }).parse(raw);
  return mutate(actor, input.requestId, input, `festival.campaign_${input.action}`, async tx => {
    const root = festivalRoot(actor.studioId!), ref = root.collection("festivalCampaigns").doc(input.id);
    const doc = await tx.get(ref); if (!doc.exists) throw new Error("Campaign not found."); const c = doc.data()!;
    if (input.action === "clone") {
      const copy = root.collection("festivalCampaigns").doc(input.requestId);
      tx.create(copy, { name: c.name, ...nextYearDraft(c.date, c.year), message: c.message, creativeId: c.creativeId, imageUrl: c.imageUrl, templateName: c.templateName, listIds: c.listIds, scheduledAt: null, status: "draft", locked: false, revision: 1, createdAt: now(), updatedAt: now(), createdBy: actor.uid, clonedFrom: ref.id });
      return copy.id;
    }
    if (c.locked || !["draft", "approved"].includes(c.status)) throw new Error("This campaign is locked. Clone it to make changes.");
    if (input.action === "approve") {
      if (c.status !== "draft" || !c.message || !c.imageUrl || !c.listIds?.length) throw new Error("A draft needs a message, creative and recipient list before approval.");
      const account = accountForStudio(actor.studioId!);
      const template = account?.templates.find(t => t.name === c.templateName && t.header === "image" && t.parameters === 2);
      if (!template) throw new Error("Choose a configured image template with two body parameters.");
      tx.update(ref, { status: "approved", approvedAt: now(), approvedBy: actor.uid, templateLanguage: template.language, updatedAt: now() });
    } else tx.update(ref, { status: input.action === "archive" ? "archived" : "draft", updatedAt: now() });
    return ref.id;
  });
}
export async function previewImport(actor: Principal, file: File, listId: string, updateExisting: boolean) {
  const studioId = assertWhatsAppAuthority(actor); idSchema.parse(listId);
  // Authorize before parsing or reading uploaded contact information.
  await withFirestoreQuota(() => getAdminDb().runTransaction(tx => verifyFestivalActor(tx, studioId, actor.uid)));
  if (!file.name.toLowerCase().endsWith(".xlsx") || file.size > 2 * 1024 * 1024) throw new Error("Upload an .xlsx file smaller than 2 MB.");
  const rows = await parseRecipients(Buffer.from(await file.arrayBuffer()));
  const valid = rows.filter(row => !row.error);
  const root = festivalRoot(studioId);
  const refs = valid.map(row => root.collection("festivalRecipients").doc(keyFor(row.phone)));
  const existing = new Set<string>();
  for (let i = 0; i < refs.length; i += 100) {
    const docs = await withFirestoreQuota(() => getAdminDb().getAll(...refs.slice(i, i + 100)));
    docs.filter(doc => doc.exists).forEach(doc => existing.add(doc.id));
  }
  const id = await issueOperation(actor, "festival.mutate", { operationKind: "festival.import_previewed", listId, updateExisting, fileName: file.name });
  await mutate(actor, id, { listId, updateExisting, fileName: file.name }, "festival.import_previewed", async tx => {
    const list = await tx.get(root.collection("festivalLists").doc(listId)); if (!list.exists) throw new Error("Choose an existing recipient list.");
    tx.create(root.collection("festivalImports").doc(id), { actorUid: actor.uid, listId, updateExisting, rows: valid, cursor: 0, added: 0, existing: 0, createdAt: now(), expiresAt: Timestamp.fromMillis(Date.now() + 86400000) });
    return id;
  });
  return { id, rows: rows.map(row => ({ ...row, existing: existing.has(keyFor(row.phone)) })), valid: valid.length, invalid: rows.length - valid.length, existing: existing.size };
}
export async function commitImport(actor: Principal, id: string) {
  const studioId = assertWhatsAppAuthority(actor); idSchema.parse(id); const root = festivalRoot(studioId), ref = root.collection("festivalImports").doc(id);
  // Checkpoints allow the same import to resume after a request disconnects.
  for (let chunk = 0; chunk < Math.ceil(MAX_RECIPIENTS / 100) + 1; chunk++) {
    const result = await withFirestoreQuota(() => getAdminDb().runTransaction(async tx => {
      await verifyFestivalActor(tx, studioId, actor.uid);
      const snap = await tx.get(ref); const input = snap.data();
      if (!input || input.actorUid !== actor.uid || input.expiresAt.toMillis() <= Date.now()) throw new Error("Import preview expired. Upload the workbook again.");
      const rows: ImportRow[] = input.rows.slice(input.cursor, input.cursor + 100);
      if (!rows.length) return { done: true, added: input.added, existing: input.existing };
      const contacts = await Promise.all(rows.map(row => tx.get(root.collection("festivalRecipients").doc(keyFor(row.phone)))));
      if (contacts.some(contact => (contact.data()?.listIds || []).length >= 20 && !(contact.data()?.listIds || []).includes(input.listId))) throw new Error("A recipient already belongs to 20 lists. Remove a list before importing again.");
      let added = 0, existing = 0;
      rows.forEach((row, index) => {
        const old = contacts[index]; if (old.exists) existing++; else added++;
        tx.set(old.ref, { ...(!old.exists || input.updateExisting ? { name: row.name } : {}), phone: row.phone, listIds: [...new Set([...(old.data()?.listIds || []), input.listId])], ...(!old.exists ? { active: true, optedOut: false, createdAt: now() } : {}), updatedAt: now(), updatedBy: actor.uid }, { merge: true });
      });
      const cursor = input.cursor + rows.length;
      tx.update(ref, { cursor, added: input.added + added, existing: input.existing + existing, completed: cursor === input.rows.length });
      tx.create(root.collection("auditEvents").doc(`festival-import-${id}-${input.cursor}`), { studioId, actorUid: actor.uid, action: "festival.recipients_imported", targetId: id, added, existing, createdAt: now() });
      return { done: cursor === input.rows.length, added: input.added + added, existing: input.existing + existing };
    }));
    if (result.done) return result;
  }
  throw new Error("Import is still processing. Retry this import to resume.");
}
export async function uploadCreative(actor: Principal, file: File, year = new Date().getFullYear()) {
  const studioId = assertWhatsAppAuthority(actor);
  z.number().int().min(2020).max(2100).parse(year);
  await withFirestoreQuota(() => getAdminDb().runTransaction(tx => verifyFestivalActor(tx, studioId, actor.uid)));
  if (file.size > 5 * 1024 * 1024) throw new Error("Creative must be smaller than 5 MB.");
  const bytes = Buffer.from(await file.arrayBuffer());
  const jpeg = bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const png = bytes.length > 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (!jpeg && !png) throw new Error("Use a PNG or JPEG creative.");
  const bucketName = process.env.FIREBASE_STORAGE_BUCKET;
  if (!bucketName) throw new Error("Creative storage is not configured. Ask the platform administrator.");
  const id = randomUUID(), token = randomUUID(), contentType = png ? "image/png" : "image/jpeg";
  getAdminDb(); const bucket = getStorage().bucket(bucketName);
  const path = `studios/${studioId}/festivalCreatives/${id}.${png ? "png" : "jpg"}`;
  await bucket.file(path).save(bytes, { resumable: false, metadata: { contentType, metadata: { firebaseStorageDownloadTokens: token } } });
  const imageUrl = `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(bucket.name)}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;
  const operationId = await issueOperation(actor, "festival.mutate", { operationKind: "festival.creative_uploaded", path });
  await mutate(actor, operationId, { path }, "festival.creative_uploaded", async tx => {
    tx.create(festivalRoot(studioId).collection("festivalCreatives").doc(id), { name: file.name.slice(0, 150), year, imageUrl, path, contentType, createdAt: now(), createdBy: actor.uid }); return id;
  });
  return { id, name: file.name, imageUrl };
}
export async function campaignAudience(actor: Principal, id: string) {
  const studioId = assertWhatsAppAuthority(actor); idSchema.parse(id); const root = festivalRoot(studioId);
  const campaign = await readQuery(root.collection("festivalCampaigns").doc(id));
  if (!campaign.exists) throw new Error("Campaign not found.");
  const c = campaign.data()!, listIds: string[] = c.listIds || [];
  const documents = await Promise.all(listIds.map(listId => readQuery(root.collection("festivalRecipients").where("listIds", "array-contains", listId).limit(MAX_RECIPIENTS + 1))));
  if (documents.some(page => page.size > MAX_RECIPIENTS)) throw new Error("This recipient list is too large. Split it into smaller lists.");
  const contacts = new Map<string, Contact>(); documents.forEach(page => page.docs.forEach(doc => contacts.set(doc.id, { ...doc.data(), id: doc.id } as Contact)));
  const targets = selectAudience([...contacts.values()], listIds).sort((a, b) => a.phone.localeCompare(b.phone));
  return { targets, count: targets.length, fingerprint: keyFor(JSON.stringify({ revision: c.revision, targets })) };
}
export async function createRun(actor: Principal, raw: unknown) {
  const input = z.object({ requestId: operationSchema, campaignId: idSchema, mode: z.enum(["now", "schedule", "test"]), phone: z.string().max(40).optional(), audienceFingerprint: z.string().max(64).optional(), consent: z.literal(true) }).parse(raw);
  const studioId = assertWhatsAppAuthority(actor), root = festivalRoot(studioId);
  const account = accountForStudio(studioId);
  if (!account) throw new Error("WhatsApp is not configured for this studio.");
  if ((process.env.CRON_SECRET || "").length < 32) throw new Error("Background sending is not configured. Ask the platform administrator.");
  return mutate(actor, input.requestId, input, "festival.send_requested", async (tx, studio) => {
    const ref = root.collection("festivalCampaigns").doc(input.campaignId), snap = await tx.get(ref), c = snap.data();
    if (!c) throw new Error("Campaign not found.");
    let targets: { id: string; name: string; phone: string }[];
    if (input.mode === "test") {
      const phone = normalizeFestivalPhone(input.phone); if (!phone) throw new Error("Enter a valid test number.");
      targets = [{ id: keyFor(phone), name: "Test recipient", phone }];
    } else {
      const listIds: string[] = c.listIds || [];
      const pages = await Promise.all(listIds.map(listId => tx.get(root.collection("festivalRecipients").where("listIds", "array-contains", listId).limit(MAX_RECIPIENTS + 1))));
      if (pages.some(page => page.size > MAX_RECIPIENTS)) throw new Error("This recipient list is too large. Split it into smaller lists.");
      const contacts = new Map<string, Contact>(); pages.forEach(page => page.docs.forEach(doc => contacts.set(doc.id, { ...doc.data(), id: doc.id } as Contact)));
      targets = selectAudience([...contacts.values()], listIds).sort((a, b) => a.phone.localeCompare(b.phone));
      if (keyFor(JSON.stringify({ revision: c.revision, targets })) !== input.audienceFingerprint) throw new Error("Recipient audience changed. Review this send again.");
    }
    if (!targets.length) throw new Error("Select a list with active recipients who have not opted out.");
    if (input.mode !== "test" && (c.status !== "approved" || c.locked)) throw new Error("Approve the campaign before sending.");
    if (c.status === "archived") throw new Error("Archived campaigns cannot be sent.");
    const template = account.templates.find(t => t.name === c.templateName && t.header === "image" && t.parameters === 2);
    if (!template || !c.imageUrl || !c.message) throw new Error("A creative, message and configured image template are required.");
    const due = input.mode === "schedule" ? festivalSchedule(c.date, studio.timezone || "Asia/Kolkata") : new Date();
    if (input.mode === "schedule" && due.getTime() <= Date.now()) throw new Error("Choose a future send date.");
    tx.create(root.collection("festivalRuns").doc(input.requestId), { campaignId: input.campaignId, name: c.name, year: c.year, mode: input.mode, state: "queued", dueAt: Timestamp.fromDate(due), createdAt: now(), actorUid: actor.uid,
      snapshot: { message: c.message, imageUrl: c.imageUrl, templateName: template.name, templateLanguage: template.language, phoneNumberId: account.phoneNumberId },
      audience: targets, total: targets.length, cursor: 0, accepted: 0, failed: 0, unknown: 0, skipped: 0, consentConfirmedAt: now() });
    if (input.mode !== "test") tx.update(ref, { locked: true, status: input.mode === "schedule" ? "scheduled" : "sending", runId: input.requestId, updatedAt: now() });
    return input.requestId;
  });
}
export async function exportRun(actor: Principal, id: string) {
  const studioId = assertWhatsAppAuthority(actor); idSchema.parse(id);
  const root = festivalRoot(studioId), ref = root.collection("festivalRuns").doc(id), run = await readQuery(ref);
  if (!run.exists) throw new Error("Send not found.");
  const jobs = await readQuery(ref.collection("jobs").limit(MAX_RECIPIENTS));
  const receipts = new Map<string, DocumentData>();
  const ids = jobs.docs.map(doc => doc.data().providerMessageId).filter((value): value is string => typeof value === "string");
  for (let i = 0; i < ids.length; i += 100) {
    const docs = await withFirestoreQuota(() => getAdminDb().getAll(...ids.slice(i, i + 100).map(messageId => root.collection("whatsappDelivery").doc(keyFor(messageId)))));
    docs.forEach(doc => { if (doc.exists) receipts.set(doc.id, doc.data()!); });
  }
  const byPhone = new Map(jobs.docs.map(doc => [doc.data().target.phone as string, doc.data()]));
  const rows = (run.data()!.audience as { name: string; phone: string }[]).map(target => {
    const job = byPhone.get(target.phone), receipt = job?.providerMessageId ? receipts.get(keyFor(job.providerMessageId)) : null;
    return [target.name, target.phone, job?.state || (run.data()?.state === "cancelled" ? "skipped" : "pending"), receipt?.status || "", receipt?.error || job?.error || "", job?.providerMessageId || ""].map(csvCell).join(",");
  });
  return ["Name,WhatsApp Number,Send status,Delivery status,Error,Provider message ID", ...rows].join("\r\n");
}
export async function runDetail(actor: Principal, id: string, after?: string) {
  const studioId = assertWhatsAppAuthority(actor); idSchema.parse(id);
  const ref = festivalRoot(studioId).collection("festivalRuns").doc(id), run = await readQuery(ref);
  if (!run.exists) throw new Error("Send not found.");
  let query = ref.collection("jobs").orderBy(FieldPath.documentId()).limit(51);
  if (after) query = query.startAfter(idSchema.parse(after));
  const jobs = await readQuery(query);
  const rows = await Promise.all(jobs.docs.slice(0, 50).map(async doc => {
    const job = doc.data(); const delivery = job.providerMessageId ? (await readQuery(festivalRoot(studioId).collection("whatsappDelivery").doc(keyFor(job.providerMessageId)))).data() : null;
    return { ...cleanDoc(job), id: doc.id, delivery: delivery?.status || "", deliveryError: delivery?.error || "" };
  }));
  const { audience: _audience, ...summary } = run.data()!; void _audience;
  return { run: { ...cleanDoc(summary), id: run.id }, rows, nextCursor: jobs.size > 50 ? jobs.docs[49].id : null };
}
export async function runAction(actor: Principal, raw: unknown) {
  const input = z.object({ requestId: operationSchema, id: idSchema, action: z.enum(["cancel", "retry"]) }).parse(raw);
  return mutate(actor, input.requestId, input, `festival.send_${input.action}`, async tx => {
    const root = festivalRoot(actor.studioId!), ref = root.collection("festivalRuns").doc(input.id), snap = await tx.get(ref);
    const run = snap.data(); if (!run) throw new Error("Send not found.");
    if (input.action === "cancel") {
      if (!["queued", "running", "blocked"].includes(run.state)) throw new Error("This send is already finished.");
      const outstanding = await tx.get(ref.collection("jobs").where("state", "in", ["sending", "retry"]).limit(200));
      if (outstanding.size === 200) throw new Error("Send is busy. Try cancellation again shortly.");
      let uncertain = 0, skipped = run.total - run.cursor;
      outstanding.docs.forEach(doc => {
        const sending = doc.data().state === "sending"; if (sending) uncertain++; else skipped++;
        tx.update(doc.ref, { state: sending ? "unknown" : "skipped", nextAttemptAt: FieldValue.delete(), leaseUntil: FieldValue.delete(), retryable: false, error: sending ? "Cancelled while in progress. This message may still arrive; verify manually." : "Remaining send cancelled." });
      });
      tx.update(ref, { state: "cancelled", cursor: run.total, unknown: run.unknown + uncertain, skipped: run.skipped + skipped, cancelledAt: now(), cancelledBy: actor.uid });
      if (run.mode !== "test") tx.update(root.collection("festivalCampaigns").doc(run.campaignId), { status: "cancelled", updatedAt: now() });
    } else {
      if (!["completed", "attention"].includes(run.state)) throw new Error("Wait for this send to finish before retrying failures.");
      const jobs = await tx.get(ref.collection("jobs").where("state", "==", "failed").limit(100));
      const retryable = jobs.docs.filter(doc => doc.data().retryable);
      if (!retryable.length) throw new Error("No safe failures to retry. Uncertain sends require a manual check.");
      retryable.forEach(doc => tx.update(doc.ref, { state: "retry", nextAttemptAt: now(), attempts: 0 }));
      tx.update(ref, { state: "running", dueAt: now(), failed: run.failed - retryable.length });
      if (run.mode !== "test") tx.update(root.collection("festivalCampaigns").doc(run.campaignId), { status: "sending", updatedAt: now() });
    }
    return ref.id;
  });
}
