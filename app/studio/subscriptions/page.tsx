import { connection } from "next/server";
import { EntitlementManager } from "@/app/components/entitlement-manager";
import { getEntitlementData } from "@/app/studio/entitlements/data";
import { membershipParams } from "@/lib/studio-memberships";

export default async function SubscriptionsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const { selectedSubscriptionId, customerUid, options } = membershipParams(await searchParams);
  return <EntitlementManager key={`${customerUid}:${options.after}:${options.query}:${options.history}`} {...await getEntitlementData(selectedSubscriptionId, customerUid, "subscriptions", options)} view="subscriptions" customerUid={customerUid} />;
}
