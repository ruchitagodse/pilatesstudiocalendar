import "server-only";
import { assertFixedInvocation, processFixedAllocations } from "./fixed-allocation";
import { processFixedMaterialization } from "./fixed-materialization-worker";
import { processStudioClosures } from "./studio-closures";
import { processCancellationNotices } from "./booking-notices";

/** Cooperative deadlines stop NEW work; SDK/SMTP calls already in flight may outlive them.
 * Durable owner checkpoints/leases, not this request, own recovery. */
export async function runFixedGeneration(authorization:string,studioId?:string) {
  assertFixedInvocation(authorization);
  const start=Date.now();
  const materialization=await processFixedMaterialization(authorization,{studioId,deadlineMs:start+20000,maxOwners:5});
  const allocation=Date.now()<start+45000?await processFixedAllocations(authorization,{studioId,deadlineMs:start+45000,maxOwners:10}):[];
  return {materialization,allocation};
}
export async function runFixedRecovery(authorization:string) {
  assertFixedInvocation(authorization);
  const start=Date.now();
  const closures=await processStudioClosures(authorization,{deadlineMs:start+35000,maxOwners:5});
  const notices=Date.now()<start+70000?await processCancellationNotices(authorization,{deadlineMs:start+70000,maxOwners:3}):[];
  return {closures,notices};
}
