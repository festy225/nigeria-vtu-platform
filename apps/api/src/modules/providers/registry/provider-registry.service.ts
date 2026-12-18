import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { CreateProviderDto } from '../dto/create-provider.dto';
import type { CreateProviderConfigurationDto } from '../dto/create-provider-configuration.dto';
import type { UpdateProviderConfigurationDto } from '../dto/update-provider-configuration.dto';
import type { UpdateProviderDto } from '../dto/update-provider.dto';
import { DatabaseService } from '../../../infrastructure/database/database.service';
import { AuditService } from '../../audit/audit.service';
import {
  ProviderConfigurationRecord,
  ProviderRecord,
  ProviderRegistrationRecord,
  ProviderStatus,
  ConfigurableServiceCode,
} from './provider-registry.types';

interface ProviderRow {
  id: string;
  name: string;
  adapter_key: string | null;
  status: ProviderStatus;
  base_url: string | null;
  capabilities: Record<string, unknown>;
  metadata: Record<string, unknown>;
  created_at: Date;
  updated_at: Date;
}

interface ProviderConfigurationRow {
  id: string;
  provider_id: string;
  service_id: string | null;
  priority: number;
  is_primary: boolean;
  is_backup: boolean;
  enabled: boolean;
  secret_ref: string;
  config: Record<string, unknown>;
  updated_at: Date;
}

@Injectable()
export class ProviderRegistryService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async findAllProviders(): Promise<ProviderRecord[]> {
    const result = await this.database.query<ProviderRow>(
      `
        SELECT
          id,
          adapter_key,
          name,
          status,
          base_url,
          capabilities,
          metadata,
          created_at,
          updated_at
        FROM api_providers
        ORDER BY created_at ASC
      `,
    );

