import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { LogisticsProvider } from '../interfaces/logistics-provider.interface';

export const LOGISTICS_PROVIDER_ADAPTERS = Symbol(
  'LOGISTICS_PROVIDER_ADAPTERS',
);

@Injectable()
export class LogisticsProviderAdapterResolver {
  private readonly adapters: Map<string, LogisticsProvider>;

  constructor(
    @Inject(LOGISTICS_PROVIDER_ADAPTERS)
    adapters: LogisticsProvider[] = [],
  ) {
    this.adapters = new Map<string, LogisticsProvider>();

    for (const adapter of adapters) {
      if (adapter.runtimeMode !== 'production') {
        continue;
      }

      this.adapters.set(adapter.name, adapter);
    }
  }

  resolve(adapterKey: string | null): LogisticsProvider {
    if (!adapterKey) {
      throw new NotFoundException(
        'Logistics provider adapter key is not configured',
      );
    }

    const adapter = this.adapters.get(adapterKey);

    if (!adapter) {
      throw new NotFoundException(
        `No logistics provider adapter is registered for "${adapterKey}"`,
      );
    }

    return adapter;
  }
}
