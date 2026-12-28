import { assertFixedInvocation } from "@/lib/fixed-allocation";
import { runFixedGeneration } from "@/lib/fixed-runtime";
export const runtime="nodejs";
export const maxDuration=60;
export async function GET(request:Request){
  const authorization=request.headers.get("authorization")??"",headers={"Cache-Control":"no-store"};
  try{assertFixedInvocation(authorization);}catch{return Response.json({error:"Unauthorized."},{status:401,headers});}
  try{const result=await runFixedGeneration(authorization);return Response.json(result,{status:[...result.materialization,...result.allocation].some(r=>r.status==="failed")?503:200,headers});}
  catch{return Response.json({error:"Fixed generation is temporarily unavailable."},{status:503,headers});}
}
