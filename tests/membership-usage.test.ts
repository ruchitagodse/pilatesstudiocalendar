import { describe, expect, it } from "vitest";
import { membershipContribution, membershipUsageTransition } from "../lib/membership-usage-logic";

const empty = { schemaVersion: 1 as const, customer: false, trainer: false };
const usage = { schemaVersion: 1 as const, activeCustomers: 2, activeTrainers: 1, revision: 3 };
describe("customer and trainer membership usage", () => {
  it("counts active role sets independently and ignores invitation/account/subscription state", () => {
    expect(membershipContribution({ status: "active", roles: ["customer", "trainer", "customer", "owner"] })).toEqual({ ...empty, customer: true, trainer: true });
    for (const status of ["inactive", "pending", undefined]) expect(membershipContribution({ status, roles: ["customer", "trainer"] })).toEqual(empty);
    expect(membershipContribution(null)).toEqual(empty);
    expect(membershipContribution({ status: "active", roles: "customer" })).toEqual(empty);
    expect(membershipContribution({ status: "active", roles: ["owner", "staff"] })).toEqual(empty);
  });
  it("applies active role swaps and dual-role activation in one result", () => {
    expect(membershipUsageTransition(usage, { ...empty, customer: true }, { ...empty, trainer: true })).toMatchObject({ delta: { activeCustomers: -1, activeTrainers: 1 }, next: { activeCustomers: 1, activeTrainers: 2, revision: 4 } });
    expect(membershipUsageTransition(usage, empty, { ...empty, customer: true, trainer: true }).next).toMatchObject({ activeCustomers: 3, activeTrainers: 2 });
  });
  it("keeps repeated/profile-only transitions usage-neutral", () => {
    const active = { ...empty, customer: true };
    expect(membershipUsageTransition(usage, active, active)).toMatchObject({ changed: false, delta: { activeCustomers: 0, activeTrainers: 0 }, next: usage });
    expect(membershipUsageTransition(usage, empty, empty).next).toEqual(usage);
  });
  it("rejects drift that would create a negative or unsafe count", () => {
    expect(() => membershipUsageTransition({ ...usage, activeCustomers: 0 }, { ...empty, customer: true }, empty)).toThrow("COMMERCIAL_MEMBERSHIP_USAGE_INVALID");
    expect(() => membershipUsageTransition({ ...usage, activeCustomers: Number.MAX_SAFE_INTEGER }, empty, { ...empty, customer: true })).toThrow("COMMERCIAL_MEMBERSHIP_USAGE_INVALID");
  });
});
