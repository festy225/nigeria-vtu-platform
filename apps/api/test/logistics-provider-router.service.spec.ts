import {
  BadGatewayException,
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ProvidersModule } from '../src/modules/providers/providers.module';
import {
  LOGISTICS_PROVIDER_ADAPTERS,
  LogisticsProviderAdapterResolver,
} from '../src/modules/providers/adapters/logistics-provider-adapter.resolver';
import { MockLogisticsProviderAdapter } from './fixtures/mock-logistics-provider.adapter';
import {
  validateLogisticsQuotationRequest,
  validateLogisticsQuotationResponse,
} from '../src/modules/providers/interfaces/logistics-quotation.validation';
import type {
  LogisticsProvider,
  LogisticsQuotationRequest,
} from '../src/modules/providers/interfaces/logistics-provider.interface';
import { LogisticsProviderRouterService } from '../src/modules/providers/routing/logistics-provider-router.service';
import type { ProviderRegistrationRecord } from '../src/modules/providers/registry/provider-registry.types';

describe('LogisticsProviderRouterService', () => {
  const adapter = new MockLogisticsProviderAdapter();
  const resolveTestAdapterImplementation = (adapterKey: string | null) => {
    if (adapterKey !== adapter.name) {
      throw new NotFoundException(
        `No logistics provider adapter is registered for "${adapterKey}"`,
      );
    }
    return adapter;
  };
  const resolveTestAdapter = jest.fn(resolveTestAdapterImplementation);
  const adapterResolver = {
    resolve: resolveTestAdapter,
  } as unknown as LogisticsProviderAdapterResolver;
  const registry = {
    findRegistrations: jest.fn(),
    recordLogisticsProviderEvent: jest.fn(),
  };
  const secrets = {
    resolveAsync: jest.fn(),
  };
  const quotationLifecycle = {
    issueQuotation: jest.fn(),
  };
  const quotationContext = {
    customerId: '00000000-0000-4000-8000-000000000001',
  };
  const router = new LogisticsProviderRouterService(
    registry as never,
    adapterResolver,
    secrets as never,
    quotationLifecycle as never,
  );

  const quotationRequest = (
    overrides: Partial<LogisticsQuotationRequest> = {},
  ): LogisticsQuotationRequest => ({
    origin: {
      addressLine1: '1 Test Seller Street',
      city: 'Lagos',
      stateProvince: 'Lagos',
      localGovernmentArea: 'Ikeja',
      countryCode: 'NG',
    },
    destination: {
      addressLine1: '2 Test Customer Street',
      city: 'Abuja',
      stateProvince: 'FCT',
      localGovernmentArea: 'Municipal Area Council',
      countryCode: 'NG',
    },
    packages: [{ quantity: 1, weightKg: 1.5, lengthCm: 20 }],
    currency: 'NGN' as const,
    requirements: {
      serviceType: 'EXPRESS',
      signatureRequired: true,
    },
    ...overrides,
  });

  const registration = (
    overrides: {
      enabled?: boolean;
      isPrimary?: boolean;
      isBackup?: boolean;
      status?: 'ACTIVE' | 'DISABLED';
      adapterKey?: string | null;
      serviceId?: string | null;
      logistics?: boolean;
      priority?: number;
      providerId?: string;
      configurationId?: string;
      secretRef?: string;
    } = {},
  ): ProviderRegistrationRecord => ({
    provider: {
      id: overrides.providerId ?? 'provider-id',
      name: 'Configured logistics provider',
      adapterKey:
        overrides.adapterKey === undefined
          ? adapter.name
          : overrides.adapterKey,
      status: overrides.status ?? 'ACTIVE',
      baseUrl: null,
      capabilities: {
        logistics: overrides.logistics ?? true,
      },
      metadata: {},
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    configuration: {
      id: overrides.configurationId ?? 'provider-configuration-id',
      providerId: overrides.providerId ?? 'provider-id',
      serviceId: overrides.serviceId ?? null,
      priority: overrides.priority ?? 10,
      isPrimary: overrides.isPrimary ?? true,
      isBackup: overrides.isBackup ?? false,
      enabled: overrides.enabled ?? true,
      secretRef: overrides.secretRef ?? 'configured-secret-reference',
      config: { configuredOption: 'value' },
      updatedAt: new Date(),
    },
  });

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
    resolveTestAdapter.mockImplementation(resolveTestAdapterImplementation);
    registry.findRegistrations.mockResolvedValue([]);
    registry.recordLogisticsProviderEvent.mockResolvedValue(undefined);
    secrets.resolveAsync.mockResolvedValue('test-provider-secret');
    quotationLifecycle.issueQuotation.mockResolvedValue({
      quotationId: '00000000-0000-4000-8000-000000000002',
      createdAt: '2026-12-08T12:00:00.000Z',
      expiresAt: '2026-12-08T12:05:00.000Z',
      providerExpiryProvided: false,
    });
  });

  it('keeps test adapters out of application runtime registration and routing', async () => {
    const runtimeProviders = Reflect.getMetadata(
      'providers',
      ProvidersModule,
    ) as unknown[];
    expect(runtimeProviders).not.toContain(MockLogisticsProviderAdapter);
    expect(runtimeProviders).toContainEqual({
      provide: LOGISTICS_PROVIDER_ADAPTERS,
      useValue: [],
    });

    const runtimeResolver = new LogisticsProviderAdapterResolver([adapter]);
    expect(() => runtimeResolver.resolve(adapter.name)).toThrow(
      NotFoundException,
    );

    registry.findRegistrations.mockResolvedValue([registration()]);
    const runtimeRouter = new LogisticsProviderRouterService(
      registry as never,
      runtimeResolver,
      secrets as never,
      quotationLifecycle as never,
    );

    await expect(runtimeRouter.getProvider()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    const quotations = await runtimeRouter.getDeliveryQuotations(
      quotationRequest(),
      quotationContext,
    );
    expect(quotations.quotations).toEqual([]);
    expect(secrets.resolveAsync).not.toHaveBeenCalled();
    expect(quotationLifecycle.issueQuotation).not.toHaveBeenCalled();
  });

  it('allows explicitly injected unit-test adapters without runtime registration', async () => {
    expect(adapterResolver.resolve(adapter.name)).toBe(adapter);
    await expect(router.getProvider()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    registry.findRegistrations.mockResolvedValue([registration()]);
    await expect(router.getProvider()).resolves.toBe(adapter);
  });

  it('resolves explicitly registered production adapters', () => {
    const productionAdapter = {
      ...adapter,
      name: 'registered-production-logistics',
      runtimeMode: 'production' as const,
    } as LogisticsProvider;
    const resolver = new LogisticsProviderAdapterResolver([
      productionAdapter,
    ]);

    expect(resolver.resolve(productionAdapter.name)).toBe(productionAdapter);
  });

  it('does not select providers without logistics capability', async () => {
    registry.findRegistrations.mockResolvedValue([
      registration({ logistics: false }),
    ]);

    await expect(router.getProvider()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('does not select disabled configurations or inactive providers', async () => {
    registry.findRegistrations.mockResolvedValue([
      registration({ enabled: false }),
      registration({ status: 'DISABLED' }),
    ]);

    await expect(router.getProvider()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('requires a primary provider with no VTU service binding', async () => {
    registry.findRegistrations.mockResolvedValue([
      registration({ isPrimary: false }),
      registration({ serviceId: 'some-service-id' }),
    ]);

    await expect(router.getProvider()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('selects the highest-priority eligible logistics provider', async () => {
    registry.findRegistrations.mockResolvedValue([
      registration({ priority: 50 }),
      {
        ...registration({ priority: 10 }),
        provider: {
          ...registration({ priority: 10 }).provider,
          id: 'higher-priority-provider',
          adapterKey: adapter.name,
        },
        configuration: {
          ...registration({ priority: 10 }).configuration,
          id: 'higher-priority-configuration',
          providerId: 'higher-priority-provider',
        },
      },
    ]);

    const selected = await router.getProviderRegistration();

    expect(selected.providerId).toBe('higher-priority-provider');
    expect(selected.configuration.priority).toBe(10);
  });

  it('fails safely when there is no eligible configured provider', async () => {
    registry.findRegistrations.mockResolvedValue([]);

    await expect(router.getProvider()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('fails safely for missing or unregistered adapter keys', async () => {
    registry.findRegistrations
      .mockResolvedValueOnce([registration({ adapterKey: null })])
      .mockResolvedValueOnce([registration({ adapterKey: 'UNREGISTERED' })]);

    await expect(router.getProvider()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );

    await expect(router.getProvider()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('rejects disabled or ineligible pinned provider configurations', async () => {
    registry.findRegistrations
      .mockResolvedValueOnce([registration({ enabled: false })])
      .mockResolvedValueOnce([registration({ status: 'DISABLED' })])
      .mockResolvedValueOnce([registration({ logistics: false })])
      .mockResolvedValueOnce([registration({ serviceId: 'some-service-id' })]);

    for (let index = 0; index < 4; index++) {
      await expect(
        router.getProviderRegistrationByConfigurationId(
          'provider-configuration-id',
        ),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    }
  });

  it('resolves an enabled pinned provider even when it is no longer primary', async () => {
    registry.findRegistrations.mockResolvedValue([
      registration({ isPrimary: false }),
    ]);

    const selected = await router.getProviderRegistrationByConfigurationId(
      'provider-configuration-id',
    );

    expect(selected.provider).toBe(adapter);
    expect(selected.providerConfigurationId).toBe(
      'provider-configuration-id',
    );
  });

  it('rejects an unknown configuration identity', async () => {
    registry.findRegistrations.mockResolvedValue([]);

    await expect(
      router.getProviderRegistrationByConfigurationId(
        'unknown-provider-configuration',
      ),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  describe('delivery quotation routing', () => {
    it('resolves credentials asynchronously and returns a sanitized quotation', async () => {
      registry.findRegistrations.mockResolvedValue([registration()]);
      const quote = adapter.quoteDelivery.bind(adapter);
      const quoteDelivery = jest
        .spyOn(adapter, 'quoteDelivery')
        .mockImplementation(async (request) => {
          const result = await quote(request);
          if (result.status !== 'QUOTED') {
            return result;
          }
          Object.assign(result.quotation, {
            accessToken: 'unexpected-provider-secret',
          });
          return {
            ...result,
            quotation: {
              ...result.quotation,
              metadata: {
                apiKey: 'test-provider-secret',
                note: 'credential=test-provider-secret',
                'test-provider-secret': 'sensitive-key',
                scenario: 'DETERMINISTIC_TEST_QUOTATION',
                pricingDisclaimer: 'SIMULATED_TEST_VALUE_NOT_A_MARKET_PRICE',
              },
            },
          };
        });

      const result = await router.getDeliveryQuotations(
        quotationRequest(),
        quotationContext,
      );

      expect(secrets.resolveAsync).toHaveBeenCalledWith(
        'configured-secret-reference',
      );
      expect(quoteDelivery).toHaveBeenCalledWith(
        expect.objectContaining({
          providerConfiguration: expect.objectContaining({
            id: 'provider-configuration-id',
            config: { configuredOption: 'value' },
            credentials: 'test-provider-secret',
          }),
        }),
      );
      expect(result.quotations).toHaveLength(1);
      expect(result.quotations[0]?.quotation.simulated).toBe(true);
      expect(result.quotations[0]?.quotation.metadata).toEqual({
        scenario: 'DETERMINISTIC_TEST_QUOTATION',
        pricingDisclaimer: 'SIMULATED_TEST_VALUE_NOT_A_MARKET_PRICE',
      });
      expect(result.quotations[0]?.quotation).not.toHaveProperty('accessToken');
      expect(result.quotations[0]?.quotation).not.toHaveProperty(
        'quotationReference',
      );
      expect(JSON.stringify(result)).not.toContain('test-provider-secret');
      expect(JSON.stringify(result)).not.toContain(
        'unexpected-provider-secret',
      );
    });

    it('returns quotations from multiple eligible configurations', async () => {
      registry.findRegistrations.mockResolvedValue([
        registration(),
        registration({
          providerId: 'second-provider-id',
          configurationId: 'second-provider-configuration-id',
          isPrimary: false,
          isBackup: true,
          priority: 20,
        }),
      ]);

      const result = await router.getDeliveryQuotations(
        quotationRequest(),
        quotationContext,
      );

      expect(result.quotations).toHaveLength(2);
      expect(result.quotations.map(({ providerId }) => providerId)).toEqual([
        'provider-id',
        'second-provider-id',
      ]);
      expect(secrets.resolveAsync).toHaveBeenCalledTimes(2);
    });

    it('excludes disabled, inactive, and service-specific configurations', async () => {
      registry.findRegistrations.mockResolvedValue([
        registration({ configurationId: 'eligible-primary' }),
        registration({
          configurationId: 'disabled-configuration',
          enabled: false,
          isPrimary: false,
          isBackup: true,
        }),
        registration({
          configurationId: 'inactive-provider-configuration',
          providerId: 'inactive-provider',
          status: 'DISABLED',
          isPrimary: false,
          isBackup: true,
        }),
        registration({
          configurationId: 'service-specific-configuration',
          isPrimary: false,
          isBackup: true,
          serviceId: 'some-service-id',
        }),
      ]);

      const result = await router.getDeliveryQuotations(
        quotationRequest(),
        quotationContext,
      );

      expect(result.quotations).toHaveLength(1);
      expect(result.quotations[0]?.providerConfigurationId).toBe(
        'eligible-primary',
      );
      expect(secrets.resolveAsync).toHaveBeenCalledTimes(1);
      expect(secrets.resolveAsync).toHaveBeenCalledWith(
        'configured-secret-reference',
      );
    });

    it('returns unavailable-service results separately from quotations', async () => {
      registry.findRegistrations.mockResolvedValue([registration()]);
      const request = quotationRequest({
        destination: {
          ...quotationRequest().destination,
          localGovernmentArea:
            MockLogisticsProviderAdapter.UNAVAILABLE_TEST_LGA,
        },
      });

      const result = await router.getDeliveryQuotations(
        request,
        quotationContext,
      );

      expect(result.quotations).toEqual([]);
      expect(result.unavailableProviders).toEqual([
        expect.objectContaining({
          providerId: 'provider-id',
          status: 'UNAVAILABLE',
          reason: 'TEST_SERVICE_UNAVAILABLE',
          simulated: true,
        }),
      ]);
      expect(quotationLifecycle.issueQuotation).not.toHaveBeenCalled();
    });

    it('keeps successful quotations when another provider fails', async () => {
      registry.findRegistrations.mockResolvedValue([
        registration({ configurationId: 'failing-configuration' }),
        registration({
          providerId: 'successful-provider',
          configurationId: 'successful-configuration',
          isPrimary: false,
          isBackup: true,
        }),
      ]);
      const quote = adapter.quoteDelivery.bind(adapter);
      jest
        .spyOn(adapter, 'quoteDelivery')
        .mockImplementation((request) =>
          request.providerConfiguration?.id === 'failing-configuration'
            ? Promise.reject(new Error('provider credentials must not leak'))
            : quote(request),
        );

      const result = await router.getDeliveryQuotations(
        quotationRequest(),
        quotationContext,
      );

      expect(result.quotations).toHaveLength(1);
      expect(result.quotations[0]?.providerId).toBe('successful-provider');
      expect(result.unavailableProviders).toEqual([
        expect.objectContaining({
          providerConfigurationId: 'failing-configuration',
          status: 'FAILED',
          reason: 'PROVIDER_QUOTATION_REQUEST_FAILED',
        }),
      ]);
      expect(JSON.stringify(result)).not.toContain(
        'provider credentials must not leak',
      );
      expect(quotationLifecycle.issueQuotation).toHaveBeenCalledTimes(1);
      expect(quotationLifecycle.issueQuotation).toHaveBeenCalledWith(
        expect.objectContaining({
          providerId: 'successful-provider',
          providerConfigurationId: 'successful-configuration',
        }),
      );
    });

    it('reports providers without quotation support as unsupported', async () => {
      registry.findRegistrations.mockResolvedValue([
        registration({ adapterKey: 'no-quotation-adapter' }),
      ]);
      const unsupportedAdapter = new MockLogisticsProviderAdapter();
      Object.defineProperty(unsupportedAdapter, 'quoteDelivery', {
        value: undefined,
      });
      resolveTestAdapter.mockReturnValueOnce(unsupportedAdapter);

      const result = await router.getDeliveryQuotations(
        quotationRequest(),
        quotationContext,
      );

      expect(result.quotations).toEqual([]);
      expect(result.unavailableProviders).toEqual([
        expect.objectContaining({
          status: 'UNSUPPORTED',
          reason: 'QUOTATION_NOT_SUPPORTED',
        }),
      ]);
      expect(secrets.resolveAsync).not.toHaveBeenCalled();
    });

    it('does not route to a test adapter from the application runtime', async () => {
      registry.findRegistrations.mockResolvedValue([registration()]);

      const runtimeRouter = new LogisticsProviderRouterService(
        registry as never,
        new LogisticsProviderAdapterResolver([adapter]),
        secrets as never,
        quotationLifecycle as never,
      );
      const result = await runtimeRouter.getDeliveryQuotations(
        quotationRequest(),
        quotationContext,
      );

      expect(result.quotations).toEqual([]);
      expect(result.unavailableProviders).toEqual([
        expect.objectContaining({
          status: 'UNAVAILABLE',
          reason: 'PROVIDER_NOT_AVAILABLE',
        }),
      ]);
      expect(secrets.resolveAsync).not.toHaveBeenCalled();
    });

    it('does not return a test-only provider response unless marked simulated', async () => {
      registry.findRegistrations.mockResolvedValue([registration()]);
      const quote = adapter.quoteDelivery.bind(adapter);
      jest
        .spyOn(adapter, 'quoteDelivery')
        .mockImplementation(async (request) => {
          const response = await quote(request);
          if (response.status !== 'QUOTED') {
            return response;
          }
          return {
            ...response,
            quotation: { ...response.quotation, simulated: false },
          };
        });

      const result = await router.getDeliveryQuotations(
        quotationRequest(),
        quotationContext,
      );

      expect(result.quotations).toEqual([]);
      expect(result.unavailableProviders).toEqual([
        expect.objectContaining({
          status: 'FAILED',
          reason: 'TEST_PROVIDER_RETURNED_NON_SIMULATED_QUOTATION',
        }),
      ]);
    });

    it('rejects unsupported currencies before querying provider registrations', async () => {
      const invalidRequest = quotationRequest();
      Object.assign(invalidRequest, { currency: 'EUR' });

      await expect(
        router.getDeliveryQuotations(invalidRequest, quotationContext),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(registry.findRegistrations).not.toHaveBeenCalled();
    });

    it('never persists invalid provider quotation responses', async () => {
      registry.findRegistrations.mockResolvedValue([registration()]);
      const validResponse = await adapter.quoteDelivery(quotationRequest());
      if (validResponse.status !== 'QUOTED') {
        throw new Error('Expected the supported test route to be quoted');
      }

      const invalidFields: Record<string, unknown>[] = [
        { providerIdentifier: '' },
        { quotationReference: '' },
        { deliveryFeeMinor: -1 },
        { currency: 'EUR' },
        { expiry: { status: 'EXPIRES_AT', expiresAt: 'invalid' } },
        {
          expiry: {
            status: 'EXPIRES_AT',
            expiresAt: '2020-01-01T00:00:00.000Z',
          },
        },
        { estimatedDeliveryDurationMinutes: 0 },
        { estimatedDeliveryDate: 'not-a-date' },
        { serviceType: '' },
        { simulated: 'yes' },
        { metadata: null },
      ];
      const quoteDelivery = jest.spyOn(adapter, 'quoteDelivery');

      for (const fields of invalidFields) {
        quoteDelivery.mockResolvedValue({
          status: 'QUOTED',
          quotation: Object.assign(
            { ...validResponse.quotation },
            fields,
          ),
        });

        const result = await router.getDeliveryQuotations(
          quotationRequest(),
          quotationContext,
        );

        expect(result.quotations).toEqual([]);
        expect(result.unavailableProviders).toEqual([
          expect.objectContaining({
            status: 'FAILED',
            reason: 'INVALID_PROVIDER_QUOTATION_RESPONSE',
          }),
        ]);
      }

      expect(quotationLifecycle.issueQuotation).not.toHaveBeenCalled();
    });
  });

  describe('test-only mock quotations', () => {
    it('returns a valid deterministic quotation for a supported Nigerian route', async () => {
      const request = quotationRequest();
      const response = await adapter.quoteDelivery(request);

      expect(response).toEqual({
        status: 'QUOTED',
        quotation: {
          providerIdentifier: 'mock-logistics',
          quotationReference: 'MOCK-QUOTE-NG-LAGOS-IKEJA-NG-FCT-MUNICIPAL-AREA-COUNCIL',
          deliveryFeeMinor: 250_000,
          currency: 'NGN',
          estimatedDeliveryDurationMinutes: 2_880,
          estimatedDeliveryDate: null,
          serviceType: 'EXPRESS',
          expiry: { status: 'NOT_PROVIDED' as const },
          simulated: true,
          metadata: {
            simulated: true,
            scenario: 'DETERMINISTIC_TEST_QUOTATION',
            pricingDisclaimer: 'SIMULATED_TEST_VALUE_NOT_A_MARKET_PRICE',
            originState: 'Lagos',
            destinationState: 'FCT',
            requirements: {
              serviceType: 'EXPRESS',
              signatureRequired: true,
            },
          },
        },
      });
      validateLogisticsQuotationResponse(response, request.currency);
    });

    it('represents the delivery fee as integer minor units with its currency', async () => {
      const response = await adapter.quoteDelivery(quotationRequest());

      if (response.status !== 'QUOTED') {
        throw new Error('Expected the supported mock route to be quoted');
      }

      expect(Number.isSafeInteger(response.quotation.deliveryFeeMinor)).toBe(true);
      expect(response.quotation.deliveryFeeMinor).toBe(250_000);
      expect(response.quotation.currency).toBe('NGN');
    });

    it('identifies simulated results without attributing them to a real provider', async () => {
      const response = await adapter.quoteDelivery(quotationRequest());

      expect(adapter.runtimeMode).toBe('test-only');
      expect(response.status).toBe('QUOTED');
      if (response.status === 'QUOTED') {
        expect(response.quotation.simulated).toBe(true);
        expect(response.quotation.providerIdentifier).toBe('mock-logistics');
      }
    });

    it('returns unavailable for the deterministic service-unavailable test route', async () => {
      const response = await adapter.quoteDelivery(
        quotationRequest({
          destination: {
            ...quotationRequest().destination,
            localGovernmentArea:
              MockLogisticsProviderAdapter.UNAVAILABLE_TEST_LGA,
          },
        }),
      );

      expect(response).toEqual({
        status: 'UNAVAILABLE',
        providerIdentifier: 'mock-logistics',
        reason: 'TEST_SERVICE_UNAVAILABLE',
        simulated: true,
      });
      validateLogisticsQuotationResponse(response, 'NGN');
    });

    it('returns unavailable for unsupported international routes', async () => {
      const response = await adapter.quoteDelivery(
        quotationRequest({
          destination: {
            ...quotationRequest().destination,
            countryCode: 'GH',
          },
        }),
      );

      expect(response).toEqual({
        status: 'UNAVAILABLE',
        providerIdentifier: 'mock-logistics',
        reason: 'UNSUPPORTED_ROUTE',
        simulated: true,
      });
    });

    it('rejects invalid requests and invalid provider quotation data', async () => {
      const invalidCurrencyRequest = quotationRequest();
      Object.assign(invalidCurrencyRequest, { currency: 'ngn' });
      expect(() =>
        validateLogisticsQuotationRequest(invalidCurrencyRequest),
      ).toThrow(BadRequestException);

      await expect(
        adapter.quoteDelivery(
          quotationRequest({
            origin: {
              ...quotationRequest().origin,
              addressLine1: ' ',
            },
          }),
        ),
      ).rejects.toThrow(BadRequestException);

      const validResponse = await adapter.quoteDelivery(quotationRequest());
      if (validResponse.status !== 'QUOTED') {
        throw new Error('Expected the supported mock route to be quoted');
      }

      expect(() =>
        validateLogisticsQuotationResponse({
          status: 'QUOTED',
          quotation: {
            ...validResponse.quotation,
            deliveryFeeMinor: 250_000.5,
          },
        }),
      ).toThrow(BadGatewayException);
      for (const deliveryFeeMinor of [-1, Number.MAX_SAFE_INTEGER + 1]) {
        expect(() =>
          validateLogisticsQuotationResponse({
            status: 'QUOTED',
            quotation: {
              ...validResponse.quotation,
              deliveryFeeMinor,
            },
          }),
        ).toThrow(BadGatewayException);
      }
      expect(() =>
        validateLogisticsQuotationResponse(
          {
            status: 'QUOTED',
            quotation: {
              ...validResponse.quotation,
              currency: 'USD',
            },
          },
          'NGN',
        ),
      ).toThrow(BadGatewayException);
      expect(() =>
        validateLogisticsQuotationResponse({
          status: 'QUOTED',
          quotation: {
            ...validResponse.quotation,
            quotationReference: '',
          },
        }),
      ).toThrow(BadGatewayException);
    });

    it('validates quote expiry timestamps and rejects expired or malformed values', async () => {
      const validResponse = await adapter.quoteDelivery(quotationRequest());
      if (validResponse.status !== 'QUOTED') {
        throw new Error('Expected the supported mock route to be quoted');
      }

      const now = new Date('2025-01-01T00:00:00.000Z');
      const withExpiry = (expiresAt: string) => ({
        status: 'QUOTED' as const,
        quotation: {
          ...validResponse.quotation,
          expiry: { status: 'EXPIRES_AT' as const, expiresAt },
        },
      });

      expect(() =>
        validateLogisticsQuotationResponse(
          withExpiry('2025-01-01T00:01:00Z'),
          'NGN',
          now,
        ),
      ).not.toThrow();
      expect(() =>
        validateLogisticsQuotationResponse(
          withExpiry('2024-12-31T23:59:59Z'),
          'NGN',
          now,
        ),
      ).toThrow(BadGatewayException);
      expect(() =>
        validateLogisticsQuotationResponse(
          withExpiry('2025-02-30T00:00:00Z'),
          'NGN',
          now,
        ),
      ).toThrow(BadGatewayException);
    });

    it('accepts paired in-range coordinates and rejects invalid coordinate combinations', () => {
      const valid = quotationRequest({
        origin: {
          ...quotationRequest().origin,
          latitude: 6.5244,
          longitude: 3.3792,
        },
      });
      expect(() => validateLogisticsQuotationRequest(valid)).not.toThrow();

      const missingLongitude = quotationRequest({
        origin: {
          ...quotationRequest().origin,
          latitude: 6.5244,
        },
      });
      const outOfRange = quotationRequest({
        destination: {
          ...quotationRequest().destination,
          latitude: 91,
          longitude: 0,
        },
      });

      expect(() =>
        validateLogisticsQuotationRequest(missingLongitude),
      ).toThrow(BadRequestException);
      expect(() =>
        validateLogisticsQuotationRequest(outOfRange),
      ).toThrow(BadRequestException);
    });

    it('accepts explicit nulls for unavailable estimate and expiry information', () => {
      const response = {
        status: 'QUOTED' as const,
        quotation: {
          providerIdentifier: 'mock-logistics',
          quotationReference: 'MOCK-QUOTE-OPTIONALS',
          deliveryFeeMinor: 250_000,
          currency: 'NGN' as const,
          estimatedDeliveryDurationMinutes: null,
          estimatedDeliveryDate: null,
          serviceType: null,
          expiry: { status: 'NOT_PROVIDED' as const },
          simulated: true,
          metadata: {},
        },
      };

      expect(() =>
        validateLogisticsQuotationResponse(response, 'NGN'),
      ).not.toThrow();
    });

    it('remains compatible with the logistics provider interface and booking/tracking operations', async () => {
      const provider: LogisticsProvider = adapter;
      if (!provider.quoteDelivery) {
        throw new Error('Expected the mock adapter to support quotations');
      }
      const quote = await provider.quoteDelivery(quotationRequest());
      expect(quote.status).toBe('QUOTED');

      const booking = await provider.bookShipment({
        idempotencyKey: 'phase-3-interface-compatibility',
        origin: quotationRequest().origin,
        destination: quotationRequest().destination,
        packages: quotationRequest().packages,
        selectedOffice: {
          providerOfficeId: 'mock-office',
          name: 'Mock Test Office',
          address: quotationRequest().origin,
          pickupAvailable: true,
          deliveryAvailable: true,
        },
      });

      expect(booking.trackingReference).toBe(
        'MOCK-phase-3-interface-compatibility',
      );
      if (!booking.trackingReference) {
        throw new Error('Expected the mock adapter to return a tracking reference');
      }

      const tracking = await provider.trackShipment({
        trackingReference: booking.trackingReference,
      });
      expect(tracking.status).toBe('IN_TRANSIT');
      expect(tracking.events[0]?.metadata).toEqual({ simulated: true });
    });
  });
});
