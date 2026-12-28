import { accounts } from "@/lib/whatsapp/config";
import { secureEqual } from "@/lib/whatsapp/webhook";
import { processFestivalStudio } from "@/lib/festivals/worker";

export const runtime = "nodejs";
export const maxDuration = 300;
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET || "";
  if (secret.length < 32 || !secureEqual(request.headers.get("authorization") || "", `Bearer ${secret}`)) return Response.json({ error: "Unauthorized." }, { status: 401 });
  const started = Date.now(); let processed = 0, failed = 0;
  const configured = accounts();
  // Rotate the first studio so a short tick never consistently favors one tenant.
  const offset = configured.length ? Math.floor(started / 60000) % configured.length : 0;
  for (let n = 0; n < configured.length && Date.now() - started < 180000; n++) {
    try { processed += await processFestivalStudio(configured[(offset + n) % configured.length].studioId, started + 240000); }
    catch { failed++; }
  }
  return Response.json({ processed, failed }, { status: failed ? 503 : 200, headers: { "Cache-Control": "no-store" } });
}
