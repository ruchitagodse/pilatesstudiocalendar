import { connection } from "next/server";
import { requireWorkspace } from "@/lib/auth/server";
import { festivalConfig } from "@/lib/festivals/service";
import { FestivalWorkspace } from "./workspace";

export default async function FestivalPage() {
  await connection();
  const actor = await requireWorkspace("/studio");
  return <FestivalWorkspace config={await festivalConfig(actor)} />;
}