    return result.rows.map((row) => this.mapProvider(row));
  }

  async findEnabledServiceId(
    code: ConfigurableServiceCode,
  ): Promise<string | null> {
    const result = await this.database.query<{ id: string }>(
      `SELECT id FROM services WHERE code = $1 AND enabled = true`,
      [code],
    );
    return result.rows[0]?.id ?? null;
  }

  async setServiceEnabled(
    id: string,
    enabled: boolean,
    updatedBy: string,
  ): Promise<{
    id: string;
    code: ConfigurableServiceCode;
    name: string;
    enabled: boolean;
    updatedAt: Date;
  }> {
    return this.database.withTransaction(async (client: PoolClient) => {
      const currentResult = await client.query<{
        id: string;
        code: ConfigurableServiceCode;
        name: string;
        enabled: boolean;
      }>(
        `SELECT id, code, name, enabled
         FROM services
         WHERE id = $1
         FOR UPDATE`,
        [id],
      );

      const current = currentResult.rows[0];
      if (!current) {
        throw new NotFoundException('Service not found');
      }

      const updatedResult = await client.query<{
        id: string;
        code: ConfigurableServiceCode;
        name: string;
        enabled: boolean;
        updated_at: Date;
      }>(
        `UPDATE services
         SET enabled = $2,
             updated_at = now()
         WHERE id = $1
         RETURNING id, code, name, enabled, updated_at`,
        [id, enabled],
      );

      const updated = updatedResult.rows[0];

      await this.audit.record(
        {
          actorId: updatedBy,
          action: enabled ? 'SERVICE_ENABLED' : 'SERVICE_DISABLED',
          resourceType: 'SERVICE',
          resourceId: updated.id,
          beforeData: {
            code: current.code,
            name: current.name,
            enabled: current.enabled,
          },
          afterData: {
            code: updated.code,
            name: updated.name,
            enabled: updated.enabled,
          },
        },
        client,
      );

      return {
        id: updated.id,
        code: updated.code,
        name: updated.name,
        enabled: updated.enabled,
        updatedAt: updated.updated_at,
      };
    });
  }
  async findProviderById(id: string): Promise<ProviderRecord | null> {
    const result = await this.database.query<ProviderRow>(
      `
        SELECT
          id,
          adapter_key,
          name,
          status,
          base_url,
          capabilities,
          metadata,
          created_at,
          updated_at
        FROM api_providers
        WHERE id = $1
      `,
      [id],
    );

    const row = result.rows[0];

    return row ? this.mapProvider(row) : null;
  }

  async createProvider(dto: CreateProviderDto, updatedBy?: string) {
    this.validateProviderJson(dto.capabilities ?? {}, 'capabilities');
    this.validateProviderJson(dto.metadata ?? {}, 'metadata');
    this.validateProviderBaseUrl(dto.baseUrl ?? null);
    const status =
      dto.capabilities?.logistics === true ? 'DISABLED' : 'ACTIVE';

    try {
      return await this.database.withTransaction(async (client: PoolClient) => {
        const result = await client.query<ProviderRow>(
          `
            INSERT INTO api_providers (
              name,
              adapter_key,
              status,
              base_url,
              capabilities,
              metadata
            )
            VALUES ($1, $2, $3::provider_status, $4, $5::jsonb, $6::jsonb)
            RETURNING
              id,
              adapter_key,
              name,
              status,
              base_url,
              capabilities,
              metadata,
              created_at,
              updated_at
          `,
          [
            dto.name.trim(),
            dto.adapterKey.trim().toUpperCase(),
            status,
            dto.baseUrl ?? null,
            JSON.stringify(dto.capabilities ?? {}),
            JSON.stringify(dto.metadata ?? {}),
          ],
        );
        const provider = this.mapProvider(result.rows[0]);
        if (updatedBy) {
          await this.audit.record(
            {
              actorId: updatedBy,
              action: 'PROVIDER_CREATED',
              resourceType: 'API_PROVIDER',
              resourceId: provider.id,
              afterData: {
                name: provider.name,
                adapterKey: provider.adapterKey,
                status: provider.status,
              },
            },
            client,
          );
        }
        return provider;
      });
    } catch (error) {
      if (
        error instanceof Error &&
        'code' in error &&
        (error as { code?: string }).code === '23505'
      ) {
        throw new ConflictException('Provider name already exists');
      }
      throw error;
    }
  }

  async updateProvider(
    id: string,
    dto: UpdateProviderDto,
    updatedBy: string,
  ): Promise<ProviderRecord> {
    this.validateProviderJson(dto.capabilities, 'capabilities');
    this.validateProviderJson(dto.metadata, 'metadata');
    this.validateProviderBaseUrl(dto.baseUrl ?? null);

    return this.database.withTransaction(async (client: PoolClient) => {
      const currentResult = await client.query<ProviderRow>(
        `SELECT id, name, adapter_key, status, base_url, capabilities,
                metadata, created_at, updated_at
         FROM api_providers
         WHERE id = $1
         FOR UPDATE`,
        [id],
      );
      const current = currentResult.rows[0];
      if (!current) {
        throw new NotFoundException('Provider not found');
      }

      const nextName = dto.name?.trim() ?? current.name;
      const nextBaseUrl =
        dto.baseUrl === undefined ? current.base_url : dto.baseUrl;
      const nextCapabilities =
        dto.capabilities ?? current.capabilities ?? {};
      const nextMetadata = dto.metadata ?? current.metadata ?? {};
      const nextStatus =
        dto.status ??
        (nextCapabilities.logistics === true &&
        current.capabilities?.logistics !== true
          ? 'DISABLED'
          : current.status);

      try {
        const result = await client.query<ProviderRow>(
          `UPDATE api_providers
           SET name = $2,
               base_url = $3,
               capabilities = $4::jsonb,
               metadata = $5::jsonb,
               status = $6::provider_status,
               updated_at = now()
           WHERE id = $1
           RETURNING id, name, adapter_key, status, base_url, capabilities,
                     metadata, created_at, updated_at`,
          [
            id,
            nextName,
            nextBaseUrl,
            JSON.stringify(nextCapabilities),
            JSON.stringify(nextMetadata),
            nextStatus,
          ],
        );
        const provider = this.mapProvider(result.rows[0]);
        await this.audit.record(
          {
            actorId: updatedBy,
            action: 'PROVIDER_UPDATED',
            resourceType: 'API_PROVIDER',
            resourceId: id,
            beforeData: {
              name: current.name,
              adapterKey: current.adapter_key,
              status: current.status,
            },
            afterData: {
              name: provider.name,
              adapterKey: provider.adapterKey,
              status: provider.status,
            },
          },
          client,
        );
        return provider;
      } catch (error) {
        if (
          error instanceof Error &&
          'code' in error &&
          (error as { code?: string }).code === '23505'
        ) {
          throw new ConflictException('Provider name already exists');
        }
        throw error;
      }
    });
  }

  async createProviderConfiguration(
    dto: CreateProviderConfigurationDto,
    updatedBy?: string,
  ): Promise<ProviderConfigurationRecord> {
    if (
      typeof dto.secretRef !== 'string' ||
      (!/^env:[A-Z][A-Z0-9_]*$/.test(dto.secretRef) &&
       !/^vault:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}:api_secret$/i.test(dto.secretRef))
    ) {
      throw new BadRequestException('secretRef must be an env reference or a provider API-secret vault reference');
    }

    if (dto.isPrimary && dto.isBackup) {
      throw new BadRequestException(
        'A provider configuration cannot be both primary and backup',
      );
    }

    this.validateProviderJson(dto.config ?? {}, 'configuration');

    if (dto.isPrimary && !dto.enabled) {
      throw new BadRequestException(
        'A primary provider configuration must be enabled',
      );
    }

    try {
      const configuration = await this.database.withTransaction(
        async (client: PoolClient) => {
          const providerResult = await client.query(
            `
              SELECT id
              FROM api_providers
              WHERE id = $1
              FOR SHARE
            `,
            [dto.providerId],
          );

          if (providerResult.rowCount === 0) {
            throw new NotFoundException('Provider not found');
          }

          const apiVaultMatch = dto.secretRef.match(/^vault:([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}):api_secret$/i);
          const webhookVaultRef = dto.config?.webhookSecretRef;
          const webhookVaultMatch =
            typeof webhookVaultRef === 'string'
              ? webhookVaultRef.match(/^vault:([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}):webhook_secret$/i)
              : null;

          if (apiVaultMatch || webhookVaultMatch || webhookVaultRef !== undefined) {
            if (
              (apiVaultMatch && apiVaultMatch[1].toLowerCase() !== dto.providerId.toLowerCase()) ||
              (webhookVaultMatch && webhookVaultMatch[1].toLowerCase() !== dto.providerId.toLowerCase()) ||
              (webhookVaultRef !== undefined && !webhookVaultMatch)
            ) {
              throw new BadRequestException('Vault references must belong to this provider');
            }
          }

          if (dto.serviceId) {
            const serviceResult = await client.query(
              `
                SELECT id
                FROM services
                WHERE id = $1
                FOR SHARE
              `,
              [dto.serviceId],
            );

            if (serviceResult.rowCount === 0) {
              throw new NotFoundException('Service not found');
            }
          }

          if (dto.isPrimary) {
            // Serialize primary-provider changes per routing scope.
            // Row locks alone cannot protect an empty result set.
            await client.query(
              `SELECT pg_advisory_xact_lock(hashtext($1))`,
              [`provider-primary-route:${dto.serviceId ?? 'GLOBAL'}`],
            );

            await client.query(
              `
                SELECT id
                FROM provider_configurations
                WHERE service_id IS NOT DISTINCT FROM $1
                  AND enabled = true
                  AND is_primary = true
                FOR UPDATE
              `,
              [dto.serviceId ?? null],
            );

            await client.query(
              `
                UPDATE provider_configurations
                SET is_primary = false,
                    updated_at = now()
                WHERE service_id IS NOT DISTINCT FROM $1
                  AND enabled = true
                  AND is_primary = true
              `,
              [dto.serviceId ?? null],
            );
          }

          const result = await client.query<ProviderConfigurationRow>(
            `
              INSERT INTO provider_configurations (
                provider_id,
                service_id,
                config,
                secret_ref,
                priority,
                is_primary,
                is_backup,
                enabled,
                updated_by,
                updated_at
              )
              VALUES (
                $1,
                $2,
                $3::jsonb,
                $4,
                $5,
                $6,
                $7,
                $8,
                $9,
                now()
              )
              RETURNING
                id,
                provider_id,
                service_id,
                priority,
                is_primary,
                is_backup,
                enabled,
                secret_ref,
                config,
                updated_at
            `,
            [
              dto.providerId,
              dto.serviceId ?? null,
              JSON.stringify(dto.config ?? {}),
              dto.secretRef,
              dto.priority,
              dto.isPrimary,
              dto.isBackup,
              dto.enabled,
              updatedBy ?? null,
            ],
          );

          const mapped = this.mapConfiguration(result.rows[0]);

          if (updatedBy) {
            await this.audit.record(
              {
                actorId: updatedBy,
                action: 'PROVIDER_CONFIGURATION_CREATED',
                resourceType: 'PROVIDER_CONFIGURATION',
                resourceId: mapped.id,
                afterData: {
                  providerId: mapped.providerId,
                  serviceId: mapped.serviceId,
                  priority: mapped.priority,
                  isPrimary: mapped.isPrimary,
                  isBackup: mapped.isBackup,
                  enabled: mapped.enabled,
                },
              },
              client,
            );
          }

          return mapped;
        },
      );
      return configuration;
    } catch (error) {
      if (error instanceof NotFoundException || error instanceof BadRequestException) {
        throw error;
      }

      if (
        error instanceof Error &&
        'code' in error &&
        (error as { code?: string }).code === '23505'
      ) {
        throw new ConflictException(
          'A provider configuration already exists for this provider and service',
        );
      }

      throw error;
    }
  }

  async updateProviderConfiguration(
    id: string,
    dto: UpdateProviderConfigurationDto,
    updatedBy?: string,
  ): Promise<ProviderConfigurationRecord> {
    if (dto.secretRef !== undefined && !/^env:[A-Z][A-Z0-9_]*$/.test(dto.secretRef) && !/^vault:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}:api_secret$/i.test(dto.secretRef)) {
      throw new BadRequestException('secretRef must be an env reference or a provider API-secret vault reference');
    }
    if (dto.priority !== undefined && (!Number.isInteger(dto.priority) || dto.priority < 1 || dto.priority > 32767)) {
      throw new BadRequestException('priority must be an integer from 1 to 32767');
    }
    if (dto.config !== undefined && (dto.config === null || typeof dto.config !== 'object' || Array.isArray(dto.config))) {
      throw new BadRequestException('config must be an object');
    }
    this.validateProviderJson(dto.config, 'configuration');

    try {
      return await this.database.withTransaction(async (client: PoolClient) => {
        const found = await client.query<ProviderConfigurationRow>(
          `SELECT id, provider_id, service_id, priority, is_primary, is_backup, enabled, secret_ref, config, updated_at
           FROM provider_configurations WHERE id = $1 FOR UPDATE`,
          [id],
        );
        if (found.rowCount === 0) throw new NotFoundException('Provider configuration not found');

        const current = found.rows[0];
        const priority = dto.priority ?? current.priority;
        const enabled = dto.enabled ?? current.enabled;
        const isBackup = dto.isBackup ?? current.is_backup;
        const isPrimary = dto.isPrimary ?? (dto.enabled === false ? false : current.is_primary);
        const secretRef = dto.secretRef ?? current.secret_ref;
        const config = dto.config ?? current.config ?? {};

        const apiVaultMatch = secretRef.match(/^vault:([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}):api_secret$/i);
        const webhookVaultRef = config.webhookSecretRef;
        const webhookVaultMatch =
          typeof webhookVaultRef === 'string'
            ? webhookVaultRef.match(/^vault:([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}):webhook_secret$/i)
            : null;

        if (apiVaultMatch || webhookVaultMatch || webhookVaultRef !== undefined) {
          if (
            (apiVaultMatch && apiVaultMatch[1].toLowerCase() !== current.provider_id.toLowerCase()) ||
            (webhookVaultMatch && webhookVaultMatch[1].toLowerCase() !== current.provider_id.toLowerCase()) ||
            (webhookVaultRef !== undefined && !webhookVaultMatch)
          ) {
            throw new BadRequestException('Vault references must belong to this provider');
          }
        }

        if (isPrimary && isBackup) throw new BadRequestException('A provider configuration cannot be both primary and backup');
        if (isPrimary && !enabled) throw new BadRequestException('A primary provider configuration must be enabled');

        if (isPrimary) {
          await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`provider-primary-route:${current.service_id ?? 'GLOBAL'}`]);
          await client.query(
            `UPDATE provider_configurations
             SET is_primary = false, updated_at = now(), updated_by = $2
             WHERE service_id IS NOT DISTINCT FROM $1 AND enabled = true AND is_primary = true AND id <> $3`,
            [current.service_id, updatedBy ?? null, id],
          );
        }

        const result = await client.query<ProviderConfigurationRow>(
          `UPDATE provider_configurations
           SET priority = $2, is_primary = $3, is_backup = $4, enabled = $5,
               secret_ref = $6, config = $7::jsonb, updated_by = $8, updated_at = now()
           WHERE id = $1
           RETURNING id, provider_id, service_id, priority, is_primary, is_backup, enabled, secret_ref, config, updated_at`,
          [id, priority, isPrimary, isBackup, enabled, secretRef, JSON.stringify(config), updatedBy ?? null],
        );
        const updated = this.mapConfiguration(result.rows[0]);

        if (updatedBy) {
          await this.audit.record({
            actorId: updatedBy, action: 'PROVIDER_CONFIGURATION_UPDATED',
            resourceType: 'PROVIDER_CONFIGURATION', resourceId: updated.id,
            beforeData: { providerId: current.provider_id, serviceId: current.service_id, priority: current.priority, isPrimary: current.is_primary, isBackup: current.is_backup, enabled: current.enabled },
            afterData: { providerId: updated.providerId, serviceId: updated.serviceId, priority: updated.priority, isPrimary: updated.isPrimary, isBackup: updated.isBackup, enabled: updated.enabled },
          }, client);
        }
        return updated;
      });
    } catch (error) {
      if (error instanceof NotFoundException || error instanceof BadRequestException) throw error;
      if (error instanceof Error && 'code' in error && error.code === '23505') {
        throw new ConflictException('The update conflicts with an existing provider configuration');
      }
      throw error;
    }
  }
  async findConfigurations(
    providerId?: string,
    serviceId?: string,
  ): Promise<ProviderConfigurationRecord[]> {
    const conditions: string[] = [];
    const values: unknown[] = [];

    if (providerId) {
      values.push(providerId);
      conditions.push(`provider_id = $${values.length}`);
    }

    if (serviceId) {
      values.push(serviceId);
      conditions.push(`service_id = $${values.length}`);
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const result = await this.database.query<ProviderConfigurationRow>(
      `
        SELECT
          id,
          provider_id,
          service_id,
          priority,
          is_primary,
          is_backup,
          enabled,
          secret_ref,
          config,
          updated_at
        FROM provider_configurations
        ${whereClause}
        ORDER BY priority ASC, updated_at ASC
      `,
      values,
    );

    return result.rows.map((row) => this.mapConfiguration(row));
  }

    async findRegistrations(
    serviceId?: string,
  ): Promise<ProviderRegistrationRecord[]> {
    const configurations = await this.findConfigurations(
      undefined,
      serviceId,
    );

    if (configurations.length === 0) {
      return [];
    }

    const providerIds = [
      ...new Set(
        configurations.map((configuration) => configuration.providerId),
      ),
    ];

    const placeholders = providerIds
      .map((_, index) => `$${index + 1}`)
      .join(', ');

    const result = await this.database.query<ProviderRow>(
      `
        SELECT
          id,
          adapter_key,
          name,
          base_url,
          capabilities,
          metadata,
          status,
          updated_at
        FROM api_providers
        WHERE id IN (${placeholders})
      `,
      providerIds,
    );

    const providers = new Map(
      result.rows.map((row) => [row.id, this.mapProvider(row)]),
    );

    return configurations
      .map((configuration) => {
        const provider = providers.get(configuration.providerId);

        if (!provider) {
          return null;
        }

        return {
          provider,
          configuration,
        };
      })
      .filter(
        (registration): registration is ProviderRegistrationRecord =>
          registration !== null,
      );
  }

 private mapProvider(row: ProviderRow): ProviderRecord {
  return {
    id: row.id,
    adapterKey: row.adapter_key,
    name: row.name,
    baseUrl: row.base_url,
    capabilities: row.capabilities,
    metadata: row.metadata ?? {},
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async recordLogisticsProviderEvent(input: {
  providerId: string;
  providerConfigurationId?: string | null;
  eventType: 'QUOTATION' | 'SERVICEABILITY' | 'BOOKING' | 'TRACKING' | 'CONNECTION_TEST';
  outcome: 'SUCCEEDED' | 'UNAVAILABLE' | 'FAILED' | 'UNSUPPORTED';
  errorCode?: string | null;
}): Promise<void> {
  await this.database.query(
    `INSERT INTO logistics_provider_events (
       provider_id,
       provider_configuration_id,
       event_type,
       outcome,
       error_code
     )
     VALUES ($1, $2, $3, $4, $5)`,
    [
      input.providerId,
      input.providerConfigurationId ?? null,
      input.eventType,
      input.outcome,
      input.errorCode ?? null,
    ],
  );
}

async findLogisticsOperationsOverview() {
  const [providers, events] = await Promise.all([
    this.database.query<{
      id: string;
      name: string;
      status: ProviderStatus;
      adapter_key: string | null;
      metadata: Record<string, unknown>;
      enabled_configurations: string;
      quotation_count: string;
      fulfillment_count: string;
      succeeded_events: string;
      failed_events: string;
    }>(
      `SELECT
         provider.id,
         provider.name,
         provider.status,
         provider.adapter_key,
         provider.metadata,
         (SELECT count(*)::text
          FROM provider_configurations configuration
          WHERE configuration.provider_id = provider.id
            AND configuration.enabled = true) AS enabled_configurations,
         (SELECT count(*)::text
          FROM logistics_quotations quotation
          WHERE quotation.provider_id = provider.id) AS quotation_count,
         (SELECT count(*)::text
          FROM marketplace_fulfillments fulfillment
          JOIN provider_configurations configuration
            ON configuration.id = fulfillment.provider_configuration_id
          WHERE configuration.provider_id = provider.id) AS fulfillment_count,
         (SELECT count(*)::text
          FROM logistics_provider_events event
          WHERE event.provider_id = provider.id
            AND event.outcome = 'SUCCEEDED') AS succeeded_events,
         (SELECT count(*)::text
          FROM logistics_provider_events event
          WHERE event.provider_id = provider.id
            AND event.outcome IN ('FAILED', 'UNAVAILABLE')) AS failed_events
       FROM api_providers provider
       WHERE provider.capabilities->>'logistics' = 'true'
       ORDER BY provider.name, provider.id`,
    ),
    this.database.query<{
      id: string;
      provider_id: string;
      provider_name: string;
      event_type: string;
      outcome: string;
      error_code: string | null;
      occurred_at: Date;
    }>(
      `SELECT event.id, event.provider_id, provider.name AS provider_name,
              event.event_type, event.outcome, event.error_code,
              event.occurred_at
       FROM logistics_provider_events event
       JOIN api_providers provider ON provider.id = event.provider_id
       ORDER BY event.occurred_at DESC, event.id DESC
       LIMIT 50`,
    ),
  ]);

  return {
    providers: providers.rows.map((provider) => ({
      id: provider.id,
      name: provider.name,
      status: provider.status,
      adapterKey: provider.adapter_key,
      metadata: provider.metadata ?? {},
      integrationStatus: provider.adapter_key
        ? 'UNVERIFIED'
        : 'NOT_CONFIGURED',
      enabledConfigurations: Number(provider.enabled_configurations),
      quotationCount: Number(provider.quotation_count),
      fulfillmentCount: Number(provider.fulfillment_count),
      succeededEvents: Number(provider.succeeded_events),
      failedEvents: Number(provider.failed_events),
    })),
    recentEvents: events.rows.map((event) => ({
      id: event.id,
      providerId: event.provider_id,
      providerName: event.provider_name,
      eventType: event.event_type,
      outcome: event.outcome,
      errorCode: event.error_code,
      occurredAt: event.occurred_at,
    })),
  };
}

private validateProviderJson(
  value: Record<string, unknown> | undefined,
  label: string,
): void {
  if (value === undefined) {
    return;
  }

  const credentialKey =
    /(password|token|credential|authorization|api[_-]?key|private[_-]?key|client[_-]?secret|access[_-]?key|signature)/i;
  const pending: unknown[] = [value];
  let inspected = 0;
  while (pending.length > 0) {
    const current = pending.pop();
    inspected += 1;
    if (inspected > 5000) {
      throw new BadRequestException(`${label} contains too much nested data`);
    }
    if (Array.isArray(current)) {
      for (const item of current) {
        pending.push(item);
      }
      continue;
    }
    if (current === null || typeof current !== 'object') {
      continue;
    }
    for (const [key, nested] of Object.entries(current)) {
      if (
        credentialKey.test(key) &&
        !/(?:secret|credential)ref$/i.test(key)
      ) {
        throw new BadRequestException(
          `${label} cannot contain inline credentials; use the encrypted provider vault`,
        );
      }
      pending.push(nested);
    }
  }
}

private validateProviderBaseUrl(value: string | null): void {
  if (value === null) {
    return;
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new BadRequestException('Provider base URL is invalid');
  }
  if (
    !['https:', 'http:'].includes(parsed.protocol) ||
    parsed.username ||
    parsed.password ||
    parsed.search
  ) {
    throw new BadRequestException(
      'Provider base URL must not contain credentials or query parameters',
    );
  }
}

  async findProviderHealth(providerId: string) {
    const result = await this.database.query(
      `
        SELECT
          id,
          provider_id,
          service_id,
          status,
          success_rate,
          timeout_rate,
          average_latency_ms,
          checked_at
        FROM provider_health
        WHERE provider_id = $1
        ORDER BY checked_at DESC
        LIMIT 20
      `,
      [providerId],
    );

    return result.rows.map((row) => ({
      id: row.id,
      providerId: row.provider_id,
      serviceId: row.service_id,
      status: row.status,
      successRate: row.success_rate,
      timeoutRate: row.timeout_rate,
      averageLatencyMs: row.average_latency_ms,
      checkedAt: row.checked_at,
    }));
  }

  private mapConfiguration(
    row: ProviderConfigurationRow,
  ): ProviderConfigurationRecord {
    return {
      id: row.id,
      providerId: row.provider_id,
      serviceId: row.service_id,
      priority: row.priority,
      isPrimary: row.is_primary,
      isBackup: row.is_backup,
      enabled: row.enabled,
      secretRef: row.secret_ref,
      config: row.config ?? {},
      updatedAt: row.updated_at,
    };
  }
}
