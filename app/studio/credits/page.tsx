import { connection } from "next/server";
import { EntitlementManager } from "@/app/components/entitlement-manager";
import { getEntitlementData } from "@/app/studio/entitlements/data";
import { membershipParams } from "@/lib/studio-memberships";

export default async function CreditsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const { selectedSubscriptionId, customerUid, options } = membershipParams(await searchParams);
  return <EntitlementManager key={`${customerUid}:${options.after}:${options.query}`} {...await getEntitlementData(selectedSubscriptionId, customerUid, "credits", options)} view="credits" customerUid={customerUid} />;
}
