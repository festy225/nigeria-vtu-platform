const DEFAULT_LOGISTICS_PROVIDER_TIMEOUT_MS = 8_000;

export async function executeLogisticsProviderOperation<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  options: {
    timeoutMs?: number;
    retryCount?: number;
  } = {},
): Promise<T> {
  const timeoutMs =
    options.timeoutMs ?? DEFAULT_LOGISTICS_PROVIDER_TIMEOUT_MS;
  const retryCount = options.retryCount ?? 0;
  if (
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 1 ||
    !Number.isSafeInteger(retryCount) ||
    retryCount < 0 ||
    retryCount > 2
  ) {
    throw new Error('Invalid logistics provider operation policy');
  }

  let lastError: unknown;
  for (let attempt = 0; attempt <= retryCount; attempt += 1) {
    const controller = new AbortController();
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        operation(controller.signal),
        new Promise<never>((_, reject) => {
          timeout = setTimeout(() => {
            controller.abort();
            reject(new Error('Logistics provider operation timed out'));
          }, timeoutMs);
        }),
      ]);
    } catch (error) {
      lastError = error;
    } finally {
      if (timeout !== undefined) {
        clearTimeout(timeout);
      }
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('Logistics provider operation failed');
}
