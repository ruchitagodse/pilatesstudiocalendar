import { connection } from "next/server";
import { StudioPauseBoard } from "@/app/components/studio-pause-board";
import { getEntitlementData } from "@/app/studio/entitlements/data";
import { membershipParams } from "@/lib/studio-memberships";

export default async function PauseRequestsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const { options } = membershipParams(await searchParams);
  const { subscriptions, timezone, pagination, searchQuery } = await getEntitlementData(null, null, "pauses", options);
  return <StudioPauseBoard key={`${options.after}:${options.query}`} subscriptions={subscriptions} timezone={timezone} pagination={pagination} searchQuery={searchQuery} />;
}
