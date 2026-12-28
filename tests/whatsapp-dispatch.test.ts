import { beforeEach, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ after: vi.fn(), process: vi.fn() }));
vi.mock("next/server", () => ({ after: state.after }));
vi.mock("@/lib/whatsapp/automation-worker", () => ({ processAutomationStudio: state.process }));
import { kickWhatsAppEvents } from "@/lib/whatsapp/dispatch";
beforeEach(() => { vi.clearAllMocks(); state.after.mockReset(); state.process.mockResolvedValue({ processed: 0, failed: 0 }); });
it("registers event work after the response without running it inline", async () => {
  kickWhatsAppEvents("studio-a");
  expect(state.process).not.toHaveBeenCalled();
  await state.after.mock.calls[0][0]();
  expect(state.process).toHaveBeenCalledWith("studio-a", expect.any(Number), "event");
});
it("does not make dispatch lifetime or provider failure fail a completed action", async () => {
  state.after.mockImplementationOnce(() => { throw new Error("No request context"); });
  expect(() => kickWhatsAppEvents("studio-a")).not.toThrow();
  state.process.mockRejectedValueOnce(new Error("unavailable"));
  kickWhatsAppEvents("studio-a");
  await expect(state.after.mock.calls[1][0]()).resolves.toBeUndefined();
  kickWhatsAppEvents(null); expect(state.after).toHaveBeenCalledTimes(2);
});
