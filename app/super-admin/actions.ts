"use server";
import { ZodError } from "zod";
import { kickFixedGeneration } from "@/app/fixed-worker-kick";
import { operationErrorMessage } from "@/lib/operation-intent";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { requireSuperAdmin } from "@/lib/auth/server";
import { provisionStudio, updateStudioLifecycle, updateStudioManagement } from "@/lib/provisioning";
import { updateStudioTheme } from "@/lib/studio-theme";
import { themePreferenceCookieName } from "@/lib/theme-preference";
import { createBrandPalette } from "@/lib/brand-palettes";
import { assignStudioCommercialPlan, saveCommercialTemplate } from "@/lib/commercial";
import { commercialPlanIdSchema } from "@/lib/commercial-logic";
import { commercialAssignmentFormInput, commercialTemplateFormInput } from "@/lib/commercial-presentation";
import { changeAutomationAccess } from "@/lib/whatsapp/automation-access-service";

export async function whatsappAutomationAccessAction(raw: unknown) {
  try {
    const result = await changeAutomationAccess(await requireSuperAdmin(), raw);
    revalidatePath("/super-admin");
    revalidatePath("/studio/whatsapp/automations");
    return { result };
  } catch (error) {
    return { error: error instanceof ZodError ? "Invalid WhatsApp automation access change." : provisionError(error) };
  }
}

export type ProvisionState = { error?: string; success?: { studioId: string; ownerUid: string; ownerEmail: string | null; ownerRecoveryLink: string | null } };

export async function provisionStudioAction(_: ProvisionState, formData: FormData): Promise<ProvisionState> {
  try {
    const principal = await requireSuperAdmin();
    const commercialPlanId = formData.get("commercialPlanId");
    const result = await provisionStudio(principal.uid, { name: String(formData.get("name") ?? ""), timezone: String(formData.get("timezone") ?? ""), ownerMode: String(formData.get("ownerMode") ?? "assign") as "assign" | "create", ownerUid: String(formData.get("ownerUid") ?? "") || undefined, ownerEmail: String(formData.get("ownerEmail") ?? "") || undefined, commercialPlanId: commercialPlanId ? commercialPlanIdSchema.parse(commercialPlanId) : undefined });
    revalidatePath("/super-admin");
    return { success: result };
  } catch (error) { return { error: provisionError(error) }; }
}

export async function lifecycleAction(formData: FormData) {
  try { const principal = await requireSuperAdmin(); await updateStudioLifecycle(principal.uid, { studioId: String(formData.get("studioId") ?? ""), status: String(formData.get("status") ?? "") }); kickFixedGeneration(String(formData.get("studioId"))); revalidatePath("/super-admin"); return { error: null }; } catch (error) { return { error: provisionError(error) }; }
}

export async function studioManagementAction(formData: FormData) { try { const principal = await requireSuperAdmin(); await updateStudioManagement(principal.uid, { studioId: String(formData.get("studioId") ?? ""), name: String(formData.get("name") ?? ""), status: String(formData.get("status") ?? "") }); kickFixedGeneration(String(formData.get("studioId"))); revalidatePath("/super-admin"); return { error: null }; } catch (error) { return { error: provisionError(error) }; } }

export async function studioThemeAction(formData: FormData) {
  try { const principal = await requireSuperAdmin(); const selected = String(formData.get("theme") ?? "ember-dark"); const [kind, brandPaletteId] = selected.split(":", 2); const theme = kind === "custom-brand" ? kind : selected; await updateStudioTheme(principal, { studioId: String(formData.get("studioId") ?? ""), theme, brandPaletteId, allowOwnerThemeCustomization: formData.get("allowOwnerThemeCustomization") === "on" }); (await cookies()).set(themePreferenceCookieName, selected, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 365 }); revalidatePath("/", "layout"); revalidatePath("/super-admin"); return { error: null }; } catch (error) { return { error: provisionError(error) }; }
}

