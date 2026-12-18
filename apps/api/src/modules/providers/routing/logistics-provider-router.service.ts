import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type {
  LogisticsDeliveryQuotation,
  LogisticsProvider,
  LogisticsQuotationRequest,
  LogisticsQuotationResponse,
} from '../interfaces/logistics-provider.interface';
import { LogisticsProviderAdapterResolver } from '../adapters/logistics-provider-adapter.resolver';
import { ProviderRegistryService } from '../registry/provider-registry.service';
import { ProviderSecretResolver } from '../security/provider-secret-resolver.service';
import {
  validateLogisticsQuotationRequest,
  validateLogisticsQuotationResponse,
} from '../interfaces/logistics-quotation.validation';
import { executeLogisticsProviderOperation } from './logistics-provider-operation';
import {
  LogisticsQuotationLifecycleService,
  toPublicQuotationMetadata,
} from './logistics-quotation-lifecycle.service';
import type {
  ProviderConfigurationRecord,
  ProviderRecord,
  ProviderRegistrationRecord,
} from '../registry/provider-registry.types';

export interface LogisticsProviderRegistration {
  provider: LogisticsProvider;
  providerId: string;
  providerConfigurationId: string;
  adapterKey: string;
  serviceId: string | null;
  priority: number;
  isPrimary: boolean;
  isBackup: boolean;
  configuration: ProviderConfigurationRecord;
  providerRecord: ProviderRecord;
}

export interface LogisticsProviderQuotation {
  quotationId: string;
  providerId: string;
  providerConfigurationId: string;
  providerName: string;
  receivedAt: string;
  createdAt: string;
  expiresAt: string;
  providerExpiryProvided: boolean;
  quotation: Omit<LogisticsDeliveryQuotation, 'quotationReference'>;
}

export interface LogisticsQuotationProviderUnavailable {
  providerId: string;
  providerConfigurationId: string;
  providerName: string;
  status: 'UNAVAILABLE' | 'UNSUPPORTED' | 'FAILED';
  reason: string;
  simulated?: boolean;
}

export interface LogisticsQuotationsResult {
  quotations: LogisticsProviderQuotation[];
  unavailableProviders: LogisticsQuotationProviderUnavailable[];
}

@Injectable()
export class LogisticsProviderRouterService {
  private readonly logger = new Logger(LogisticsProviderRouterService.name);

  constructor(
    private readonly registry: ProviderRegistryService,
    private readonly adapters: LogisticsProviderAdapterResolver,
    private readonly secrets: ProviderSecretResolver,
    private readonly quotations: LogisticsQuotationLifecycleService,
  ) {}

  async getProvider(): Promise<LogisticsProvider> {
    return (await this.getProviderRegistration()).provider;
  }

  async getProviderRegistration(): Promise<LogisticsProviderRegistration> {
    const registrations = await this.registry.findRegistrations();

    const candidates = registrations
      .filter(
        ({ provider, configuration }) =>
          provider.status === 'ACTIVE' &&
          provider.capabilities.logistics === true &&
          configuration.enabled &&
          configuration.isPrimary &&
          configuration.serviceId === null,
      )
      .sort(
        (left, right) =>
          left.configuration.priority - right.configuration.priority,
      );

    for (const registration of candidates) {
      try {
        const selected = this.toRegistration(registration);

        if (await selected.provider.isAvailable()) {
          return selected;
        }
      } catch (error) {
        if (!(error instanceof NotFoundException)) {
          throw error;
        }
      }
    }

    throw new ServiceUnavailableException(
      'No configured logistics provider is currently available',
    );
  }

