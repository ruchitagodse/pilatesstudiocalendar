import "server-only";
import nodemailer from "nodemailer";
import { z } from "zod";
export type MailOutcome={status:"submitted"|"failed"|"uncertain";code:string};
export function cancellationEmail(input:{studioName:string;message:string;reason:string}){const escape=(s:string)=>s.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]!);return {subject:`Session cancelled by ${input.studioName.replace(/[\r\n]/g," ")} | Studio Calendar`,text:`${input.message}\n\nStudio reason: ${input.reason}\n\nSign in to Studio Calendar to review your bookings. No replacement session has been booked automatically.`,html:`<h1>Session cancelled</h1><p>${escape(input.message)}</p><p>Studio reason: ${escape(input.reason)}</p><p>Sign in to Studio Calendar to review your bookings. No replacement session has been booked automatically.</p>`};}
/** External SMTP only. The durable owner marks dispatch BEFORE entering this boundary. */
export async function sendCancellationEmail(input:{noticeId:string;recipient:string;studioName:string;message:string;reason:string}):Promise<MailOutcome>{
 const host=process.env.SMTP_HOST,user=process.env.SMTP_USER,pass=process.env.SMTP_PASSWORD,port=Number(process.env.SMTP_PORT??465);
 if(!host||!pass||!z.email().safeParse(user).success||!z.email().safeParse(input.recipient).success||!Number.isInteger(port)||port<1||port>65535)return {status:"failed",code:"smtp_configuration_or_recipient"};
 const transport=nodemailer.createTransport({host,port,secure:port===465,requireTLS:port!==465,auth:{user:user!,pass},connectionTimeout:10000,greetingTimeout:10000,socketTimeout:15000});
 try{const sent=await transport.sendMail({from:{name:"Studio Calendar by PROSPERA",address:user!},to:input.recipient,messageId:`<studio-cancellation-${input.noticeId}@${user!.split("@")[1]}>`,...cancellationEmail(input),disableFileAccess:true,disableUrlAccess:true});return sent.accepted?.length?{status:"submitted",code:"smtp_accepted"}:{status:"failed",code:"smtp_rejected"};}
 catch(error){const response=typeof error==="object"&&error!==null&&"responseCode" in error?Number(error.responseCode):0,code=typeof error==="object"&&error!==null&&"code" in error?String(error.code):"";return response>=400&&response<=599||code==="EAUTH"||code==="EENVELOPE"?{status:"failed",code:"smtp_rejected"}:{status:"uncertain",code:"smtp_acceptance_unconfirmed"};}
 finally{transport.close();}
}
