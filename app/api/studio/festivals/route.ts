import { operationErrorMessage } from "@/lib/operation-intent";
import { z } from "zod";
import { requireWorkspace } from "@/lib/auth/server";
import { campaignAction, campaignAudience, commitImport, createRun, exportRun, festivalConfig, festivalPage, previewImport, runAction, runDetail, saveCampaign, saveList, saveRecipient, uploadCreative } from "@/lib/festivals/service";
import { recipientTemplate } from "@/lib/festivals/excel";

export const runtime = "nodejs";
export const maxDuration = 60;
async function actor() { try { return await requireWorkspace("/studio"); } catch { return null; } }
function failure(error: unknown) {
  const receiptError = operationErrorMessage(error);
  if (receiptError) return Response.json({ error: receiptError, code: (error as Error).message }, { status: 422 });
  const message = error instanceof z.ZodError ? error.issues[0]?.message || "Invalid input." : error instanceof Error ? error.message : "Unable to complete this action.";
  // Do not expose provider responses, SDK errors or credential/configuration details.
  const known = /^(Access denied\.|Request identity|Enter a valid|Only unlocked|A recipient|A draft|Approve |Choose |Campaign |This campaign|This send|This recipient|Wait for|No safe|Select |A creative|WhatsApp is not|Background sending|Creative |Use |Upload |Workbook |Invalid workbook|The first row|The workbook|Import |Send not|Send is|Recipient |Excel files|A campaign|The recipient)/;
  return Response.json({ error: error instanceof z.ZodError || known.test(message) ? message : "Unable to complete this action. Refresh and retry the same request." }, { status: 400 });
}
export async function GET(request: Request) {
  const principal = await actor(); if (!principal) return Response.json({ error: "Access denied." }, { status: 403 });
  try {
    const params = new URL(request.url).searchParams, kind = params.get("kind") || "campaigns";
    if (kind === "template") return new Response(new Uint8Array(await recipientTemplate()), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": 'attachment; filename="festival-recipients.xlsx"', "Cache-Control": "no-store" } });
    if (kind === "report") return new Response(await exportRun(principal, params.get("id") || ""), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="festival-delivery.csv"', "Cache-Control": "no-store" } });
    if (kind === "audience") { const { count, fingerprint } = await campaignAudience(principal, params.get("id") || ""); return Response.json({ count, fingerprint }, { headers: { "Cache-Control": "no-store" } }); }
    const data = kind === "config" ? await festivalConfig(principal) : kind === "run" ? await runDetail(principal, params.get("id") || "", params.get("after") || undefined) : await festivalPage(principal, kind, params.get("after") || undefined);
    return Response.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return failure(error); }
}
export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return Response.json({ error: "Access denied." }, { status: 403 });
  const principal = await actor(); if (!principal) return Response.json({ error: "Access denied." }, { status: 403 });
  try {
    const multipart = request.headers.get("content-type")?.startsWith("multipart/form-data");
    const limit = multipart ? 6 * 1024 * 1024 : 20000;
    if (Number(request.headers.get("content-length")) > limit) return Response.json({ error: "Request too large." }, { status: 413 });
    // Bound the stream even when Content-Length is absent or inaccurate.
    const reader = request.body?.getReader(); if (!reader) throw new Error("Invalid input.");
    const chunks: Uint8Array[] = []; let length = 0;
    for (;;) { const part = await reader.read(); if (part.done) break; length += part.value.byteLength; if (length > limit) { await reader.cancel(); return Response.json({ error: "Request too large." }, { status: 413 }); } chunks.push(part.value); }
    const body = Buffer.concat(chunks);
    if (multipart) {
      const form = await new Response(body, { headers: { "Content-Type": request.headers.get("content-type")! } }).formData();
      const file = form.get("file"); if (!(file instanceof File)) throw new Error("Upload a file.");
      if (form.get("action") === "upload") return Response.json(await uploadCreative(principal, file, Number(form.get("year")) || new Date().getFullYear()));
      return Response.json(await previewImport(principal, file, String(form.get("listId") || ""), form.get("updateExisting") === "true"));
    }
    const input = JSON.parse(body.toString("utf8"));
    let id: unknown;
    switch (input.action) {
      case "saveList": id = await saveList(principal, input); break;
      case "saveRecipient": id = await saveRecipient(principal, input); break;
      case "saveCampaign": id = await saveCampaign(principal, input); break;
      case "campaignAction": id = await campaignAction(principal, { ...input, action: input.operation }); break;
      case "send": id = await createRun(principal, input); break;
      case "runAction": id = await runAction(principal, { ...input, action: input.operation }); break;
      case "import": return Response.json(await commitImport(principal, String(input.id || "")));
      default: throw new Error("Invalid input.");
    }
    return Response.json({ id });
  } catch (error) { return failure(error); }
}
