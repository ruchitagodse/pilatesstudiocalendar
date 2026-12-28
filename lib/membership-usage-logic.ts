import { z } from "zod";
import { membershipContributionValue } from "./commercial-usage-guard.mjs";

export const membershipContributionSchema = z.object({
  schemaVersion: z.literal(1), customer: z.boolean(), trainer: z.boolean(),
}).strict();
export type MembershipContribution = z.infer<typeof membershipContributionSchema>;
const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const membershipUsageSchema = z.object({
  schemaVersion: z.literal(1), activeCustomers: count, activeTrainers: count,
  revision: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
});
export type MembershipUsage = z.infer<typeof membershipUsageSchema>;

export function membershipContribution(member: { status?: unknown; roles?: unknown } | null | undefined): MembershipContribution {
  return membershipContributionValue(member);
}

export function membershipUsageTransition(usage: MembershipUsage, before: MembershipContribution, after: MembershipContribution) {
  const delta = { activeCustomers: Number(after.customer) - Number(before.customer), activeTrainers: Number(after.trainer) - Number(before.trainer) };
  const changed = delta.activeCustomers !== 0 || delta.activeTrainers !== 0;
  const next = membershipUsageSchema.safeParse({
    schemaVersion: 1, activeCustomers: usage.activeCustomers + delta.activeCustomers,
    activeTrainers: usage.activeTrainers + delta.activeTrainers,
    revision: usage.revision + Number(changed),
  });
  if (!next.success) throw new Error("COMMERCIAL_MEMBERSHIP_USAGE_INVALID");
  return { delta, changed, next: next.data };
}
