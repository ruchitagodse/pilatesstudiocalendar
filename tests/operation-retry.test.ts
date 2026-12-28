import { afterEach, describe, expect, it, vi } from "vitest";
import { retryClosedOperationTransaction } from "../lib/operation-retry";
import { LegacyOperationIntentUnverifiableError, OperationIntentConflictError } from "../lib/operation-intent";

const closed = () => Object.assign(new Error("3 INVALID_ARGUMENT: Transaction is invalid or closed."), {code:3,details:"Transaction is invalid or closed."});
afterEach(() => vi.useRealTimers());

describe("bounded closed receipt-transaction recovery", () => {
  it("does not restart a successful transaction", async () => {
    const run=vi.fn().mockResolvedValue({recorded:true});
    expect(await retryClosedOperationTransaction(run)).toEqual({recorded:true});
    expect(run).toHaveBeenCalledTimes(1);
  });
  it("starts a fresh transaction only for the exact RPC failure and preserves its result", async () => {
    vi.useFakeTimers();
    const run=vi.fn().mockRejectedValueOnce(closed()).mockRejectedValueOnce(closed()).mockResolvedValue({recorded:true});
    const result=retryClosedOperationTransaction(run);
    await vi.runAllTimersAsync();
    expect(await result).toEqual({recorded:true}); expect(run).toHaveBeenCalledTimes(3);
  });
  it("stops after the initial SDK run plus two restarts and propagates the final error", async () => {
    vi.useFakeTimers();
    const error=closed(),run=vi.fn().mockRejectedValue(error);
    const result=expect(retryClosedOperationTransaction(run)).rejects.toBe(error);
    await vi.runAllTimersAsync(); await result;
    expect(run).toHaveBeenCalledTimes(3);
  });
  it("recognizes the exact coded message when RPC details are absent", async () => {
    vi.useFakeTimers();
    const error=Object.assign(new Error("3 INVALID_ARGUMENT: Transaction is invalid or closed."),{code:3});
    const run=vi.fn().mockRejectedValueOnce(error).mockResolvedValue(7),result=retryClosedOperationTransaction(run);
    await vi.runAllTimersAsync(); expect(await result).toBe(7); expect(run).toHaveBeenCalledTimes(2);
  });
  it.each([
    new OperationIntentConflictError(), new LegacyOperationIntentUnverifiableError(),
    Object.assign(new Error("Invalid field path"),{code:3,details:"Invalid field path"}),
  ])("does not retry domain/legacy errors or unrelated invalid arguments: $message",async error=>{
    const run=vi.fn().mockRejectedValue(error);
    await expect(retryClosedOperationTransaction(run)).rejects.toBe(error);
    expect(run).toHaveBeenCalledTimes(1);
  });
  it.each([7,8,10])("leaves code %s to existing authority/quota/native SDK handling",async code=>{
    const error=Object.assign(closed(),{code}),run=vi.fn().mockRejectedValue(error);
    await expect(retryClosedOperationTransaction(run)).rejects.toBe(error);
    expect(run).toHaveBeenCalledTimes(1);
  });
  it("does not override contradictory RPC details with a matching message",async()=>{
    const error=Object.assign(closed(),{details:"Invalid field path"}),run=vi.fn().mockRejectedValue(error);
    await expect(retryClosedOperationTransaction(run)).rejects.toBe(error);
    expect(run).toHaveBeenCalledTimes(1);
  });
  it("does not retry an uncoded lookalike",async()=>{
    const error=new Error("Transaction is invalid or closed."),run=vi.fn().mockRejectedValue(error);
    await expect(retryClosedOperationTransaction(run)).rejects.toBe(error);
    expect(run).toHaveBeenCalledTimes(1);
  });
});