export async function createBrandPaletteAction(formData: FormData) { try { const principal = await requireSuperAdmin(); await createBrandPalette(principal, Object.fromEntries(formData)); revalidatePath("/super-admin"); return { error: null }; } catch (error) { return { error: provisionError(error) }; } }

// Structured endpoints retain the existing issued-operation contract.
export async function saveCommercialTemplateAction(raw: unknown) {
  try { const result = await saveCommercialTemplate(await requireSuperAdmin(), raw); revalidatePath("/super-admin"); revalidatePath("/super-admin/plans"); return { result }; }
  catch (error) { return { error: commercialError(error) }; }
}
export async function assignStudioCommercialPlanAction(raw: unknown) {
  try { const result = await assignStudioCommercialPlan(await requireSuperAdmin(), raw); revalidatePath("/super-admin"); revalidatePath(`/super-admin/studios/${result.studioId}`); return { result }; }
  catch (error) { return { error: commercialError(error) }; }
}

export type CommercialFormState = { error?: string; success?: string };
export async function saveCommercialTemplateFormAction(_: CommercialFormState, form: FormData): Promise<CommercialFormState> {
  try {
    const principal = await requireSuperAdmin();
    if (form.get("reviewed") !== "on") return { error: "Review the template defaults and confirm before saving." };
    await saveCommercialTemplate(principal, commercialTemplateFormInput(Object.fromEntries(form)));
    revalidatePath("/super-admin/plans"); revalidatePath("/super-admin");
    return { success: "Template saved. Existing studios keep their assigned limits." };
  } catch (error) { return { error: commercialError(error) }; }
}
export async function assignCommercialPlanFormAction(_: CommercialFormState, form: FormData): Promise<CommercialFormState> {
  try {
    const principal = await requireSuperAdmin();
    if (form.get("reviewed") !== "on") return { error: "Review all effective limits and confirm before saving." };
    const result = await assignStudioCommercialPlan(principal, commercialAssignmentFormInput(Object.fromEntries(form)));
    revalidatePath(`/super-admin/studios/${result.studioId}`); revalidatePath("/super-admin");
    return { success: "Studio plan and limits saved. Enforcement remains disabled." };
  } catch (error) { return { error: commercialError(error) }; }
}

function commercialError(error: unknown) {
  if (error instanceof ZodError) {
    if (error.issues.some(issue => issue.path[0] === "reason")) return "Enter a reason for this studio update.";
    if (error.issues.some(issue => issue.path[0] === "planId")) return "Choose an available commercial template.";
    if (error.issues.some(issue => String(issue.path[0]).startsWith("expected"))) return "Refresh the page and review the current plan and studio versions.";
    return "Enter whole, nonnegative limits. Template defaults must be all configured or all blank; active templates require all three limits.";
  }
  return provisionError(error);
}

function provisionError(error: unknown) {
  const operationError = operationErrorMessage(error); if (operationError) return operationError;
  const message = error instanceof Error ? error.message : "Unable to complete the requested change.";
  if (message === "COMMERCIAL_ENFORCEMENT_NOT_SUPPORTED") return "This configuration has enforcement enabled. It cannot be changed through these controls; contact platform support.";
  if (message === "COMMERCIAL_TEMPLATE_INVALID") return "The template configuration needs review before it can be assigned.";
  if (message.includes("OWNER_ALREADY_HAS_STUDIO")) return "This user already has a Studio Calendar studio membership.";
  if (message.includes("user-not-found")) return "No Firebase user exists for that owner UID.";
  if (message.includes("FORBIDDEN_SUPER_ADMIN")) return "Only an active Super Admin can perform this action.";
  if (message.includes("STUDIO_NOT_FOUND")) return "That studio no longer exists.";
  if (message === "COMMERCIAL_STALE_VERSION") return "The plan or studio configuration changed. Refresh and review before saving again.";
  if (message === "COMMERCIAL_TEMPLATE_NOT_FOUND") return "That commercial template has not been configured yet. Choose an available template or leave it unassigned.";
  return message;
}
