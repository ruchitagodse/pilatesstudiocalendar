import { assertFixedInvocation } from "@/lib/fixed-allocation";
import { runFixedRecovery } from "@/lib/fixed-runtime";
export const runtime="nodejs";
export const maxDuration=120;
export async function GET(request:Request){
  const authorization=request.headers.get("authorization")??"",headers={"Cache-Control":"no-store"};
  try{assertFixedInvocation(authorization);}catch{return Response.json({error:"Unauthorized."},{status:401,headers});}
  try{const result=await runFixedRecovery(authorization);return Response.json(result,{status:[...result.closures,...result.notices].includes("failed")?503:200,headers});}
  catch{return Response.json({error:"Fixed recovery is temporarily unavailable."},{status:503,headers});}
}
