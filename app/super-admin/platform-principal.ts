import "server-only";
import { redirect } from "next/navigation";
import type { Principal } from "@/lib/auth/server";

/** Redirect only authentication/authority failures; let data failures reach retry UI. */
export async function platformPrincipal(resolve: () => Promise<Principal>) {
  try { return await resolve(); }
  catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code === "NO_ACTIVE_SESSION") redirect("/");
    if (["FORBIDDEN_SUPER_ADMIN", "INACTIVE_PLATFORM_ACCESS"].includes(code)) redirect("/access-denied");
    throw error;
  }
}
