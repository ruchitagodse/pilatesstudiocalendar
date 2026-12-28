import { requireWorkspace } from "@/lib/auth/server";
import { changeAutomationSetting, readAutomationSettings } from "@/lib/whatsapp/automation-service";
import { z } from "zod";

export const runtime = "nodejs";

function failure(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  if (message === "WhatsApp automation access is disabled by Super Admin.")
    return Response.json({ error: message }, { status: 403 });
  if (["Access denied.", "INACTIVE_STUDIO", "MEMBERSHIP_INACTIVE"].includes(message))
    return Response.json({ error: "Access denied." }, { status: 403 });
  if (["Settings changed. Refresh before making another change.", "Request ID already used."].includes(message))
    return Response.json({ error: message }, { status: 409 });
  if (error instanceof z.ZodError || error instanceof SyntaxError)
    return Response.json({ error: "Invalid settings change." }, { status: 400 });
  return Response.json({ error: "Unable to confirm settings. Refresh to check the saved switches." }, { status: 500 });
}

export async function GET() {
  let principal;
  try { principal = await requireWorkspace("/studio"); }
  catch { return Response.json({ error: "Access denied." }, { status: 403 }); }
  try {
    return Response.json(await readAutomationSettings(principal), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return failure(error); }
}

export async function PATCH(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin)
    return Response.json({ error: "Access denied." }, { status: 403 });
  let principal;
  try { principal = await requireWorkspace("/studio"); }
  catch { return Response.json({ error: "Access denied." }, { status: 403 }); }
  try {
    if (Number(request.headers.get("content-length")) > 2048)
      return Response.json({ error: "Request too large." }, { status: 413 });
    const body = await request.text();
    if (body.length > 2048) return Response.json({ error: "Request too large." }, { status: 413 });
    return Response.json(await changeAutomationSetting(principal, JSON.parse(body)), { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return failure(error); }
}
