import { accounts } from "@/lib/whatsapp/config";
import { secureEqual } from "@/lib/whatsapp/webhook";
import { processAutomationStudio } from "@/lib/whatsapp/automation-worker";
export const runtime = "nodejs";
export const maxDuration = 300;
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET || "";
  if (secret.length < 32 || !secureEqual(request.headers.get("authorization") || "", `Bearer ${secret}`)) return Response.json({ error: "Unauthorized." }, { status: 401 });
  const start = Date.now(); let processed = 0, failed = 0;
  try {
    const configured = accounts(), offset = configured.length ? Math.floor(start / 60000) % configured.length : 0;
    for (let n = 0; n < configured.length && Date.now() < start + 220000; n++) {
      try {
        const result = await processAutomationStudio(configured[(offset + n) % configured.length].studioId, Math.min(Date.now() + 50000, start + 240000));
        processed += result.processed; failed += result.failed;
      } catch { failed++; }
    }
  } catch { failed++; }
  return Response.json({ processed, failed }, { status: failed ? 503 : 200, headers: { "Cache-Control": "no-store" } });
}
