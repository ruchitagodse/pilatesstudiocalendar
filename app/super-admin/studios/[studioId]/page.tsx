import { connection } from "next/server";
import { notFound } from "next/navigation";
import { requireSuperAdmin } from "@/lib/auth/server";
import { getPlatformStudioCommercial } from "@/lib/commercial-views";
import { listCommercialTemplates } from "@/lib/commercial";
import { StudioCommercialForm } from "@/app/components/commercial-forms";
import { StudioCommercialUsage, CommercialUsageHistory } from "@/app/components/commercial-usage-view";
import { PlatformCommercialHeader } from "@/app/components/platform-commercial-header";
import { ListPagination } from "@/app/components/list-pagination";
import { platformPrincipal } from "../../platform-principal";
import styles from "@/app/components/commercial.module.css";

export default async function StudioPlanUsagePage({ params, searchParams }: { params: Promise<{ studioId: string }>; searchParams: Promise<{ after?: string }> }) {
  await connection();
  const principal = await platformPrincipal(requireSuperAdmin);
  const [{ studioId }, { after }] = await Promise.all([params, searchParams]);
  let data;
  try { data = await getPlatformStudioCommercial(principal, studioId, after); }
  catch (error) { if (error instanceof Error && ["STUDIO_NOT_FOUND", "COMMERCIAL_VIEW_INPUT_INVALID"].includes(error.message)) notFound(); throw error; }
  const templates = await listCommercialTemplates(principal);
  return <main className={styles.page}><PlatformCommercialHeader title={`${data.studio.name} · Plan & Usage`}/>
    <StudioCommercialUsage data={data}/>
    <div className={styles.columns}><div><CommercialUsageHistory data={data}/><ListPagination pathname={`/super-admin/studios/${encodeURIComponent(studioId)}`} after={after} nextCursor={data.nextCursor}/></div>
      <StudioCommercialForm key={`${studioId}-${data.configuration.revision}`} studioId={studioId} configuration={data.configuration} templates={templates} usage={{ maxCustomers: data.activeCustomers, maxTrainers: data.activeTrainers, maxMonthlyBookings: data.activeBookings }}/>
    </div>
  </main>;
}
