import type { Principal } from "../lib/auth/server";
import { canonicalOperationIntent, type OperationKind } from "../lib/operation-intent";
import { operationReceiptPath, parseOperationInput } from "../lib/operation-receipts";

/** Fixture issuance for existing in-memory provider tests. Never replaces an existing binding. */
export async function seedMemoryReceipt(rows: Map<string, Record<string, unknown>>, actor: Principal, kind: OperationKind, raw: Record<string, unknown>) {
  const operationId = String(raw.requestId);
  const input = await parseOperationInput(kind, { ...raw, operationId });
  const path = operationReceiptPath(actor, operationId);
  if (!rows.has(path)) rows.set(path, {
    schemaVersion: 1, operationId, studioId: actor.studioId, actorUid: actor.uid, kind,
    canonical: canonicalOperationIntent(kind, input), context: {}, status: "issued", provenance: "new",
  });
}
