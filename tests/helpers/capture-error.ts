/**
 * Runs something and returns whatever it threw, or `undefined` if it did not.
 *
 * grammY middlewares return `MaybePromise<void>`, so `.catch()` is not
 * available on the result — this keeps the assertion side of the tests readable
 * without casting.
 */
export async function captureError(run: () => unknown): Promise<unknown> {
  try {
    await run();
    return undefined;
  } catch (error) {
    return error;
  }
}
