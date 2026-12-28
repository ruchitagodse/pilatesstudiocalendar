"use server";
import { kickFixedGeneration } from "@/app/fixed-worker-kick";
import { operationErrorMessage } from "@/lib/operation-intent";

import { revalidatePath } from "next/cache";
import { requireWorkspace } from "@/lib/auth/server";
import { pauseSubscription, resumeSubscription } from "@/lib/entitlements";

export type CustomerSubscriptionActionState = { error?: string; success?: string };

function message(error: unknown) {
  const operationError = operationErrorMessage(error); if (operationError) return operationError;
  const code = error instanceof Error ? error.message : "Unable to update your membership.";
  return ({
    PAUSE_NOT_ELIGIBLE: "This fixed-day plan is not eligible for pause.",
    PAUSE_ALLOWANCE_EXCEEDED: "That pause exceeds your remaining allowance.",
    SUBSCRIPTION_INACTIVE: "Only an active subscription can be paused.",
    SUBSCRIPTION_NOT_PAUSED: "Your subscription is no longer paused.",
    FORBIDDEN_PAUSE: "You can only pause your own subscription.",
  } as Record<string, string>)[code] ?? code;
}

export async function requestOwnResumeAction(_: CustomerSubscriptionActionState, form: FormData): Promise<CustomerSubscriptionActionState> {
  try {
    const principal = await requireWorkspace("/customer");
    await resumeSubscription(principal, Object.fromEntries(form)); kickFixedGeneration(principal.studioId);
    revalidatePath("/customer");
    revalidatePath("/customer/entitlements");
    return { success: "Your subscription is active again. Any unused pause days remain available." };
  } catch (error) {
    return { error: message(error) };
  }
}

export async function requestOwnPauseAction(_: CustomerSubscriptionActionState, form: FormData): Promise<CustomerSubscriptionActionState> {
  try {
    const principal = await requireWorkspace("/customer");
    await pauseSubscription(principal, Object.fromEntries(form)); kickFixedGeneration(principal.studioId);
    revalidatePath("/customer");
    revalidatePath("/customer/entitlements");
    return { success: "Your subscription is paused. Existing bookings and sessions are unchanged." };
  } catch (error) {
    return { error: message(error) };
  }
}