  async getDeliveryQuotations(
    request: Omit<LogisticsQuotationRequest, 'providerConfiguration'>,
    context: {
      customerId: string;
      orderId?: string | null;
      sellerId?: string | null;
      sellerLocationId?: string | null;
    },
  ): Promise<LogisticsQuotationsResult> {
    if (
      !context ||
      !UUID_PATTERN.test(context.customerId) ||
      (context.orderId != null && !UUID_PATTERN.test(context.orderId)) ||
      (context.sellerId != null && !UUID_PATTERN.test(context.sellerId)) ||
      (context.sellerLocationId != null &&
        !UUID_PATTERN.test(context.sellerLocationId)) ||
      ((context.sellerId == null) !==
        (context.sellerLocationId == null))
    ) {
      throw new BadRequestException('Invalid logistics quotation ownership');
    }

    validateLogisticsQuotationRequest(request);

    const registrations = await this.registry.findRegistrations();
    const candidates = registrations
      .filter(
        ({ provider, configuration }) =>
          provider.status === 'ACTIVE' &&
          provider.capabilities.logistics === true &&
          configuration.enabled &&
          configuration.serviceId === null &&
          (configuration.isPrimary || configuration.isBackup),
      )
      .sort(
        (left, right) =>
          left.configuration.priority - right.configuration.priority,
      );

    if (candidates.length === 0) {
      throw new ServiceUnavailableException(
        'No active logistics providers are configured for quotations',
      );
    }

    const result: LogisticsQuotationsResult = {
      quotations: [],
      unavailableProviders: [],
    };

    for (const candidate of candidates) {
      let registration: LogisticsProviderRegistration;
      try {
        registration = this.toRegistration(candidate);
      } catch (error) {
        const reason =
          error instanceof NotFoundException
            ? 'PROVIDER_NOT_AVAILABLE'
            : 'PROVIDER_CONFIGURATION_FAILED';
        this.recordQuotationFailure(
          result,
          candidate.provider,
          candidate.configuration,
          'UNAVAILABLE',
          reason,
        );
        continue;
      }

      const { provider } = registration;
      if (!provider.quoteDelivery) {
        result.unavailableProviders.push({
          providerId: registration.providerId,
          providerConfigurationId: registration.providerConfigurationId,
          providerName: registration.providerRecord.name,
          status: 'UNSUPPORTED',
          reason: 'QUOTATION_NOT_SUPPORTED',
        });
        continue;
      }

      let available: boolean;
      try {
        available = await executeLogisticsProviderOperation(
          () => provider.isAvailable(),
          { retryCount: 1 },
        );
      } catch {
        this.recordQuotationFailure(
          result,
          registration.providerRecord,
          registration.configuration,
          'FAILED',
          'PROVIDER_AVAILABILITY_CHECK_FAILED',
        );
        continue;
      }

      if (!available) {
        result.unavailableProviders.push({
          providerId: registration.providerId,
          providerConfigurationId: registration.providerConfigurationId,
          providerName: registration.providerRecord.name,
          status: 'UNAVAILABLE',
          reason: 'PROVIDER_UNAVAILABLE',
          simulated: provider.runtimeMode === 'test-only',
        });
        continue;
      }

      let credentials: string;
      try {
        credentials = await this.secrets.resolveAsync(
          registration.configuration.secretRef,
        );
      } catch {
        this.recordQuotationFailure(
          result,
          registration.providerRecord,
          registration.configuration,
          'FAILED',
          'PROVIDER_CREDENTIALS_UNAVAILABLE',
        );
        continue;
      }

      const providerRequest: LogisticsQuotationRequest = {
        ...request,
        providerConfiguration: {
          id: registration.configuration.id,
          config: registration.configuration.config,
          credentials,
        },
      };

      let response: LogisticsQuotationResponse;
      try {
        response = await executeLogisticsProviderOperation(
          (signal) => provider.quoteDelivery!({
            ...providerRequest,
            providerConfiguration: {
              ...providerRequest.providerConfiguration!,
              signal,
            },
          }),
        );
      } catch {
        this.recordQuotationFailure(
          result,
          registration.providerRecord,
          registration.configuration,
          'FAILED',
          'PROVIDER_QUOTATION_REQUEST_FAILED',
        );
        continue;
      }

      const receivedAt = new Date();
      try {
        validateLogisticsQuotationResponse(
          response,
          request.currency,
          receivedAt,
        );
      } catch {
        this.recordQuotationFailure(
          result,
          registration.providerRecord,
          registration.configuration,
          'FAILED',
          'INVALID_PROVIDER_QUOTATION_RESPONSE',
        );
        continue;
      }

      if (
        provider.runtimeMode === 'test-only' &&
        !(response.status === 'QUOTED'
          ? response.quotation.simulated
          : response.simulated)
      ) {
        this.recordQuotationFailure(
          result,
          registration.providerRecord,
          registration.configuration,
          'FAILED',
          'TEST_PROVIDER_RETURNED_NON_SIMULATED_QUOTATION',
        );
        continue;
      }

      if (response.status === 'UNAVAILABLE') {
        result.unavailableProviders.push({
          providerId: registration.providerId,
          providerConfigurationId: registration.providerConfigurationId,
          providerName: registration.providerRecord.name,
          status: 'UNAVAILABLE',
          reason: normalizeProviderUnavailableReason(response.reason),
          simulated: response.simulated,
        });
        continue;
      }

      await this.registry.recordLogisticsProviderEvent({
        providerId: registration.providerId,
        providerConfigurationId: registration.providerConfigurationId,
        eventType: 'QUOTATION',
        outcome: 'SUCCEEDED',
      });

      let issued: Awaited<
        ReturnType<LogisticsQuotationLifecycleService['issueQuotation']>
      >;
      try {
        issued = await this.quotations.issueQuotation({
          customerId: context.customerId,
          orderId: context.orderId,
          providerId: registration.providerId,
          providerConfigurationId: registration.providerConfigurationId,
          sellerId: context.sellerId ?? null,
          sellerLocationId: context.sellerLocationId ?? null,
          request,
          quotation: response.quotation,
        });
      } catch {
        this.recordQuotationFailure(
          result,
          registration.providerRecord,
          registration.configuration,
          'FAILED',
          'QUOTATION_PERSISTENCE_FAILED',
        );
        continue;
      }

      const safeQuotation = this.sanitizeQuotation(
        response.quotation,
        registration.providerId,
        request.requirements?.serviceType ?? null,
        issued.expiresAt,
      );

      result.quotations.push({
        quotationId: issued.quotationId,
        providerId: registration.providerId,
        providerConfigurationId: registration.providerConfigurationId,
        providerName: registration.providerRecord.name,
        receivedAt: receivedAt.toISOString(),
        createdAt: issued.createdAt,
        expiresAt: issued.expiresAt,
        providerExpiryProvided: issued.providerExpiryProvided,
        quotation: safeQuotation,
      });
    }

    for (const unavailable of result.unavailableProviders) {
      await this.registry.recordLogisticsProviderEvent({
        providerId: unavailable.providerId,
        providerConfigurationId: unavailable.providerConfigurationId,
        eventType: 'QUOTATION',
        outcome:
          unavailable.status === 'UNSUPPORTED'
            ? 'UNSUPPORTED'
            : unavailable.status === 'FAILED'
              ? 'FAILED'
              : 'UNAVAILABLE',
        errorCode: /^[A-Z][A-Z0-9_]{0,63}$/.test(unavailable.reason)
          ? unavailable.reason
          : 'PROVIDER_UNAVAILABLE',
      });
    }

    return result;
  }

