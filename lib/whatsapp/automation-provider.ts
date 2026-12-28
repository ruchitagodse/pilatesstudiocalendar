import "server-only";
import type { WhatsAppAccount } from "./config";

export type AutomationOutcome = { state: "accepted" | "failed" | "unknown"; providerMessageId?: string; code?: string };

/** Provider text/errors are never persisted: they can contain credentials or PII. */
export async function sendAutomationTemplate(account: WhatsAppAccount, to: string, name: string, message: string): Promise<AutomationOutcome> {
  const templateName = process.env.WHATSAPP_AUTOMATION_TEMPLATE || "auto_temp";
  const template = account.templates.find(item => item.name === templateName && item.parameters === 2 && item.header !== "image");
  if (!template) return { state: "failed", code: "template_not_configured" };
  try {
    const response = await fetch(`https://graph.facebook.com/${account.graphVersion}/${account.phoneNumberId}/messages`, {
      method: "POST", headers: { Authorization: `Bearer ${account.accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to, type: "template", template: {
        name: template.name, language: { code: template.language },
        components: [{ type: "body", parameters: [name, message].map(text => ({ type: "text", text: text.replace(/[\r\n\t]/g, " ").slice(0, 1024) })) }],
      } }), signal: AbortSignal.timeout(15000),
    });
    const data = await response.json().catch(() => null);
    const providerMessageId = data?.messages?.[0]?.id;
    if (response.ok && typeof providerMessageId === "string" && providerMessageId.length > 0 && providerMessageId.length <= 512)
      return { state: "accepted", providerMessageId };
    if (response.status >= 400 && response.status < 500)
      return { state: "failed", code: `provider_http_${response.status}` };
    return { state: "unknown", code: "provider_result_unconfirmed" };
  } catch { return { state: "unknown", code: "provider_result_unconfirmed" }; }
}
