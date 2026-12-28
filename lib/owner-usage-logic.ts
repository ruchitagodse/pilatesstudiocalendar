export const capacityMessage = "You've reached your studio's current plan capacity. Please contact PROSPERA to request additional capacity.";

export function capacityContact(value: string | undefined) {
  if (!value || /[\r\n]/.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password) return url.href;
    if (url.protocol === "mailto:" && /^[^\s@?]+@[^\s@?]+\.[^\s@?]+$/.test(url.pathname) && !url.search) return url.href;
  } catch { /* Invalid configuration has no actionable link. */ }
  return null;
}
