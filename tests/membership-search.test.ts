import { describe, expect, it } from "vitest";
import { membershipParams, membershipSearch } from "../lib/studio-memberships";

describe("membership URL input", () => {
  it("accepts a bounded search and rejects duplicate or path-shaped record identifiers", () => {
    expect(membershipSearch("  Member 200  ")).toBe("Member 200");
    expect(membershipSearch("x".repeat(200))).toHaveLength(120);
    expect(membershipParams({ customer: ["one", "two"], subscription: "../other", after: "../other", q: ["one"], history: "1" })).toEqual({
      customerUid: null, selectedSubscriptionId: null, options: { after: undefined, query: "", history: true, ledgerAfter: undefined },
    });
  });
});
