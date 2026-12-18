import { executeLogisticsProviderOperation } from "../src/modules/providers/routing/logistics-provider-operation";

describe("executeLogisticsProviderOperation", () => {
  it("aborts the provider signal and rejects when the operation times out", async () => {
    let operationSignal: AbortSignal | undefined;

    await expect(
      executeLogisticsProviderOperation(
        (signal) => {
          operationSignal = signal;
          return new Promise<never>(() => {});
        },
        { timeoutMs: 1 },
      ),
    ).rejects.toThrow("Logistics provider operation timed out");

    expect(operationSignal?.aborted).toBe(true);
  });

  it("does not retry unless an operation explicitly requests retries", async () => {
    const operation = jest.fn().mockRejectedValue(new Error("provider failed"));

    await expect(
      executeLogisticsProviderOperation(operation, { timeoutMs: 100 }),
    ).rejects.toThrow("provider failed");

    expect(operation).toHaveBeenCalledTimes(1);
  });
});
