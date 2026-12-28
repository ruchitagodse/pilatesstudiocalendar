"use server";
import { getCurrentPrincipal } from "@/lib/auth/server";
import { issueOperation } from "@/lib/operation-receipts";
import type { OperationKind } from "@/lib/operation-intent";

export async function prepareOperationAction(kind: OperationKind, form: FormData): Promise<{ operationId?: string; error?: string }> {
  try {
    const principal = await getCurrentPrincipal();
    if (!principal || principal.workspace === "/access-denied") throw new Error("NO_ACTIVE_SESSION");
    const raw: Record<string, unknown> = Object.fromEntries(form);
    if (kind === "invitation.create") raw.roles = form.getAll("roles");
    return { operationId: await issueOperation(principal, kind, raw) };
  } catch { return { error: "Unable to prepare this request. Check your details and studio access, then try again." }; }
}

export async function prepareExternalOperationAction(kind: "whatsapp.send" | "festival.mutate", raw: Record<string, unknown>) {
  try {
    const principal = await getCurrentPrincipal();
    if (!principal || principal.workspace === "/access-denied") throw new Error("NO_ACTIVE_SESSION");
    return { operationId: await issueOperation(principal, kind, raw) };
  } catch { return { error: "Unable to prepare this request. Check your studio access and request details." }; }
}
