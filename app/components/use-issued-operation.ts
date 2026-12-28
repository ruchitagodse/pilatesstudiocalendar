"use client";
import { useCallback, useRef } from "react";
import { prepareOperationAction } from "@/app/operation-actions";
import type { OperationKind } from "@/lib/operation-intent";

/** Keep server issuance across retries; never silently reissue after a committed failure. */
export function useIssuedOperation<S extends { error?: string }>(kind: OperationKind, action: (state: S, form: FormData) => Promise<S>) {
  const issued = useRef(new Map<string, Promise<{ operationId?: string; error?: string }>>());
  return useCallback(async (state: S, form: FormData): Promise<S> => {
    // A local cache key only; server validation uses its versioned per-kind schema.
    const key = JSON.stringify([...form.entries()].filter(([name, v]) => name !== "operationId" && typeof v === "string").sort(([a], [b]) => a.localeCompare(b)));
    let preparation = issued.current.get(key);
    if (!preparation) {
      preparation = prepareOperationAction(kind, form);
      issued.current.set(key, preparation);
    }
    let prepared: Awaited<typeof preparation>;
    try { prepared = await preparation; }
    catch { issued.current.delete(key); return { ...state, error: "Unable to prepare this request. Please try again." }; }
    if (!prepared.operationId) { issued.current.delete(key); return { ...state, error: prepared.error ?? "Unable to prepare this request." }; }
    const request = new FormData();
    for (const [name, value] of form.entries()) request.append(name, value);
    request.set("operationId", prepared.operationId);
    const result = await action(state, request);
    if ((result as S & { success?: string }).success) issued.current.delete(key);
    return result;
  }, [action, kind]);
}
