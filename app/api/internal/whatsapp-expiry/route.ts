import { accounts } from "@/lib/whatsapp/config";
import { secureEqual } from "@/lib/whatsapp/webhook";
import { processExpiryStudio } from "@/lib/whatsapp/expiry-worker";
import { processAutomationStudio } from "@/lib/whatsapp/automation-worker";
export const runtime = "nodejs";
export const maxDuration = 300;
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET || "", headers = { "Cache-Control": "no-store" };
  if (secret.length < 32 || !secureEqual(request.headers.get("authorization") || "", `Bearer ${secret}`)) return Response.json({ error: "Unauthorized." }, { status: 401, headers });
  const deadline = Date.now() + 240000;
  let scanned = 0, queued = 0, processed = 0, failed = 0, complete = true;
  try {
    for (const account of accounts()) {
      if (Date.now() >= deadline - 20000) { complete = false; break; }
      try {
        const result = await processExpiryStudio(account.studioId, deadline);
        scanned += result.scanned; queued += result.queued; processed += result.processed; failed += result.failed; complete &&= result.complete;
        // Recover pending action confirmations without sending a timed class reminder.
        if (Date.now() < deadline - 16000) {
          const recovery = await processAutomationStudio(account.studioId, deadline, "event");
          processed += recovery.processed; failed += recovery.failed;
        }
      } catch { failed++; }
    }
  } catch { failed++; }
  return Response.json({ scanned, queued, processed, failed, complete }, { status: failed || !complete ? 503 : 200, headers });
}
