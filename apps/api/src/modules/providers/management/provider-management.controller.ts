import {
  ConflictException,
  NotFoundException,
  BadRequestException,
  Put,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';

import { ProviderRegistryService } from '../registry/provider-registry.service';
import { AuditService } from '../../audit/audit.service';
import { ProviderSecretResolver } from '../security/provider-secret-resolver.service';
import { LogisticsProviderAdapterResolver } from '../adapters/logistics-provider-adapter.resolver';
import { CreateProviderDto } from '../dto/create-provider.dto';
import { UpdateProviderDto } from '../dto/update-provider.dto';
import { CreateProviderConfigurationDto } from '../dto/create-provider-configuration.dto';
import { UpdateProviderConfigurationDto } from '../dto/update-provider-configuration.dto';
import { UpdateServiceStatusDto } from '../dto/update-service-status.dto';
import { RolesGuard } from '../../../common/auth/roles.guard';
import { Roles } from '../../../common/auth/auth.decorators';
import type { AuthenticatedUser } from '../../auth/auth.types';
import type { LogisticsProviderExecutionConfiguration } from '../interfaces/logistics-provider.interface';
import type { LogisticsProvider } from '../interfaces/logistics-provider.interface';
import { executeLogisticsProviderOperation } from '../routing/logistics-provider-operation';

/**
 * Redact credential-like keys from provider configuration API responses.
 * This does not modify the stored configuration or adapter configuration.
 */
export function redactProviderConfiguration(value: unknown): unknown {
  const sensitiveKey =
    /(secret|password|token|credential|authorization|api[_-]?key|private[_-]?key|client[_-]?secret|access[_-]?key|signature)/i;

  if (Array.isArray(value)) {
    return value.map((item) => redactProviderConfiguration(item));
  }

  if (value !== null && typeof value === 'object') {
    const result: Record<string, unknown> = {};

    for (const [key, item] of Object.entries(value)) {
      result[key] =
        sensitiveKey.test(key) && !/(?:endpoint|url|uri|secretref)$/i.test(key)
          ? '[REDACTED]'
          : redactProviderConfiguration(item);
    }

    return result;
  }

  if (typeof value === 'string') {
    // Prevent URLs containing username/password credentials from leaking.
    let sanitized = value.replace(
      /([a-z][a-z0-9+.-]*:\/\/)[^/@\s]+@/gi,
      '$1[REDACTED]@',
    );

    // Redact sensitive query parameter values without changing ordinary
    // parameters or the rest of the URL.
    sanitized = sanitized.replace(
      /([?&][^=?&#\s]*(?:secret|password|token|credential|authorization|api[_-]?key|private[_-]?key|client[_-]?secret|access[_-]?key|signature)[^=?&#\s]*=)[^&#\s]*/gi,
      '$1[REDACTED]',
    );

    return sanitized;
  }

  return value;
}

@Controller('admin/providers')
@UseGuards(RolesGuard)
@Roles('ADMIN', 'SUPER_ADMIN')
export class ProviderManagementController {
  constructor(
    private readonly providerRegistry: ProviderRegistryService,
    private readonly providerSecretResolver: ProviderSecretResolver,
    private readonly auditService: AuditService,
    private readonly logisticsAdapters: LogisticsProviderAdapterResolver,
  ) {}

  @Post()
  @Roles('SUPER_ADMIN')
  async create(
    @Body() dto: CreateProviderDto,
    @Req() request: Request & { user?: AuthenticatedUser },
  ) {
    const user = request.user;
    if (!user) {
      throw new UnauthorizedException('Authentication required');
    }
    const provider = await this.providerRegistry.createProvider(dto, user.id);

    return {
      success: true,
      data: {
        ...provider,
        baseUrl: redactProviderConfiguration(provider.baseUrl) as string | null,
        metadata: redactProviderConfiguration(provider.metadata),
        integrationStatus: this.integrationStatus(provider.adapterKey, provider.capabilities),
      },
    };
  }

  @Patch('services/:id')
  @Roles('SUPER_ADMIN')
  async updateServiceStatus(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateServiceStatusDto,
    @Req() request: Request & { user?: AuthenticatedUser },
  ) {
    const user = request.user;
    if (!user) {
      throw new UnauthorizedException('Authentication required');
    }

    const service = await this.providerRegistry.setServiceEnabled(
      id,
      dto.enabled,
      user.id,
    );

    return {
      success: true,
      data: service,
    };
  }
  @Patch(':id')
  @Roles('SUPER_ADMIN')
  async update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateProviderDto,
    @Req() request: Request & { user?: AuthenticatedUser },
  ) {
    const user = request.user;
    if (!user) {
      throw new UnauthorizedException('Authentication required');
    }
    const existing = await this.providerRegistry.findProviderById(id);
    if (!existing) {
      throw new NotFoundException('Provider not found');
    }
    const capabilities = dto.capabilities ?? existing.capabilities;
    const status = dto.status ?? existing.status;
    if (capabilities.logistics === true && status === 'ACTIVE') {
      try {
        this.logisticsAdapters.resolve(existing.adapterKey);
      } catch {
        throw new ConflictException(
          'A production logistics adapter must be registered before this provider can be activated',
        );
      }
      const configurations = await this.providerRegistry.findConfigurations(id);
      if (!configurations.some((configuration) => configuration.enabled)) {
        throw new ConflictException(
          'An enabled provider configuration is required before activation',
        );
      }
    }

    const provider = await this.providerRegistry.updateProvider(
      id,
      dto,
      user.id,
    );
    return {
      success: true,
      data: {
        ...provider,
        baseUrl: redactProviderConfiguration(provider.baseUrl) as string | null,
        capabilities: redactProviderConfiguration(provider.capabilities),
        metadata: redactProviderConfiguration(provider.metadata),
        integrationStatus: this.integrationStatus(
          provider.adapterKey,
          provider.capabilities,
        ),
      },
    };
  }

  @Post(':providerId/test-connection')
  @Roles('SUPER_ADMIN')
  async testConnection(
    @Param('providerId', new ParseUUIDPipe()) providerId: string,
  ) {
    const provider = await this.providerRegistry.findProviderById(providerId);
    if (!provider) {
      throw new NotFoundException('Provider not found');
    }
    if (provider.capabilities.logistics !== true || !provider.adapterKey) {
      return {
        success: true,
        data: { status: 'NOT_CONFIGURED' as const },
      };
    }

    let adapter: LogisticsProvider;
    try {
      adapter = this.logisticsAdapters.resolve(provider.adapterKey);
    } catch {
      await this.providerRegistry.recordLogisticsProviderEvent({
        providerId,
        eventType: 'CONNECTION_TEST',
        outcome: 'UNSUPPORTED',
        errorCode: 'PRODUCTION_ADAPTER_NOT_REGISTERED',
      });
      return {
        success: true,
        data: { status: 'NOT_CONNECTED' as const },
      };
    }

    const configurations =
      await this.providerRegistry.findConfigurations(providerId);
    const configuration = configurations.find((item) => item.enabled);
    if (!configuration) {
      await this.providerRegistry.recordLogisticsProviderEvent({
        providerId,
        eventType: 'CONNECTION_TEST',
        outcome: 'UNAVAILABLE',
        errorCode: 'PROVIDER_CONFIGURATION_MISSING',
      });
      return {
        success: true,
        data: { status: 'NOT_CONFIGURED' as const },
      };
    }
    if (!adapter.testConnection) {
      await this.providerRegistry.recordLogisticsProviderEvent({
        providerId,
        providerConfigurationId: configuration.id,
        eventType: 'CONNECTION_TEST',
        outcome: 'UNSUPPORTED',
        errorCode: 'CONNECTION_TEST_NOT_IMPLEMENTED',
      });
      return {
        success: true,
        data: { status: 'NOT_CONNECTED' as const },
      };
    }

    let credentials: string;
    try {
      credentials = await this.providerSecretResolver.resolveAsync(
        configuration.secretRef,
      );
    } catch {
      await this.providerRegistry.recordLogisticsProviderEvent({
        providerId,
        providerConfigurationId: configuration.id,
        eventType: 'CONNECTION_TEST',
        outcome: 'UNAVAILABLE',
        errorCode: 'PROVIDER_CREDENTIALS_UNAVAILABLE',
      });
      return {
        success: true,
        data: { status: 'NOT_CONFIGURED' as const },
      };
    }

    const executionConfiguration: LogisticsProviderExecutionConfiguration = {
      id: configuration.id,
      config: configuration.config,
      credentials,
    };
    try {
      const connected = await executeLogisticsProviderOperation(
        (signal) =>
          adapter.testConnection!({
            ...executionConfiguration,
            signal,
          }),
      );
      await this.providerRegistry.recordLogisticsProviderEvent({
        providerId,
        providerConfigurationId: configuration.id,
        eventType: 'CONNECTION_TEST',
        outcome: connected ? 'SUCCEEDED' : 'UNAVAILABLE',
        errorCode: connected ? null : 'PROVIDER_CONNECTION_UNAVAILABLE',
      });
      return {
        success: true,
        data: { status: connected ? 'CONNECTED' as const : 'NOT_CONNECTED' as const },
      };
    } catch {
      await this.providerRegistry.recordLogisticsProviderEvent({
        providerId,
        providerConfigurationId: configuration.id,
        eventType: 'CONNECTION_TEST',
        outcome: 'FAILED',
        errorCode: 'PROVIDER_CONNECTION_TEST_FAILED',
      });
      return {
        success: true,
        data: { status: 'NOT_CONNECTED' as const },
      };
    }
  }

  @Post('configurations')
  @Roles('SUPER_ADMIN')
  async createConfiguration(
    @Body() dto: CreateProviderConfigurationDto,
    @Req() request: Request & { user?: AuthenticatedUser },
  ) {
    const user = request.user;

    if (!user) {
      throw new UnauthorizedException('Authentication required');
    }

    const configuration =
      await this.providerRegistry.createProviderConfiguration(
        dto,
        user.id,
      );

    return {
      success: true,
      data: {
        id: configuration.id,
        providerId: configuration.providerId,
        serviceId: configuration.serviceId,
        priority: configuration.priority,
        isPrimary: configuration.isPrimary,
        isBackup: configuration.isBackup,
        enabled: configuration.enabled,
        config: redactProviderConfiguration(configuration.config),
        updatedAt: configuration.updatedAt,
      },
    };
  }

  @Get()
  async findAll() {
    const providers = await this.providerRegistry.findAllProviders();

    return {
      success: true,
      data: providers.map((provider) => ({
        id: provider.id,
        adapterKey: provider.adapterKey,
        name: provider.name,
        status: provider.status,
        baseUrl: redactProviderConfiguration(provider.baseUrl) as string | null,
        capabilities: redactProviderConfiguration(provider.capabilities),
        metadata: redactProviderConfiguration(provider.metadata),
        integrationStatus: this.integrationStatus(provider.adapterKey, provider.capabilities),
        createdAt: provider.createdAt,
        updatedAt: provider.updatedAt,
      })),
    };
  }

  @Get(':id')
  async findOne(@Param('id', new ParseUUIDPipe()) id: string) {
    const provider = await this.providerRegistry.findProviderById(id);

    return {
      success: true,
      data: provider
        ? {
            id: provider.id,
            name: provider.name,
            status: provider.status,
            baseUrl: redactProviderConfiguration(provider.baseUrl) as string | null,
            capabilities: redactProviderConfiguration(provider.capabilities),
            metadata: redactProviderConfiguration(provider.metadata),
            integrationStatus: this.integrationStatus(provider.adapterKey, provider.capabilities),
            createdAt: provider.createdAt,
            updatedAt: provider.updatedAt,
          }
        : null,
    };
  }

  @Get(':id/configurations')
  async findConfigurations(
    @Param('id', new ParseUUIDPipe()) providerId: string,
  ) {
    const configurations =
      await this.providerRegistry.findConfigurations(providerId);

    return {
      success: true,
      data: configurations.map((configuration) => ({
        id: configuration.id,
        providerId: configuration.providerId,
        serviceId: configuration.serviceId,
        priority: configuration.priority,
        isPrimary: configuration.isPrimary,
        isBackup: configuration.isBackup,
        enabled: configuration.enabled,
        config: redactProviderConfiguration(configuration.config),
        updatedAt: configuration.updatedAt,
      })),
    };
  }

  @Patch('configurations/:id')
  @Roles('SUPER_ADMIN')
  async updateConfiguration(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateProviderConfigurationDto,
    @Req() request: Request & { user?: AuthenticatedUser },
  ) {
    const user = request.user;
    if (!user) throw new UnauthorizedException('Authentication required');

    const configuration = await this.providerRegistry.updateProviderConfiguration(id, dto, user.id);
    return {
      success: true,
      data: {
        id: configuration.id,
        providerId: configuration.providerId,
        serviceId: configuration.serviceId,
        priority: configuration.priority,
        isPrimary: configuration.isPrimary,
        isBackup: configuration.isBackup,
        enabled: configuration.enabled,
        config: redactProviderConfiguration(configuration.config),
        updatedAt: configuration.updatedAt,
      },
    };
  }
  @Get(':id/health')
  async findHealth(
    @Param('id', new ParseUUIDPipe()) providerId: string,
  ) {
    const health =
      await this.providerRegistry.findProviderHealth(providerId);

    return {
      success: true,
      data: health,
    };
  }

  @Get('logistics/overview')
  @Roles('SUPER_ADMIN')
  async findLogisticsOverview() {
    const overview =
      await this.providerRegistry.findLogisticsOperationsOverview();
    return {
      success: true,
      data: {
        providers: overview.providers.map((provider) => ({
          ...provider,
          metadata: redactProviderConfiguration(provider.metadata),
          integrationStatus: this.integrationStatus(
            provider.adapterKey,
            { logistics: true },
          ),
        })),
        recentEvents: overview.recentEvents,
      },
    };
  }

  @Get(':providerId/secrets/status')
  @Roles('SUPER_ADMIN')
  async getCredentialStatus(
    @Param('providerId', new ParseUUIDPipe()) providerId: string,
  ) {
    const provider = await this.providerRegistry.findProviderById(providerId);

    if (!provider) {
      throw new NotFoundException('Provider not found');
    }
    if (
      provider.adapterKey !== 'FLUTTERWAVE' &&
      provider.capabilities.logistics !== true
    ) {
      throw new BadRequestException('Encrypted credentials are not enabled for this provider type');
    }

    const status = await this.providerSecretResolver.getSecretStatus(providerId);

    return {
      success: true,
      data: {
        hasApiSecret: status.apiSecretConfigured,
        hasWebhookSecret: status.webhookSecretConfigured,
      },
    };
  }

  @Put(':providerId/secrets')
  @Roles('SUPER_ADMIN')
  async updateCredentials(
    @Param('providerId', new ParseUUIDPipe()) providerId: string,
    @Body() body: { apiSecret?: unknown; webhookSecret?: unknown },
    @Req() request: Request & { user?: AuthenticatedUser },
  ) {
    const user = request.user;
    if (!user) throw new UnauthorizedException('Authentication required');

    const provider = await this.providerRegistry.findProviderById(providerId);

    if (!provider) {
      throw new NotFoundException('Provider not found');
    }
    if (
      provider.adapterKey !== 'FLUTTERWAVE' &&
      provider.capabilities.logistics !== true
    ) {
      throw new BadRequestException('Encrypted credentials are not enabled for this provider type');
    }

    const apiSecret = body?.apiSecret;
    const webhookSecret = body?.webhookSecret;

    if (
      (apiSecret !== undefined && typeof apiSecret !== 'string') ||
      (webhookSecret !== undefined && typeof webhookSecret !== 'string')
    ) {
      throw new BadRequestException('Credential values must be text');
    }

    const apiValue = typeof apiSecret === 'string' ? apiSecret.trim() : '';
    const webhookValue =
      typeof webhookSecret === 'string' ? webhookSecret.trim() : '';

    if (!apiValue && !webhookValue) {
      throw new BadRequestException('Enter at least one credential to update');
    }

    const before = await this.providerSecretResolver.getSecretStatus(providerId);
    const updatedFields: string[] = [];

    if (apiValue) {
      await this.providerSecretResolver.saveSecret(
        providerId,
        'api_secret',
        apiValue,
        user.id,
      );
      updatedFields.push('api_secret');
    }

    if (webhookValue) {
      await this.providerSecretResolver.saveSecret(
        providerId,
        'webhook_secret',
        webhookValue,
        user.id,
      );
      updatedFields.push('webhook_secret');
    }

    const after = await this.providerSecretResolver.getSecretStatus(providerId);
    const userAgent = request.headers['user-agent'];

    await this.auditService.record({
      actorId: user.id,
      action: 'PROVIDER_CREDENTIALS_UPDATED',
      resourceType: 'API_PROVIDER',
      resourceId: providerId,
      beforeData: before,
      afterData: {
        ...after,
        updatedFields,
      },
      ipAddress: request.ip,
      userAgent: typeof userAgent === 'string' ? userAgent : undefined,
    });

    return {
      success: true,
      message: 'Provider credentials saved securely',
      data: {
        hasApiSecret: after.apiSecretConfigured,
        hasWebhookSecret: after.webhookSecretConfigured,
      },
    };
  }

  private integrationStatus(
    adapterKey: string | null,
    capabilities: Record<string, unknown>,
  ): 'NOT_APPLICABLE' | 'NOT_CONFIGURED' | 'NOT_CONNECTED' {
    if (capabilities.logistics !== true) {
      return 'NOT_APPLICABLE';
    }
    if (!adapterKey) {
      return 'NOT_CONFIGURED';
    }
    try {
      this.logisticsAdapters.resolve(adapterKey);
      return 'NOT_CONNECTED';
    } catch {
      return 'NOT_CONNECTED';
    }
  }
}
