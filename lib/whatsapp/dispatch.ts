import "server-only";
import { after } from "next/server";

/** Call only after a trusted transaction has committed its source and outbox. */
export function kickWhatsAppEvents(studioId: string | null) {
  if (!studioId) return;
  try {
    after(async () => {
      try {
        const { processAutomationStudio } = await import("./automation-worker");
        const deadline = Date.now() + 45000;
        for (let batch = 0; batch < 5 && Date.now() < deadline - 16000; batch++) {
          const result = await processAutomationStudio(studioId, deadline, "event");
          if (result.processed < 20) break;
        }
      } catch { /* Durable jobs remain available for the daily recovery pass. */ }
    });
  } catch { /* Non-request callers retain durable work; never undo a business commit. */ }
}