  async getProviderRegistrationByConfigurationId(
    providerConfigurationId: string,
  ): Promise<LogisticsProviderRegistration> {
    const registrations = await this.registry.findRegistrations();

    const registration = registrations.find(
      ({ configuration }) => configuration.id === providerConfigurationId,
    );

    if (!registration) {
      throw new ServiceUnavailableException(
        'The configured logistics provider is not available',
      );
    }

    // Keep pinned shipment identity across route changes, but reject configurations
    // that are disabled, inactive, or ineligible for logistics operations.
    // Do not require primary status: existing shipments may outlive route changes.
    if (
      registration.provider.status !== 'ACTIVE' ||
      registration.provider.capabilities.logistics !== true ||
      !registration.configuration.enabled ||
      registration.configuration.serviceId !== null
    ) {
      throw new ServiceUnavailableException(
        'The configured logistics provider is not eligible for fulfillment operations',
      );
    }

    try {
      return this.toRegistration(registration);
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw new ServiceUnavailableException(
          'The configured logistics provider adapter is not available',
        );
      }

      throw error;
    }
  }

  private toRegistration(
    registration: ProviderRegistrationRecord,
  ): LogisticsProviderRegistration {
    const adapterKey = registration.provider.adapterKey;

    if (!adapterKey) {
      throw new NotFoundException(
        'Logistics provider adapter key is not configured',
      );
    }

    const provider = this.adapters.resolve(adapterKey);

    return {
      provider,
      providerId: registration.provider.id,
      providerConfigurationId: registration.configuration.id,
      adapterKey,
      serviceId: registration.configuration.serviceId,
      priority: registration.configuration.priority,
      isPrimary: registration.configuration.isPrimary,
      isBackup: registration.configuration.isBackup,
      configuration: registration.configuration,
      providerRecord: registration.provider,
    };
  }

  private recordQuotationFailure(
    result: LogisticsQuotationsResult,
    provider: ProviderRecord,
    configuration: ProviderConfigurationRecord,
    status: LogisticsQuotationProviderUnavailable['status'],
    reason: string,
  ): void {
    this.logger.warn(
      `Logistics quotation ${reason.toLowerCase()} for provider ${provider.id} configuration ${configuration.id}`,
    );
    result.unavailableProviders.push({
      providerId: provider.id,
      providerConfigurationId: configuration.id,
      providerName: provider.name,
      status,
      reason,
    });
  }

  private sanitizeQuotation(
    quotation: LogisticsDeliveryQuotation,
    providerId: string,
    requestedServiceType: string | null,
    expiresAt: string,
  ): Omit<LogisticsDeliveryQuotation, 'quotationReference'> {
    return {
      providerIdentifier: providerId,
      deliveryFeeMinor: quotation.deliveryFeeMinor,
      currency: quotation.currency,
      estimatedDeliveryDurationMinutes:
        quotation.estimatedDeliveryDurationMinutes,
      estimatedDeliveryDate: quotation.estimatedDeliveryDate,
      serviceType: requestedServiceType,
      expiry: { status: 'EXPIRES_AT', expiresAt },
      simulated: quotation.simulated,
      metadata: toPublicQuotationMetadata(quotation.metadata),
    };
  }
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const SAFE_PROVIDER_UNAVAILABLE_REASONS = new Set([
  'UNSUPPORTED_ROUTE',
  'TEST_SERVICE_UNAVAILABLE',
  'SERVICE_UNAVAILABLE',
]);

function normalizeProviderUnavailableReason(reason: string): string {
  return SAFE_PROVIDER_UNAVAILABLE_REASONS.has(reason)
    ? reason
    : 'PROVIDER_UNAVAILABLE';
}
