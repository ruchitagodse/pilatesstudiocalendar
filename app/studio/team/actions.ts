"use server";
import { kickFixedGeneration } from "@/app/fixed-worker-kick";
import { operationErrorMessage } from "@/lib/operation-intent";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect, RedirectType } from "next/navigation";
import { emailTeamInvitation, invitationOrigin } from "@/lib/invitation-email";
import { getCurrentPrincipal, requireWorkspace, sessionCookieName } from "@/lib/auth/server";
import { acceptTeamInvitation, changeTeamMemberPassword, createTeamInvitation, reissueTeamInvitation, revokeTeamInvitation, updateTeamMembership } from "@/lib/team";

export type TeamActionState = { error?: string; success?: string; invitationPath?: string; existingAccount?: boolean };

function message(error: unknown) {
  const operationError = operationErrorMessage(error); if (operationError) return operationError;
  const code = error instanceof Error ? error.message : "Unable to save this team change.";
  return ({
    COMMERCIAL_MEMBERSHIP_USAGE_INVALID: "The studio's customer and trainer counts could not be verified. No changes were saved. Please contact PROSPERA for help.",
    FORBIDDEN_TEAM: "Only the studio owner can manage the team.",
    INACTIVE_STUDIO: "This studio is inactive and cannot be managed.",
    ACTIVE_MEMBERSHIP_IN_ANOTHER_STUDIO: "This person already has active access to another studio.",
    MEMBERSHIP_ALREADY_ACTIVE: "This person already has an active membership in this studio.",
    DUPLICATE_ACTIVE_INVITATION: "There is already a pending invitation for this email.",
    INVITATION_OPERATION_CONFLICT: "This invitation was already created. Use the original link, or revoke it and create a new invitation.",
    MEMBERSHIP_NOT_FOUND: "That membership is no longer available.",
    TARGET_ACCOUNT_INACTIVE: "This Firebase account is inactive and cannot receive studio access.",
    OWNER_MEMBERSHIP_PROTECTED: "Owner memberships are managed through the platform provisioning authority.",
    INVITATION_NOT_FOUND: "That invitation is no longer available.",
    INVITATION_NOT_PENDING: "Only a pending invitation can be revoked.",
    AUTH_ACCOUNT_NOT_FOUND: "This member does not have a Firebase account to update.",
  } as Record<string, string>)[code] ?? code;
}

function revalidateTeamPages() {
  revalidatePath("/studio/team");
  revalidatePath("/studio/trainer");
  revalidatePath("/studio/staff");
  revalidatePath("/studio/customers");
}

export async function revokeInvitationAction(_: TeamActionState, form: FormData): Promise<TeamActionState> {
  try { const principal = await requireWorkspace("/studio"); await revokeTeamInvitation(principal, String(form.get("invitationId") ?? "")); revalidateTeamPages(); return { success: "Invitation revoked." }; } catch (error) { return { error: message(error) }; }
}

export async function reissueInvitationAction(_: TeamActionState, form: FormData): Promise<TeamActionState> {
  try {
    const principal = await requireWorkspace("/studio");
    const origin = invitationOrigin();
    const result = await reissueTeamInvitation(principal, { invitationId: form.get("invitationId"), operationId: form.get("operationId") });
    revalidateTeamPages();
    if (!result.secret) return { success: "This invitation request was already recorded. Use Reissue if you need a new invitation link." };
    const invitationPath = new URL(`/invite/${result.invitationId}?token=${encodeURIComponent(result.secret)}`, origin).toString();
    const emailed = await emailTeamInvitation(principal, result.invitationId, result.secret);
    return { success: emailed ? "Replacement invitation submitted by email. The previous link no longer works." : "Replacement invitation created, but email delivery could not be confirmed. Copy and share the new link below.", invitationPath };
  } catch (error) { return { error: message(error) }; }
}

export async function createInvitationAction(_: TeamActionState, form: FormData): Promise<TeamActionState> {
  try {
    const principal = await requireWorkspace("/studio");
    const origin = invitationOrigin();
    const result = await createTeamInvitation(principal, { email: form.get("email"), displayName: form.get("displayName"), roles: form.getAll("roles"), operationId: form.get("operationId") });
    if (!result.secret) return { success: "This invitation request was already recorded. Use Reissue if you need a new invitation link." };
    const invitationPath = new URL(`/invite/${result.invitationId}?token=${encodeURIComponent(result.secret)}`, origin).toString();
    revalidateTeamPages();
    const emailed = await emailTeamInvitation(principal, result.invitationId, result.secret);
    return { success: emailed ? "Invitation submitted by email. The member can use the Accept invitation button in their email." : "Invitation created, but email delivery could not be confirmed. Copy and share the link below.", invitationPath, existingAccount: result.existingAccount };
  } catch (error) { return { error: message(error) }; }
}

export async function updateMembershipAction(_: TeamActionState, form: FormData): Promise<TeamActionState> {
  try {
    const principal = await requireWorkspace("/studio");
    await updateTeamMembership(principal, { uid: form.get("uid"), action: form.get("action"), displayName: form.get("displayName"), roles: form.getAll("roles"), reason: form.get("reason") }); kickFixedGeneration(principal.studioId);
    revalidateTeamPages();
    revalidatePath("/studio/schedule");
    return { success: "Membership updated." };
  } catch (error) { return { error: message(error) }; }
}

export async function changeMemberPasswordAction(_: TeamActionState, form: FormData): Promise<TeamActionState> {
  try {
    const principal = await requireWorkspace("/studio");
    await changeTeamMemberPassword(principal, { uid: form.get("uid"), newPassword: form.get("newPassword"), confirmPassword: form.get("confirmPassword") });
    revalidateTeamPages();
    return { success: "Password changed. The member will need to sign in again." };
  } catch (error) { return { error: message(error) }; }
}

export async function acceptInvitationAction(_: TeamActionState, form: FormData): Promise<TeamActionState> {
  try {
    const principal = await getCurrentPrincipal();
    if (!principal?.email) throw new Error("NO_ACTIVE_SESSION");
    await acceptTeamInvitation({ uid: principal.uid, email: principal.email }, String(form.get("invitationId") ?? ""), String(form.get("token") ?? ""));
    revalidateTeamPages();
    revalidatePath("/entry");
    (await cookies()).delete(sessionCookieName);
  } catch (error) { return { error: message(error) }; }
  redirect("/?invitation=accepted", RedirectType.replace);
}

