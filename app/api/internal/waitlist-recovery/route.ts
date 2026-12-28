import { timingSafeEqual } from "node:crypto";
import { processWaitlistRecovery } from "@/lib/waitlist-recovery";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  const headers = { "Cache-Control": "no-store" };
  if (secret.length < 32 || actual.length !== expected.length || !timingSafeEqual(actual, expected)) return Response.json({ error: "Unauthorized." }, { status: 401, headers });
  try {
    const result = await processWaitlistRecovery();
    return Response.json(result, { status: result.failed ? 503 : 200, headers });
  } catch {
    return Response.json({ error: "Waitlist recovery is temporarily unavailable." }, { status: 503, headers });
  }
}
