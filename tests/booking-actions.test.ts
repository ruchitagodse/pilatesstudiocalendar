import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ principal: vi.fn(), create: vi.fn(), revalidate: vi.fn() }));
vi.mock("../lib/auth/server", () => ({ requireWorkspace: mocks.principal }));
vi.mock("../lib/bookings", () => ({ createBooking: mocks.create, cancelCustomerBooking: vi.fn(), rescheduleCustomerBooking: vi.fn(), getCustomerSchedule: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
import { createBookingAction } from "../app/customer/actions";
import { ReservationOperationConflictError } from "../lib/booking-logic";

beforeEach(() => { vi.clearAllMocks(); mocks.principal.mockResolvedValue({ uid: "customer", studioId: "studio", roles: ["customer"] }); });

describe("booking reservation conflict feedback", () => {
  it("returns understandable conflict feedback without reporting a successful booking", async () => {
    mocks.create.mockRejectedValueOnce(new ReservationOperationConflictError());
    const result = await createBookingAction({}, new FormData());
    expect(result).toEqual({ error: "This booking request was already used for another reservation. Refresh and confirm your session again." });
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });
});
