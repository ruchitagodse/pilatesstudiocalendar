import { beforeEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";

const state = vi.hoisted(() => ({ principal: vi.fn(), create: vi.fn(), refresh: vi.fn() }));
vi.mock("../lib/auth/server", () => ({ requireWorkspace: state.principal }));
vi.mock("../lib/schedule", () => ({ createSlot: state.create, updateSlot: vi.fn(), createClass: vi.fn(), updateClass: vi.fn(), cancelSlot: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: state.refresh }));
import { createSlotAction } from "../app/studio/schedule-actions";

beforeEach(() => {
  vi.clearAllMocks();
  state.principal.mockResolvedValue({ uid: "owner", studioId: "studio", roles: ["owner"] });
  state.create.mockResolvedValue("slot");
});

describe("schedule mutation feedback", () => {
  it("shows an overlap at the trainer field without invalidating successful views", async () => {
    state.create.mockRejectedValueOnce(new Error("TRAINER_SLOT_OVERLAP"));
    expect(await createSlotAction({}, new FormData())).toEqual({ fieldErrors: { trainerUid: "This trainer already has an overlapping slot." } });
    expect(state.refresh).not.toHaveBeenCalled();
  });

  it("offers a safe retry after transaction contention without exposing database details", async () => {
    state.create.mockRejectedValueOnce(Object.assign(new Error("database-path-private"), { code: 10 }));
    const result = await createSlotAction({}, new FormData());
    expect(result.error).toContain("Refresh and try again");
    expect(JSON.stringify(result)).not.toContain("database-path-private");
    state.create.mockRejectedValueOnce(new Error("provider-token-private"));
    expect((await createSlotAction({}, new FormData())).error).toBe("Unable to save the schedule. Refresh and try again.");
  });

  it("returns understandable validation and revoked-access errors", async () => {
    state.create.mockRejectedValueOnce(new ZodError([{ code: "custom", path: ["trainerUid"], message: "internal detail" }]));
    expect((await createSlotAction({}, new FormData())).error).toBe("Check the class, trainer, date and time, and try again.");
    state.principal.mockRejectedValueOnce(new Error("MEMBERSHIP_INACTIVE"));
    state.create.mockClear();
    expect((await createSlotAction({}, new FormData())).error).toContain("access is no longer active");
    expect(state.create).not.toHaveBeenCalled();
  });

  it("retains the success result and targeted refresh after creation", async () => {
    expect(await createSlotAction({}, new FormData())).toEqual({ success: "One-off slot created." });
    expect(state.refresh).toHaveBeenCalledWith("/studio/schedule");
  });
});
