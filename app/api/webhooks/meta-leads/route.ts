import { leadConnections } from "@/lib/meta-leads/config";
import { parseLeadNotifications } from "@/lib/meta-leads/logic";
import { importLead } from "@/lib/meta-leads/service";
import { secureEqual, verifyWhatsAppSignature } from "@/lib/whatsapp/webhook";

export const runtime = "nodejs";
export const maxDuration = 60;
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  try {
    const connections = leadConnections();
    if (!connections.length) return new Response("Meta leads are not configured", { status: 503 });
    if (params.get("hub.mode") !== "subscribe" || !params.get("hub.challenge") || !connections.some(c => secureEqual(params.get("hub.verify_token") || "", c.verifyToken))) return new Response("Verification failed", { status: 403 });
    return new Response(params.get("hub.challenge"), { headers: { "Content-Type": "text/plain" } });
  } catch { return new Response("Meta leads are not configured", { status: 503 }); }
}
export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return new Response("JSON required", { status: 415 });
  const reader = request.body?.getReader();
  if (!reader) return new Response("Missing body", { status: 400 });
  const chunks: Uint8Array[] = []; let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      size += value.byteLength;
      if (size > 1024 * 1024) { await reader.cancel(); return new Response("Payload too large", { status: 413 }); }
      chunks.push(value);
    }
  } catch { return new Response("Invalid body", { status: 400 }); }
  finally { reader.releaseLock(); }
  try {
    const connections = leadConnections();
    if (!connections.length) return new Response("Meta leads are not configured", { status: 503 });
    const raw = Buffer.concat(chunks);
    const authorized = connections.filter(c => verifyWhatsAppSignature(raw, request.headers.get("x-hub-signature-256"), c.appSecret));
    if (!authorized.length) return new Response("Invalid signature", { status: 401 });
    let events;
    try { events = parseLeadNotifications(JSON.parse(raw.toString("utf8"))); }
    catch { return new Response("Invalid lead event", { status: 400 }); }
    const counts = { created: 0, duplicate: 0, ignored: 0, inactive: 0 };
    for (const event of events) {
      const connection = authorized.find(c => c.pageId === event.pageId);
      if (!connection) { counts.ignored++; continue; }
      const result = await importLead(connection, event);
      counts[result]++;
    }
    return Response.json({ received: true, ...counts });
  } catch {
    // Non-200 allows Meta to retry. Earlier committed leads remain idempotent.
    return new Response("Unable to retrieve or save lead; retry required", { status: 503 });
  }
}
