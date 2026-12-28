import { connection } from "next/server";
import { requireSuperAdmin } from "@/lib/auth/server";
import { listCommercialTemplates } from "@/lib/commercial";
import { commercialPlanNames, type CommercialPlanId } from "@/lib/commercial-logic";
import { CommercialTemplateForm } from "@/app/components/commercial-forms";
import { PlatformCommercialHeader } from "@/app/components/platform-commercial-header";
import { platformPrincipal } from "../platform-principal";
import styles from "@/app/components/commercial.module.css";

export default async function PlanManagementPage() {
  await connection();
  const principal = await platformPrincipal(requireSuperAdmin);
  const templates = await listCommercialTemplates(principal);
  return <main className={styles.page}><PlatformCommercialHeader title="Plan Management"/>
    <p className={styles.notice}>Configure commercial capacity templates. Template edits leave existing studio assignments unchanged. Enforcement remains disabled.</p>
    <div className={styles.grid}>{(Object.keys(commercialPlanNames) as CommercialPlanId[]).map(planId => {
      const template = templates.find(item => item.planId === planId) ?? null;
      return <CommercialTemplateForm key={`${planId}-${template?.version ?? 0}`} planId={planId} template={template}/>;
    })}</div>
  </main>;
}
