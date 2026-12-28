import "server-only";
import { after } from "next/server";
import { runFixedGeneration } from "@/lib/fixed-runtime";
import { kickWhatsAppEvents } from "@/lib/whatsapp/dispatch";

/** Only call AFTER a committed mutation with its verified Principal's Studio.
 * This accelerates durable work; periodic recovery remains mandatory. Never sends email. */
export function kickFixedGeneration(studioId:string|null) {
  const secret=process.env.CRON_SECRET??"";
  if(!studioId||secret.length<32)return;
  try { after(async()=>{try{await runFixedGeneration(`Bearer ${secret}`,studioId);}catch{/* Durable work remains due; do not expose secrets or fail the committed action. */}finally{kickWhatsAppEvents(studioId);}}); }
  catch {/* Unsupported request lifetime: the periodic scanner remains the fallback. */}
}
