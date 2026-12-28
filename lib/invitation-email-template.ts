function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);
}

const roleTemplates = {
  customer: { label: "Customer", welcome: "Welcome! We're looking forward to seeing you in the studio. Accept your invitation to view classes, book sessions and manage your bookings." },
  staff: { label: "Staff", welcome: "Welcome to the team! Accept your invitation to help manage the studio schedule, support customers and keep daily operations running smoothly." },
  trainer: { label: "Trainer", welcome: "Welcome to the teaching team! Accept your invitation to view your assigned classes, check class rosters and record attendance." },
};

export function invitationEmailTemplate(input: { studioName: string; name: string; email: string; roles: string[]; invitationUrl: string; applicationUrl: string; expiresAt: Date }) {
  const templates = [...new Set(input.roles)].map((role) => roleTemplates[role as keyof typeof roleTemplates]);
  if (!templates.length || templates.some((template) => !template)) throw new Error("INVALID_INVITATION_ROLES");
  const role = templates.map((template) => template.label).join(", ");
  const welcome = templates.map((template) => template.welcome).join("\n\n");
  const expiry = `This invitation expires on ${input.expiresAt.toISOString().replace("T", " ").replace(".000Z", " UTC")}.`;
  const greeting = input.name.trim() ? `Hi ${input.name.trim()},` : "Hello,";
  const text = `${greeting}\n\n${input.studioName} has invited you to Studio Calendar by PROSPERA as ${role}.\n\n${welcome}\n\nAccept Invitation:\n${input.invitationUrl}\n\nUse ${input.email} to sign in or set up your account. ${expiry} If you already have an account, keep your existing password.\n\nOpen StudioFlow (Studio Calendar by PROSPERA): ${input.applicationUrl}\n\nIf you weren't expecting this invitation, you can ignore this email.\n\nStudio Calendar by PROSPERA`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:24px 12px;background:#f5f1e8;font-family:Arial,sans-serif;color:#173d35"><table role="presentation" style="width:100%;max-width:560px;margin:auto;border-collapse:collapse;background:#ffffff;border:1px solid #d9dfd8"><tr><td style="padding:30px 24px"><p style="margin:0 0 24px;font-size:13px;letter-spacing:2px">STUDIO CALENDAR <span style="color:#786237">BY PROSPERA</span></p><h1 style="font-size:26px;line-height:1.25;margin:0 0 24px">You're invited to ${escapeHtml(input.studioName)}</h1><p>${escapeHtml(greeting)}</p><p style="line-height:1.6">${escapeHtml(input.studioName)} has invited you to join Studio Calendar as <strong>${escapeHtml(role)}</strong>.</p>${templates.map((template) => `<p style="line-height:1.6">${escapeHtml(template.welcome)}</p>`).join("")}<table role="presentation" style="margin:26px 0"><tr><td bgcolor="#173d35" style="border-radius:8px"><a href="${escapeHtml(input.invitationUrl)}" style="display:inline-block;padding:16px 24px;color:#ffffff;text-decoration:none;font-size:16px;font-weight:bold">Accept Invitation</a></td></tr></table><p style="font-size:14px;line-height:1.6">Use <strong>${escapeHtml(input.email)}</strong> to sign in or set up your account. Already have an account? Use your existing password.</p><p style="font-size:14px;line-height:1.6">${escapeHtml(expiry)} If you weren't expecting it, you can ignore this email.</p><p style="font-size:14px;line-height:1.6"><a href="${escapeHtml(input.applicationUrl)}" style="color:#173d35">Open StudioFlow</a></p><hr style="border:0;border-top:1px solid #d9dfd8;margin:24px 0"><p style="font-size:12px;line-height:1.6;color:#56665f">Button not working? Copy this link into your browser:<br><a href="${escapeHtml(input.invitationUrl)}" style="color:#173d35;word-break:break-all">${escapeHtml(input.invitationUrl)}</a></p></td></tr></table></body></html>`;
  return { subject: `You're invited to ${input.studioName.replace(/[\r\n]/g, " ")} | Studio Calendar`, text, html };
}

