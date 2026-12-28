import { operationErrorMessage } from "@/lib/operation-intent";
import { requireWorkspace } from "@/lib/auth/server";
import { conversation, inbox, markRead, sendMessage } from "@/lib/whatsapp/service";
import { z } from "zod";

export const runtime = "nodejs";
const idSchema = z.string().regex(/^[a-f0-9]{64}$/);
const cursorSchema = z.string().regex(/^[a-f0-9-]{1,64}$/);
async function actor() {
  try { return await requireWorkspace("/studio"); } catch { return null; }
}
export async function GET(request: Request) {
  const principal = await actor();
  if (!principal) return Response.json({ error: "Access denied." }, { status: 403 });
  const params = new URL(request.url).searchParams;
  try {
    const id = params.has("conversation") ? idSchema.parse(params.get("conversation")) : null;
    const cursor = params.has("cursor") ? cursorSchema.parse(params.get("cursor")) : undefined;
    return Response.json(id ? await conversation(principal, id, cursor) : await inbox(principal, cursor), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return Response.json({ error: error instanceof z.ZodError ? "Invalid request." : "Unable to load WhatsApp. Check configuration and try Refresh." }, { status: 400 });
  }
}
export async function POST(request: Request) {
  // Cookie-authenticated mutations must originate from this application's origin.
  if (request.headers.get("origin") !== new URL(request.url).origin) return Response.json({ error: "Access denied." }, { status: 403 });
  const principal = await actor();
  if (!principal) return Response.json({ error: "Access denied." }, { status: 403 });
  if (Number(request.headers.get("content-length")) > 20000) return Response.json({ error: "Request too large." }, { status: 413 });
  try {
    const raw = await request.text();
    if (raw.length > 20000) return Response.json({ error: "Request too large." }, { status: 413 });
    return Response.json(await sendMessage(principal, JSON.parse(raw)));
  } catch (error) {
    const receiptError = operationErrorMessage(error);
    if (receiptError) return Response.json({ error: receiptError, code: (error as Error).message }, { status: 422 });
    const message = error instanceof z.ZodError ? error.issues[0]?.message : error instanceof Error && ["Access denied.", "WhatsApp is not configured for this studio.", "Select a configured template and fill all parameters.", "Request ID already used.", "The reply window is closed. Use an approved template."].includes(error.message) ? error.message : "Unable to confirm send. Retry the same request to check its status.";
    const definitive = error instanceof z.ZodError || ["Access denied.", "WhatsApp is not configured for this studio.", "Select a configured template and fill all parameters.", "Request ID already used.", "The reply window is closed. Use an approved template."].includes(message || "");
    return Response.json({ error: message }, { status: definitive ? 422 : 500 });
  }
}
export async function PATCH(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return Response.json({ error: "Access denied." }, { status: 403 });
  const principal = await actor();
  if (!principal) return Response.json({ error: "Access denied." }, { status: 403 });
  try {
    const input = z.object({ id: idSchema, lastInboundId: idSchema, readVersion: z.number().int().nonnegative() }).parse(await request.json());
    await markRead(principal, input.id, input.lastInboundId, input.readVersion);
    return Response.json({ success: true });
  } catch { return Response.json({ error: "Unable to mark messages read." }, { status: 400 }); }
}
