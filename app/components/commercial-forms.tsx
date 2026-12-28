"use client";
import { startTransition, useActionState, useState, type FormEvent } from "react";
import { assignCommercialPlanFormAction, saveCommercialTemplateFormAction, type CommercialFormState } from "@/app/super-admin/actions";
import { useIssuedOperation } from "./use-issued-operation";
import { commercialLimitKeys, commercialLimitLabels, previewCommercialLimits, type CommercialConfigurationView, type CommercialTemplateView, type NullableLimits } from "@/lib/commercial-presentation";
import { commercialPlanNames, type CommercialPlanId } from "@/lib/commercial-logic";
import styles from "./commercial.module.css";

const initial: CommercialFormState = {};
// A handled transport error must not reset the reviewed values/selects. Dispatch
// in a transition without React's native form-action automatic reset behavior.
function submit(event: FormEvent<HTMLFormElement>, dispatch: (form: FormData) => void) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  startTransition(() => dispatch(form));
}
const safeTemplateSave = (state: CommercialFormState, form: FormData) => saveCommercialTemplateFormAction(state, form).catch(() => ({ error: "The save result could not be confirmed. Retry without changing the form, or refresh to review the saved template." }));
const safeAssignment = (state: CommercialFormState, form: FormData) => assignCommercialPlanFormAction(state, form).catch(() => ({ error: "The save result could not be confirmed. Retry without changing the form, or refresh to review this studio's saved limits." }));
function Result({ state }: { state: CommercialFormState }) {
  return state.error ? <p role="alert" className={styles.error}>{state.error}</p> : state.success ? <p role="status" className={styles.notice}>{state.success}</p> : null;
}
function LimitPreview({ limits, label }: { limits: NullableLimits; label: string }) {
  return <dl aria-label={label} className={styles.preview}>{commercialLimitKeys.map(key => <div key={key}><dt>{commercialLimitLabels[key]}</dt><dd>{limits[key]?.toLocaleString("en-IN") ?? "Not configured"}</dd></div>)}</dl>;
}
export function CommercialTemplateForm({ planId, template }: { planId: CommercialPlanId; template: CommercialTemplateView | null }) {
  const [state, action, pending] = useActionState(useIssuedOperation("commercial.template.save", safeTemplateSave), initial);
  const [reviewed, setReviewed] = useState(false);
  const [values, setValues] = useState<Record<string, string>>(Object.fromEntries(commercialLimitKeys.map(key => [key, String(template?.defaults?.[key] ?? "")])));
  const [status, setStatus] = useState(template?.status ?? "draft");
  return <section className={styles.card}><h2>{commercialPlanNames[planId]}</h2><p>{template ? `Version ${template.version} · ${template.status}` : "Not configured"}</p>
    <form method="post" onSubmit={event => submit(event, action)} className={styles.form} onChange={event => { if (event.target.getAttribute("name") !== "reviewed") setReviewed(false); }}>
      <input type="hidden" name="planId" value={planId}/><input type="hidden" name="expectedVersion" value={template?.version ?? 0}/>
      <fieldset disabled={pending}><legend>Template defaults</legend>{commercialLimitKeys.map(key => <label key={key}>{commercialLimitLabels[key]}<input name={key} type="number" min="0" step="1" max={Number.MAX_SAFE_INTEGER} value={values[key]} onChange={event => setValues(previous => ({ ...previous, [key]: event.target.value }))}/></label>)}
        <p className={styles.hint}>Leave all defaults blank while commercial numbers are undecided. A configured template needs all three defaults.</p>
        <label>Status<select name="status" value={status} onChange={event => setStatus(event.target.value as "draft" | "active")}><option value="draft">Draft</option><option value="active">Active</option></select></label>
        <label className={styles.check}><input type="checkbox" name="reviewed" required checked={reviewed} onChange={event => setReviewed(event.target.checked)}/>I reviewed these defaults. Existing studio limits will stay unchanged.</label>
      </fieldset><Result state={state}/><button disabled={pending}>{pending ? "Saving…" : "Save template"}</button>
    </form></section>;
}
export function StudioCommercialForm({ studioId, configuration, templates, usage }: { studioId: string; configuration: CommercialConfigurationView; templates: CommercialTemplateView[]; usage?: NullableLimits }) {
  const [planId, setPlanId] = useState(configuration.planId ?? templates[0]?.planId ?? "");
  const [values, setValues] = useState<Record<string, string>>(Object.fromEntries(commercialLimitKeys.map(key => [key, String(configuration.overrides[key] ?? "")])));
  const [reviewed, setReviewed] = useState(false);
  const [reason, setReason] = useState("");
  const [state, action, pending] = useActionState(useIssuedOperation("commercial.studio.assign", safeAssignment), initial);
  const selected = templates.find(template => template.planId === planId);
  const overrides = Object.fromEntries(commercialLimitKeys.map(key => [key, values[key].trim() === "" ? null : Number(values[key])])) as NullableLimits;
  const preview = previewCommercialLimits(selected?.defaults ?? null, overrides);
  const belowCurrent = usage && commercialLimitKeys.some(key => preview[key] !== null && usage[key] !== null && preview[key]! < usage[key]!);
  if (!templates.length) return <section className={styles.card}><h2>Change plan or limits</h2><p>Create a commercial template in Plan Management before assigning it to this studio. Onboarding remains available without a plan.</p><a href="/super-admin/plans">Open Plan Management</a></section>;
  return <section className={styles.card}><h2>Change plan or limits</h2><p>Saving explicitly applies the selected template version and the overrides below. Blank overrides use that template&apos;s defaults.</p>
    <form method="post" onSubmit={event => submit(event, action)} className={styles.form} onChange={event => { if (event.target.getAttribute("name") !== "reviewed") setReviewed(false); }}>
      <input type="hidden" name="studioId" value={studioId}/><input type="hidden" name="expectedRevision" value={configuration.revision}/><input type="hidden" name="expectedTemplateVersion" value={selected?.version ?? 0}/>
      <fieldset disabled={pending || configuration.enforcementEnabled}><legend>Plan assignment and custom limits</legend>
        <label>Assigned plan<select name="planId" required value={planId} onChange={event => setPlanId(event.target.value as CommercialPlanId)}><option value="" disabled>Choose a template</option>{templates.map(template => <option key={template.planId} value={template.planId}>{template.name} · version {template.version} · {template.status}</option>)}</select></label>
        {selected && configuration.templateVersion !== null && (selected.planId !== configuration.planId || selected.version !== configuration.templateVersion) && <p className={styles.notice}>The saved assignment uses {configuration.planName} version {configuration.templateVersion}. This update will apply {selected.name} version {selected.version}; review every effective limit.</p>}
        {commercialLimitKeys.map(key => <label key={key}>{commercialLimitLabels[key]} override<input name={key} type="number" min="0" step="1" max={Number.MAX_SAFE_INTEGER} value={values[key]} onChange={event => setValues(previous => ({ ...previous, [key]: event.target.value }))}/></label>)}
        <h3>Effective limits after this update</h3><LimitPreview label="Proposed effective limits" limits={preview}/>
        {belowCurrent && <p className={styles.notice}>A proposed limit is below current usage. Existing memberships and bookings will be preserved; enforcement remains disabled.</p>}
        <label>Reason for this update<input name="reason" required maxLength={300} value={reason} onChange={event => setReason(event.target.value)}/></label>
        <label className={styles.check}><input name="reviewed" type="checkbox" required checked={reviewed} onChange={event => setReviewed(event.target.checked)}/>I reviewed all three effective limits and the selected plan version.</label>
      </fieldset><Result state={state}/><button disabled={pending || !selected || configuration.enforcementEnabled}>{pending ? "Saving…" : "Apply reviewed plan and limits"}</button>
    </form></section>;
}
