/** Restart only the exact closed-transaction RPC failure the SDK does not retry.
 * The caller must run an atomic receipt-guarded transaction with a stable intent;
 * never use this around a transaction callback or an external side effect.
 */
export async function retryClosedOperationTransaction<T>(run: () => Promise<T>): Promise<T> {
  for (let restart = 0; ; restart++) {
    try { return await run(); }
    catch (error) {
      const closed = error !== null && typeof error === "object" &&
        "code" in error && [3, "3"].includes(error.code as number | string) &&
        (("details" in error && error.details === "Transaction is invalid or closed.") ||
          ((!("details" in error) || error.details === undefined) && error instanceof Error && /^(?:3 INVALID_ARGUMENT: )?Transaction is invalid or closed\.$/.test(error.message)));
      // Each run is a NEW SDK transaction (no abandoned transaction ID). Native
      // SDK retries remain intact. Two additional starts bound recovery work.
      if (!closed || restart === 2) throw error;
      await new Promise(resolve => setTimeout(resolve, 100 * 2 ** restart + Math.floor(Math.random() * 50)));
    }
  }
}
