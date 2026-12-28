import { operationTransactions } from "@/lib/operation-receipts";
import "server-only";
import { FieldPath, Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { readQuery, withFirestoreQuota } from "@/lib/firebase/reads";
import type { Principal } from "@/lib/auth/server";
import { accountForStudio, type WhatsAppAccount } from "./config";
import { assertWhatsAppAuthority, deliveryState, keyFor, replyOpen, sendSchema } from "./logic";
import { inspectWhatsAppEvent } from "./webhook";

function root(studioId: string) { return getAdminDb().doc(`studios/${studioId}`); }
const millis = (value: unknown) => value instanceof Timestamp ? value.toMillis() : 0;
export async function inbox(actor: Principal, cursor?: string) {
  const studioId = assertWhatsAppAuthority(actor);
  const account = accountForStudio(studioId);
  let query = root(studioId).collection("whatsappConversations").orderBy("updatedAt", "desc").orderBy(FieldPath.documentId(), "desc").limit(51);
  if (cursor) {
    const anchor = await readQuery(root(studioId).collection("whatsappConversations").doc(cursor));
    if (!anchor.exists) throw new Error("Invalid page.");
    query = query.startAfter(anchor);
  }
  const snapshot = await readQuery(query);
  return { configured: !!account, displayNumber: account?.displayNumber || "", templates: account?.templates.filter(t => t.header !== "image") || [],
    conversations: snapshot.docs.slice(0, 50).map(doc => { const d = doc.data(); return { id: doc.id, to: d.to as string, name: d.name as string, preview: d.preview as string, unread: d.unread as number, updatedAt: millis(d.updatedAt) }; }),
    nextCursor: snapshot.size > 50 ? snapshot.docs[49].id : null };
}
export async function conversation(actor: Principal, id: string, cursor?: string) {
  const studioId = assertWhatsAppAuthority(actor);
  const ref = root(studioId).collection("whatsappConversations").doc(id);
  const summary = await readQuery(ref);
  if (!summary.exists) throw new Error("Conversation not found.");
  let query = ref.collection("messages").orderBy("createdAt", "desc").orderBy(FieldPath.documentId(), "desc").limit(51);
  if (cursor) {
    const anchor = await readQuery(ref.collection("messages").doc(cursor));
    if (!anchor.exists) throw new Error("Invalid page.");
    query = query.startAfter(anchor);
  }
  const snapshot = await readQuery(query);
  const entries = await Promise.all(snapshot.docs.slice(0, 50).map(async doc => {
    const d = doc.data();
    const delivery = d.direction === "outgoing" && d.providerMessageId ? (await readQuery(root(studioId).collection("whatsappDelivery").doc(keyFor(d.providerMessageId)))).data() : null;
    return { id: doc.id, body: d.body as string, direction: d.direction as string, status: (delivery?.status || d.status) as string,
      error: (delivery?.error || d.error || "") as string, type: d.type as string, createdAt: millis(d.createdAt) };
  }));
  const d = summary.data()!;
  return { entries: entries.reverse(), lastInboundId: (d.lastInboundId || "") as string, readVersion: (d.readVersion || 0) as number, canReply: replyOpen(millis(d.lastInboundAt)),
    nextCursor: snapshot.size > 50 ? snapshot.docs[49].id : null };
}
export async function markRead(actor: Principal, id: string, lastInboundId: string, readVersion: number) {
  const studioId = assertWhatsAppAuthority(actor);
  const ref = root(studioId).collection("whatsappConversations").doc(id);
  await withFirestoreQuota(() => getAdminDb().runTransaction(async tx => {
    const doc = await tx.get(ref);
    // A new arrival after the loaded snapshot must remain unread.
    if (doc.exists && doc.data()?.lastInboundId === lastInboundId && doc.data()?.readVersion === readVersion) tx.update(ref, { unread: 0 });
  }));
}
export async function sendMessage(actor: Principal, raw: unknown) {
  const studioId = assertWhatsAppAuthority(actor);
  const input = sendSchema.parse(raw);
  const account = accountForStudio(studioId);
  if (!account) throw new Error("WhatsApp is not configured for this studio.");
  const template = input.templateName ? account.templates.find(t => t.name === input.templateName) : null;
  if (input.templateName && (!template || template.header === "image" || template.parameters !== input.parameters.length)) throw new Error("Select a configured template and fill all parameters.");
  const conversationId = keyFor(`${account.phoneNumberId}:${input.to}`);
  const ref = root(studioId).collection("whatsappConversations").doc(conversationId);
  const message = ref.collection("messages").doc(input.requestId);
  // Operation identity is tenant-wide, including the recipient and complete intent.
  const operation = root(studioId).collection("whatsappOperations").doc(input.requestId);
  const fingerprint = keyFor(JSON.stringify(input));
  const reserved = await withFirestoreQuota(() => operationTransactions(actor, "whatsapp.send", { ...input, operationId: input.requestId }, { replayValue: false }).runTransaction(async tx => {
    const [old, chat, member, studio] = await Promise.all([tx.get(operation), tx.get(ref), tx.get(root(studioId).collection("members").doc(actor.uid)), tx.get(root(studioId))]);
    if (studio.data()?.status !== "active" || member.data()?.status !== "active" || !member.data()?.roles?.some((r: string) => r === "owner" || r === "staff")) throw new Error("Access denied.");
    if (old.exists) {
      if (old.data()?.fingerprint !== fingerprint || old.data()?.actorUid !== actor.uid) throw new Error("Request ID already used.");
      return false;
    }
    if (!template && (!chat.exists || chat.data()?.phoneNumberId !== account.phoneNumberId || !replyOpen(millis(chat.data()?.lastInboundAt)))) throw new Error("The reply window is closed. Use an approved template.");
    const now = Timestamp.now();
    const body = template ? `Template: ${template.name}\n${input.parameters.join("\n")}` : input.body;
    tx.create(operation, { fingerprint, actorUid: actor.uid, conversationId, createdAt: now });
    tx.create(message, { body, direction: "outgoing", type: template ? "template" : "text", status: "sending", createdAt: now, actorUid: actor.uid, consentConfirmed: true,
      ...(template ? { templateName: template.name, templateLanguage: template.language, parameters: input.parameters } : {}) });
    tx.set(ref, { to: input.to, phoneNumberId: account.phoneNumberId, name: chat.data()?.name || input.to, unread: chat.data()?.unread || 0, preview: body.slice(0, 200), updatedAt: now }, { merge: true });
    tx.create(root(studioId).collection("auditEvents").doc(`whatsapp-${input.requestId}`), { studioId, actorUid: actor.uid, action: "whatsapp.send_requested", targetId: input.requestId, createdAt: now, result: "reserved" });
    return true;
  }));
  if (!reserved) {
    const stored = (await readQuery(operation)).data();
    const originalConversationId = String(stored?.conversationId || conversationId);
    const originalMessage = root(studioId).collection("whatsappConversations").doc(originalConversationId).collection("messages").doc(input.requestId);
    return { conversationId: originalConversationId, message: (await readQuery(originalMessage)).data()?.status || "sending" };
  }
  let outcome: { status: string; providerMessageId?: string; error?: string };
  try {
    const response = await fetch(`https://graph.facebook.com/${account.graphVersion}/${account.phoneNumberId}/messages`, {
      method: "POST", headers: { Authorization: `Bearer ${account.accessToken}`, "Content-Type": "application/json" }, signal: AbortSignal.timeout(15000),
      body: JSON.stringify({ messaging_product: "whatsapp", to: input.to, ...(template ? { type: "template", template: { name: template.name, language: { code: template.language }, ...(input.parameters.length ? { components: [{ type: "body", parameters: input.parameters.map(text => ({ type: "text", text })) }] } : {}) } } : { type: "text", text: { body: input.body, preview_url: false } }) }),
    });
    const payload = await response.json().catch(() => null);
    const providerMessageId = payload?.messages?.[0]?.id;
    outcome = response.ok && typeof providerMessageId === "string" ? { status: "accepted", providerMessageId } : {
      status: response.status >= 500 || response.ok ? "unknown" : "failed", error: `WhatsApp did not confirm delivery (HTTP ${response.status}${typeof payload?.error?.code === "number" ? `, code ${payload.error.code}` : ""}).` };
  } catch { outcome = { status: "unknown", error: "Send outcome is unconfirmed. Check WhatsApp before creating another send." }; }
  // Never retry an external send after a finalization failure.
  try {
    const batch = getAdminDb().batch();
    batch.update(message, outcome);
    batch.create(root(studioId).collection("auditEvents").doc(`whatsapp-outcome-${input.requestId}`), { studioId, actorUid: actor.uid, action: "whatsapp.send_completed", targetId: input.requestId, result: outcome.status, createdAt: Timestamp.now() });
    await withFirestoreQuota(() => batch.commit());
  } catch { return { conversationId, message: "unknown" }; }
  return { conversationId, message: outcome.status };
}

export async function receiveEvent(account: WhatsAppAccount, payload: unknown) {
  const event = inspectWhatsAppEvent(payload, account.phoneNumberId);
  for (const incoming of event.messages) {
    const chat = root(account.studioId).collection("whatsappConversations").doc(keyFor(`${account.phoneNumberId}:${incoming.senderMobile}`));
    const id = keyFor(incoming.providerMessageId);
    const message = chat.collection("messages").doc(id);
    await withFirestoreQuota(() => getAdminDb().runTransaction(async tx => {
      const recipientRef = root(account.studioId).collection("festivalRecipients").doc(keyFor(incoming.senderMobile));
      const [old, summary, studio, recipient] = await Promise.all([tx.get(message), tx.get(chat), tx.get(root(account.studioId)), tx.get(recipientRef)]);
      if (old.exists || studio.data()?.status !== "active") return;
      const now = Timestamp.now(); const d = summary.data();
      const newestInbound = incoming.sentAt.getTime() >= millis(d?.lastInboundAt);
      if (/^(stop|unsubscribe|stop all)$/i.test(incoming.body.trim())) {
        tx.set(recipientRef, { phone: incoming.senderMobile, name: recipient.data()?.name || incoming.senderName || incoming.senderMobile, listIds: recipient.data()?.listIds || [], active: recipient.data()?.active !== false, optedOut: true, updatedAt: now, updatedBy: "system:whatsapp" }, { merge: true });
        tx.create(root(account.studioId).collection("auditEvents").doc(`festival-optout-${id}`), { studioId: account.studioId, actorUid: "system:whatsapp", action: "festival.recipient_opted_out", targetId: recipientRef.id, createdAt: now });
      }
      tx.create(message, { body: incoming.body, direction: "incoming", type: incoming.messageType, mediaId: incoming.mediaId, providerMessageId: incoming.providerMessageId, status: "received", createdAt: Timestamp.fromDate(incoming.sentAt), receivedAt: now });
      tx.set(chat, { to: incoming.senderMobile, phoneNumberId: account.phoneNumberId, name: incoming.senderName || d?.name || incoming.senderMobile,
        unread: (d?.unread || 0) + 1, readVersion: (d?.readVersion || 0) + 1, ...(newestInbound ? { lastInboundAt: Timestamp.fromDate(incoming.sentAt), lastInboundId: id } : {}),
        ...(incoming.sentAt.getTime() >= millis(d?.updatedAt) ? { preview: incoming.body.slice(0, 200), updatedAt: Timestamp.fromDate(incoming.sentAt) } : {}) }, { merge: true });
      tx.create(root(account.studioId).collection("auditEvents").doc(`whatsapp-in-${id}`), { studioId: account.studioId, actorUid: "system:whatsapp", action: "whatsapp.message_received", targetId: id, result: "success", createdAt: now });
    }));
  }
  for (const status of event.deliveryStatuses) {
    const ref = root(account.studioId).collection("whatsappDelivery").doc(keyFor(status.providerMessageId));
    await withFirestoreQuota(() => getAdminDb().runTransaction(async tx => {
      const [old, studio] = await Promise.all([tx.get(ref), tx.get(root(account.studioId))]);
      if (studio.data()?.status !== "active") return;
      const next = deliveryState(old.data()?.status, status.status);
      if (next !== old.data()?.status) tx.set(ref, { status: next, error: status.errorMessage || "", occurredAt: Timestamp.fromDate(status.occurredAt) });
    }));
  }
  return { messages: event.messages.length, statuses: event.deliveryStatuses.length };
}

