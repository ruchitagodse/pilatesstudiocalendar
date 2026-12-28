"use client";
import { useIssuedOperation } from "./use-issued-operation";
import { useRef, useState } from "react";
import Swal from "sweetalert2";
import { createBrandPaletteAction, studioThemeAction } from "@/app/super-admin/actions";
import { studioThemes, themeIds, resolveTheme } from "@/lib/theme";
import styles from "./theme-controls.module.css";
type Studio={id:string;name:string;theme:string;brandPaletteId:string|null;allowOwnerThemeCustomization:boolean};type Palette={id:string;name:string;background:string;surface:string;primary:string;accent:string};const fields=[{key:"background",label:"Canvas",value:"#F7F3EA"},{key:"surface",label:"Surface",value:"#FCFAF5"},{key:"primary",label:"Primary",value:"#163C35"},{key:"accent",label:"Accent",value:"#C7D8CE"}]as const;
export function SuperAdminThemeControls({studios,palettes}:{studios:Studio[];palettes:Palette[]}){const[error,setError]=useState("");
  const [busy,setBusy]=useState<"appearance"|"palette"|null>(null);
  const submitting=useRef(false);
  const issuedPalette = useIssuedOperation("palette.create", async (_: {error?:string}, form:FormData) => { const r=await createBrandPaletteAction(form); return {error:r.error ?? undefined, success:r.error ? undefined : "Saved"}; });
  const submit=async(form:FormData,kind:"appearance"|"palette")=>{
    if(submitting.current)return;
    submitting.current=true;
    setBusy(kind);
    setError("");
    void Swal.fire({
      title:kind==="palette"?"Creating palette…":"Applying appearance…",
      text:"Please wait while your changes are saved.",
      allowOutsideClick:false,
      allowEscapeKey:false,
      showConfirmButton:false,
      didOpen:()=>Swal.showLoading(),
    });
    try {
      const result=await (kind==="palette"?issuedPalette({error:undefined,success:undefined},form):studioThemeAction(form));
      if(result.error){
        setError(result.error);
        void Swal.fire({icon:"error",title:kind==="palette"?"Couldn’t create palette":"Couldn’t save appearance",text:result.error,confirmButtonText:"Try again"});
      }else{
        void Swal.fire({icon:"success",title:kind==="palette"?"Palette created":"Appearance saved",text:kind==="palette"?"Your approved palette is ready to use.":"The studio appearance has been updated.",confirmButtonText:"Done"});
      }
    }catch{
      const message="We couldn’t confirm your changes were saved. Please try again.";
      setError(message);
      void Swal.fire({icon:"error",title:"Unable to save",text:message,confirmButtonText:"Close"});
    }finally{
      submitting.current=false;
      setBusy(null);
    }
  };
  const save=(form:FormData)=>submit(form,"appearance");
  const create=(form:FormData)=>submit(form,"palette");
  return <section className={styles.panel}><p className={styles.kicker}>THEME CONFIGURATION</p><h2>Studio appearance</h2><p className={styles.copy}>Approved palettes are created here; owners can only select from this list when enabled.</p>{error&&<p className={styles.error} role="alert">{error}</p>}<details className={styles.paletteBuilder}><summary><span>Brand palette</span><b>Create approved palette</b></summary><form action={create} className={styles.paletteForm}><input type="hidden" name="operationId" value={crypto.randomUUID()}/><label className={styles.paletteName}>Palette name<input name="name" disabled={busy!==null} placeholder="e.g. UjustBe" required maxLength={60}/></label><div className={styles.colorGrid}>{fields.map(f=><label className={styles.colorField} key={f.key}><span>{f.label}</span><input name={f.key} type="color" disabled={busy!==null} defaultValue={f.value}/><code>{f.value}</code></label>)}</div><button disabled={busy!==null}>{busy==="palette"?"Creating…":"Create approved palette"}</button></form></details>{studios.map(studio=>{const current=resolveTheme(studio.theme);return <form action={save} className={styles.studio} key={studio.id}><input type="hidden" name="studioId" value={studio.id}/><div className={styles.studioHeading}><div><b>{studio.name}</b><span>Choose a built-in theme or an approved brand palette.</span></div><label><input name="allowOwnerThemeCustomization" type="checkbox" disabled={busy!==null} defaultChecked={studio.allowOwnerThemeCustomization}/> Owner palette selection</label></div><div className={styles.cards}>{themeIds.map(theme=><label className={styles.card} key={theme}><input name="theme" type="radio" disabled={busy!==null} value={theme} defaultChecked={theme===current&&studio.theme!=="custom-brand"}/><span className={`${styles.preview} ${styles[theme]}`}/><strong>{studioThemes[theme].name}</strong></label>)}{palettes.map(p=><label className={styles.card} key={p.id}><input name="theme" type="radio" disabled={busy!==null} value={`custom-brand:${p.id}`} defaultChecked={studio.theme==="custom-brand"&&studio.brandPaletteId===p.id}/><span className={styles.preview} style={{background:`linear-gradient(135deg,${p.primary} 0 35%,${p.accent} 35% 68%,${p.background} 68%)`}}/><strong>{p.name}</strong></label>)}</div><button disabled={busy!==null}>{busy==="appearance"?"Applying…":"Apply appearance"}</button></form>})}</section>}
