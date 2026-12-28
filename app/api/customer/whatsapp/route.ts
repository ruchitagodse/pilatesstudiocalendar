import { requireWorkspace } from "@/lib/auth/server";
import { customerWhatsAppContact, saveCustomerWhatsAppContact } from "@/lib/whatsapp/contact-service";
import { z } from "zod";
export const runtime = "nodejs";
export async function GET() {
  try { return Response.json(await customerWhatsAppContact(await requireWorkspace("/customer")), { headers: { "Cache-Control": "no-store" } }); }
  catch { return Response.json({ error: "Unable to load WhatsApp preferences." }, { status: 403 }); }
}
export async function PUT(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return Response.json({ error: "Access denied." }, { status: 403 });
  let principal;
  try { principal = await requireWorkspace("/customer"); } catch { return Response.json({ error: "Access denied." }, { status: 403 }); }
  try {
    if (Number(request.headers.get("content-length")) > 2048) return Response.json({ error: "Request too large." }, { status: 413 });
    const body = await request.text();
    if (body.length > 2048) return Response.json({ error: "Request too large." }, { status: 413 });
    return Response.json(await saveCustomerWhatsAppContact(principal, JSON.parse(body)));
  } catch (error) {
    const invalid = error instanceof z.ZodError || error instanceof SyntaxError;
    return Response.json({ error: invalid ? "Check your number and permission choice." : "Unable to confirm your preference. Refresh to check before trying again." }, { status: invalid ? 400 : 500 });
  }
}
