import { accounts } from "@/lib/whatsapp/config";
import { secureEqual, verifyWhatsAppSignature } from "@/lib/whatsapp/webhook";
import { receiveEvent } from "@/lib/whatsapp/service";

export const runtime = "nodejs";
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  try {
    if (params.get("hub.mode") !== "subscribe" || !params.get("hub.challenge") || !accounts().some(a => secureEqual(params.get("hub.verify_token") || "", a.verifyToken))) return new Response("Verification failed", { status: 403 });
    return new Response(params.get("hub.challenge"), { headers: { "Content-Type": "text/plain" } });
  } catch { return new Response("Webhook is not configured", { status: 503 }); }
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
  const raw = Buffer.concat(chunks);
  try {
    const configured = accounts();
    if (!configured.length) return new Response("Webhook is not configured", { status: 503 });
    // Verify before parsing; phone-number routing is exclusively server configured.
    const authorized = configured.filter(a => verifyWhatsAppSignature(raw, request.headers.get("x-hub-signature-256"), a.appSecret));
    if (!authorized.length) return new Response("Invalid signature", { status: 401 });
    let payload: unknown;
    try { payload = JSON.parse(raw.toString("utf8")); } catch { return new Response("Invalid JSON", { status: 400 }); }
    for (const account of authorized) await receiveEvent(account, payload);
    return Response.json({ received: true });
  } catch { return new Response("Unable to persist webhook", { status: 500 }); }
}
