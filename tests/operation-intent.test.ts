import { describe, expect, it } from "vitest";
import { canonicalOperationIntent, OperationIntentConflictError, LegacyOperationIntentUnverifiableError } from "../lib/operation-intent";
describe("versioned intent comparison",()=>{
  it("uses explicit fields independently of property order",()=>{
    expect(canonicalOperationIntent("credit.adjust",{subscriptionId:"s",amount:2,reason:"r"})).toBe(canonicalOperationIntent("credit.adjust",{reason:"r",amount:2,subscriptionId:"s",ignored:"ignored"}));
  });
  it("normalizes role sets but preserves ordered template parameters",()=>{
    expect(canonicalOperationIntent("invitation.create",{email:"a",roles:["staff","customer","staff"]})).toBe(canonicalOperationIntent("invitation.create",{email:"a",displayName:"",roles:["customer","staff"]}));
    expect(canonicalOperationIntent("whatsapp.send",{parameters:["a","b"]})).not.toBe(canonicalOperationIntent("whatsapp.send",{parameters:["b","a"]}));
  });
  it("keeps operation-specific quantities and targets in the comparison",()=>{
    expect(canonicalOperationIntent("subscription.pause",{subscriptionId:"s",pauseDays:2})).not.toBe(canonicalOperationIntent("subscription.pause",{subscriptionId:"s",pauseDays:3}));
  });
  it("exposes typed conflict and review-required errors",()=>{
    expect(new OperationIntentConflictError()).toMatchObject({code:"OPERATION_INTENT_CONFLICT"});
    expect(new LegacyOperationIntentUnverifiableError()).toMatchObject({code:"LEGACY_OPERATION_INTENT_UNVERIFIABLE"});
  });
});
