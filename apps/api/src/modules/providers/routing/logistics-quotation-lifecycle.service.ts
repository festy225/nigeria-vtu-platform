import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  GoneException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { CurrencyCode } from '@nigeria-vtu-platform/shared';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { DatabaseService } from '../../../infrastructure/database/database.service';
import type {
  LogisticsDeliveryQuotation,
  LogisticsLocation,
  LogisticsPackage,
  LogisticsQuotationRequest,
  LogisticsServiceRequirements,
} from '../interfaces/logistics-provider.interface';
import {
  isValidLogisticsQuotationTimestamp,
  validateLogisticsQuotationResponse,
} from '../interfaces/logistics-quotation.validation';

export const MAX_LOGISTICS_QUOTATION_TTL_MS = 5 * 60 * 1000;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface IssueLogisticsQuotationInput {
  customerId: string;
  orderId?: string | null;
  sellerId?: string | null;
  sellerLocationId?: string | null;
  providerId: string;
  providerConfigurationId: string;
  request: Pick<
    LogisticsQuotationRequest,
    'origin' | 'destination' | 'packages' | 'currency' | 'requirements'
  >;
  quotation: LogisticsDeliveryQuotation;
}

export interface IssuedLogisticsQuotationReference {
  quotationId: string;
  createdAt: string;
  expiresAt: string;
  providerExpiryProvided: boolean;
}

export interface ConsumeLogisticsQuotationInput {
  quotationId: string;
  customerId: string;
  orderId?: string | null;
}

export interface GetLogisticsQuotationInput {
  quotationId: string;
  customerId: string;
}

export interface RetrievedLogisticsQuotation {
  quotationId: string;
  orderId: string | null;
  providerName: string;
  deliveryFeeMinor: number;
  currency: CurrencyCode;
  serviceType: string | null;
  createdAt: string;
  expiresAt: string;
  simulated: boolean;
  status: 'ACTIVE' | 'CONSUMED' | 'EXPIRED' | 'INVALID' | 'CANCELLED';
  metadata: Record<string, unknown>;
}

export interface ConsumedLogisticsQuotation {
  quotationId: string;
  customerId: string;
  orderId: string | null;
  providerId: string;
  providerConfigurationId: string;
  sellerId: string | null;
  sellerLocationId: string | null;
  origin: LogisticsLocation;
  destination: LogisticsLocation;
  packages: LogisticsPackage[];
  requirements: LogisticsServiceRequirements;
  deliveryFeeMinor: number;
  currency: CurrencyCode;
  serviceType: string | null;
  providerQuotationReference: string;
  createdAt: string;
  expiresAt: string;
  providerExpiryProvided: boolean;
  simulated: boolean;
  status: 'CONSUMED';
  consumedAt: string;
  consumedBy: string;
  metadata: Record<string, unknown>;
}

interface LogisticsQuotationRow {
  id: string;
  customer_id: string;
  order_id: string | null;
  provider_id: string;
  provider_configuration_id: string;
  seller_id: string | null;
  seller_location_id: string | null;
  origin_snapshot: LogisticsLocation;
  destination_snapshot: LogisticsLocation;
  packages_snapshot: LogisticsPackage[];
  requirements_snapshot: LogisticsServiceRequirements;
  delivery_fee_minor: number | string;
  currency: string;
  service_type: string | null;
  provider_quotation_reference: string;
  provider_expiry_provided: boolean;
  created_at: Date | string;
  expires_at: Date | string;
  simulated: boolean;
  status: 'ACTIVE' | 'CONSUMED' | 'EXPIRED' | 'INVALID' | 'CANCELLED';
  public_metadata: Record<string, unknown>;
}

interface RetrievedLogisticsQuotationRow {
  id: string;
  order_id: string | null;
  provider_name: string;
  delivery_fee_minor: number | string;
  currency: string;
  service_type: string | null;
  created_at: Date | string;
  expires_at: Date | string;
  simulated: boolean;
  status: RetrievedLogisticsQuotation['status'];
  public_metadata: Record<string, unknown>;
}

type ConsumptionOutcome =
  | { kind: 'CONSUMED'; quotation: ConsumedLogisticsQuotation }
  | { kind: 'NOT_FOUND' }
  | { kind: 'EXPIRED' }
  | { kind: 'INVALID' }
  | { kind: 'ALREADY_CONSUMED' }
  | { kind: 'ORDER_ASSOCIATION_REQUIRED' }
  | { kind: 'UNAVAILABLE' };

@Injectable()
export class LogisticsQuotationLifecycleService {
  constructor(private readonly database: DatabaseService) {}

  async getQuotation(
    input: GetLogisticsQuotationInput,
  ): Promise<RetrievedLogisticsQuotation> {
    if (
      !input ||
      !UUID_PATTERN.test(input.quotationId) ||
      !UUID_PATTERN.test(input.customerId)
    ) {
      throw new BadRequestException('Invalid logistics quotation reference');
    }

    const result = await this.database.query<RetrievedLogisticsQuotationRow>(
      `SELECT
         q.id,
         q.order_id,
         p.name AS provider_name,
         q.delivery_fee_minor,
         q.currency,
         q.service_type,
         q.created_at,
         q.expires_at,
         q.simulated,
         q.status,
         q.public_metadata
       FROM logistics_quotations q
       JOIN api_providers p ON p.id = q.provider_id
       WHERE q.id = $1 AND q.customer_id = $2`,
      [input.quotationId, input.customerId],
    );
    const row = result.rows[0];
    if (!row) {
      throw new NotFoundException('Logistics quotation not found');
    }

    const deliveryFeeMinor = Number(row.delivery_fee_minor);
    const createdAt = parseStoredTimestamp(row.created_at);
    const expiresAt = parseStoredTimestamp(row.expires_at);
    if (
      !Number.isSafeInteger(deliveryFeeMinor) ||
      deliveryFeeMinor < 0 ||
      (row.currency !== 'NGN' && row.currency !== 'USD') ||
      !createdAt ||
      !expiresAt ||
      expiresAt <= createdAt
    ) {
      throw new BadGatewayException(
        'Stored logistics quotation contains invalid data',
      );
    }

    return {
      quotationId: row.id,
      orderId: row.order_id,
      providerName: row.provider_name,
      deliveryFeeMinor,
      currency: row.currency,
      serviceType: row.service_type,
      createdAt: createdAt.toISOString(),
      expiresAt: expiresAt.toISOString(),
      simulated: row.simulated,
      status:
        row.status === 'ACTIVE' && expiresAt.getTime() <= Date.now()
          ? 'EXPIRED'
          : row.status,
      metadata: toPublicQuotationMetadata(row.public_metadata),
    };
  }

  async getCheckoutQuotation(
    client: PoolClient,
    input: {
      quotationId: string;
      customerId: string;
      sellerId: string;
      sellerLocationId: string;
      origin: LogisticsLocation;
      destination: LogisticsLocation;
      packages: LogisticsPackage[];
      currency: CurrencyCode;
    },
  ): Promise<{
    quotationId: string;
    sellerId: string;
    sellerLocationId: string;
    providerId: string;
    providerConfigurationId: string;
    deliveryFeeMinor: number;
    currency: CurrencyCode;
  }> {
    if (
      !input ||
      !UUID_PATTERN.test(input.quotationId) ||
      !UUID_PATTERN.test(input.customerId) ||
      !UUID_PATTERN.test(input.sellerId) ||
      !UUID_PATTERN.test(input.sellerLocationId)
    ) {
      throw new BadRequestException('Invalid logistics checkout selection');
    }

    const result = await client.query<{
      id: string;
      seller_id: string | null;
      seller_location_id: string | null;
      order_id: string | null;
      provider_id: string;
      provider_configuration_id: string;
      origin_snapshot: LogisticsLocation;
      destination_snapshot: LogisticsLocation;
      packages_snapshot: LogisticsPackage[];
      delivery_fee_minor: number | string;
      currency: string;
      status: LogisticsQuotationRow['status'];
      created_at: Date | string;
      expires_at: Date | string;
      provider_status: 'ACTIVE' | 'DEGRADED' | 'MAINTENANCE' | 'DISABLED' | 'UNHEALTHY';
      configuration_enabled: boolean;
      logistics_capability: string | null;
    }>(
      `SELECT quotation.id, quotation.seller_id,
              quotation.seller_location_id, quotation.order_id,
              quotation.provider_id, quotation.provider_configuration_id,
              quotation.origin_snapshot, quotation.destination_snapshot,
              quotation.packages_snapshot,
              quotation.delivery_fee_minor, quotation.currency,
              quotation.status, quotation.created_at, quotation.expires_at,
              provider.status AS provider_status,
              configuration.enabled AS configuration_enabled,
              provider.capabilities->>'logistics' AS logistics_capability
       FROM logistics_quotations quotation
       JOIN provider_configurations configuration
         ON configuration.id = quotation.provider_configuration_id
        AND configuration.provider_id = quotation.provider_id
       JOIN api_providers provider ON provider.id = quotation.provider_id
       WHERE quotation.id = $1 AND quotation.customer_id = $2
       FOR UPDATE OF quotation`,
      [input.quotationId, input.customerId],
    );
    const quote = result.rows[0];
    if (
      !quote ||
      quote.seller_id !== input.sellerId ||
      quote.seller_location_id !== input.sellerLocationId ||
      quote.order_id !== null
    ) {
      throw new NotFoundException('Logistics quotation not found');
    }
    if (quote.status !== 'ACTIVE') {
      throw new ConflictException('Logistics quotation is unavailable');
    }

    const expiresAt = parseStoredTimestamp(quote.expires_at);
    const createdAt = parseStoredTimestamp(quote.created_at);
    if (!createdAt || !expiresAt || expiresAt <= createdAt) {
      throw new BadGatewayException(
        'Stored logistics quotation contains an invalid expiry',
      );
    }
    if (expiresAt.getTime() <= Date.now()) {
      throw new GoneException('Logistics quotation has expired');
    }

    const deliveryFeeMinor = Number(quote.delivery_fee_minor);
    if (
      !Number.isSafeInteger(deliveryFeeMinor) ||
      deliveryFeeMinor < 0 ||
      quote.currency !== input.currency
    ) {
      throw new ConflictException(
        'Logistics quotation does not match the order currency',
      );
    }
    if (
      !jsonValuesEqual(quote.origin_snapshot, input.origin) ||
      !jsonValuesEqual(quote.destination_snapshot, input.destination) ||
      !jsonValuesEqual(quote.packages_snapshot, input.packages)
    ) {
      throw new ConflictException(
        'Logistics quotation no longer matches the delivery route',
      );
    }
    if (
      quote.provider_status !== 'ACTIVE' ||
      !quote.configuration_enabled ||
      quote.logistics_capability !== 'true'
    ) {
      throw new ConflictException(
        'The selected logistics provider is no longer available',
      );
    }

    return {
      quotationId: quote.id,
      sellerId: input.sellerId,
      sellerLocationId: input.sellerLocationId,
      providerId: quote.provider_id,
      providerConfigurationId: quote.provider_configuration_id,
      deliveryFeeMinor,
      currency: quote.currency as CurrencyCode,
    };
  }

  async issueQuotation(
    input: IssueLogisticsQuotationInput,
  ): Promise<IssuedLogisticsQuotationReference> {
    this.validateIssueInput(input);

    const createdAt = new Date();
    validateLogisticsQuotationResponse(
      { status: 'QUOTED', quotation: input.quotation },
      input.request.currency,
      createdAt,
    );

    const providerExpiryProvided =
      input.quotation.expiry.status === 'EXPIRES_AT';
    const maximumExpiry =
      createdAt.getTime() + MAX_LOGISTICS_QUOTATION_TTL_MS;
    const providerExpiry =
      input.quotation.expiry.status === 'EXPIRES_AT'
      ? Date.parse(input.quotation.expiry.expiresAt)
      : maximumExpiry;
    const expiresAt = new Date(Math.min(providerExpiry, maximumExpiry));

    if (!Number.isFinite(expiresAt.getTime()) || expiresAt <= createdAt) {
      throw new BadGatewayException(
        'Logistics provider returned an unusable quotation expiry',
      );
    }

    const quotationId = randomUUID();
    const metadata = toPublicQuotationMetadata(input.quotation.metadata);
    const orderId = input.orderId ?? null;

    await this.database.withTransaction(async (client) => {
      if (orderId) {
        const order = await client.query<{ id: string }>(
          `SELECT id
           FROM marketplace_orders
           WHERE id = $1 AND customer_id = $2
           FOR SHARE`,
          [orderId, input.customerId],
        );
        if (order.rows.length === 0) {
          throw new NotFoundException('Quotation order association not found');
        }
      }

      const inserted = await client.query<{ id: string }>(
        `INSERT INTO logistics_quotations (
           id,
           customer_id,
           order_id,
           seller_id,
           seller_location_id,
           provider_id,
           provider_configuration_id,
           origin_snapshot,
           destination_snapshot,
           packages_snapshot,
           requirements_snapshot,
           delivery_fee_minor,
           currency,
           service_type,
           provider_quotation_reference,
           provider_expiry_provided,
           created_at,
           expires_at,
           simulated,
           status,
           public_metadata
         )
         VALUES (
           $1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb,
           $11::jsonb, $12, $13, $14, $15, $16, $17, $18, $19, 'ACTIVE',
           $20::jsonb
         )
         RETURNING id`,
        [
          quotationId,
          input.customerId,
          orderId,
          input.sellerId ?? null,
          input.sellerLocationId ?? null,
          input.providerId,
          input.providerConfigurationId,
          JSON.stringify(input.request.origin),
          JSON.stringify(input.request.destination),
          JSON.stringify(input.request.packages),
          JSON.stringify(input.request.requirements ?? {}),
          input.quotation.deliveryFeeMinor,
          input.quotation.currency,
          input.quotation.serviceType,
          input.quotation.quotationReference,
          providerExpiryProvided,
          createdAt,
          expiresAt,
          input.quotation.simulated,
          JSON.stringify(metadata),
        ],
      );

      if (inserted.rows[0]?.id !== quotationId) {
        throw new ServiceUnavailableException(
          'Logistics quotation could not be stored',
        );
      }
    });

    return {
      quotationId,
      createdAt: createdAt.toISOString(),
      expiresAt: expiresAt.toISOString(),
      providerExpiryProvided,
    };
  }

  async consumeQuotation(
    input: ConsumeLogisticsQuotationInput,
  ): Promise<ConsumedLogisticsQuotation> {
    this.validateConsumptionInput(input);

    const outcome = await this.database.withTransaction<ConsumptionOutcome>(
      (client) => this.consumeWithClient(client, input),
    );

    return this.requireConsumedOutcome(outcome);
  }

  async consumeQuotationWithinTransaction(
    client: PoolClient,
    input: ConsumeLogisticsQuotationInput,
  ): Promise<ConsumedLogisticsQuotation> {
    this.validateConsumptionInput(input);
    return this.requireConsumedOutcome(
      await this.consumeWithClient(client, input),
    );
  }

  private requireConsumedOutcome(
    outcome: ConsumptionOutcome,
  ): ConsumedLogisticsQuotation {
    switch (outcome.kind) {
      case 'CONSUMED':
        return outcome.quotation;
      case 'NOT_FOUND':
        throw new NotFoundException('Logistics quotation not found');
      case 'EXPIRED':
        throw new GoneException('Logistics quotation has expired');
      case 'INVALID':
        throw new BadGatewayException(
          'Stored logistics quotation has an invalid expiry',
        );
      case 'ALREADY_CONSUMED':
        throw new ConflictException(
          'Logistics quotation has already been consumed',
        );
      case 'ORDER_ASSOCIATION_REQUIRED':
        throw new BadRequestException(
          'An order association is required to consume a logistics quotation',
        );
      case 'UNAVAILABLE':
        throw new ConflictException('Logistics quotation is unavailable');
    }
  }

  private async consumeWithClient(
    client: PoolClient,
    input: ConsumeLogisticsQuotationInput,
  ): Promise<ConsumptionOutcome> {
    const selected = await client.query<LogisticsQuotationRow>(
      `SELECT
         id,
         customer_id,
         order_id,
         provider_id,
         provider_configuration_id,
         seller_id,
         seller_location_id,
         origin_snapshot,
         destination_snapshot,
         packages_snapshot,
         requirements_snapshot,
         delivery_fee_minor,
         currency,
         service_type,
         provider_quotation_reference,
         provider_expiry_provided,
         created_at,
         expires_at,
         simulated,
         status,
         public_metadata
       FROM logistics_quotations
       WHERE id = $1
       FOR UPDATE`,
      [input.quotationId],
    );

    const row = selected.rows[0];
    if (!row || row.customer_id !== input.customerId) {
      return { kind: 'NOT_FOUND' };
    }

    if (row.status === 'CONSUMED') {
      return { kind: 'ALREADY_CONSUMED' };
    }
    if (row.status === 'EXPIRED') {
      return { kind: 'EXPIRED' };
    }
    if (row.status === 'INVALID') {
      return { kind: 'INVALID' };
    }
    if (row.status !== 'ACTIVE') {
      return { kind: 'UNAVAILABLE' };
    }
    if (row.order_id !== null && row.order_id !== input.orderId) {
      return { kind: 'NOT_FOUND' };
    }

    const createdAt = parseStoredTimestamp(row.created_at);
    const expiresAt = parseStoredTimestamp(row.expires_at);
    if (!createdAt || !expiresAt || expiresAt <= createdAt) {
      await client.query(
        `UPDATE logistics_quotations
         SET status = 'INVALID', updated_at = now()
         WHERE id = $1 AND status = 'ACTIVE'`,
        [input.quotationId],
      );
      return { kind: 'INVALID' };
    }
    if (expiresAt.getTime() <= Date.now()) {
      await client.query(
        `UPDATE logistics_quotations
         SET status = 'EXPIRED', updated_at = now()
         WHERE id = $1 AND status = 'ACTIVE'`,
        [input.quotationId],
      );
      return { kind: 'EXPIRED' };
    }
    if (!input.orderId) {
      return { kind: 'ORDER_ASSOCIATION_REQUIRED' };
    }

    const order = await client.query<{ id: string }>(
      `SELECT id
       FROM marketplace_orders
       WHERE id = $1 AND customer_id = $2
       FOR SHARE`,
      [input.orderId, input.customerId],
    );
    if (order.rows.length === 0) {
      return { kind: 'NOT_FOUND' };
    }

    const consumed = await client.query<{ consumed_at: Date | string }>(
      `UPDATE logistics_quotations
       SET status = 'CONSUMED',
           consumed_at = now(),
           consumed_by = $2,
           order_id = COALESCE(order_id, $3),
           updated_at = now()
       WHERE id = $1
         AND status = 'ACTIVE'
         AND expires_at > now()
       RETURNING consumed_at`,
      [input.quotationId, input.customerId, input.orderId],
    );
    const consumedAt = consumed.rows[0]
      ? parseStoredTimestamp(consumed.rows[0].consumed_at)
      : null;
    if (!consumedAt) {
      const expired = await client.query<{ id: string }>(
        `UPDATE logistics_quotations
         SET status = 'EXPIRED', updated_at = now()
         WHERE id = $1
           AND status = 'ACTIVE'
           AND expires_at <= now()
         RETURNING id`,
        [input.quotationId],
      );
      return expired.rows.length > 0
        ? { kind: 'EXPIRED' }
        : { kind: 'UNAVAILABLE' };
    }

    return {
      kind: 'CONSUMED',
      quotation: this.toConsumedQuotation(
        row,
        input,
        createdAt,
        expiresAt,
        consumedAt,
      ),
    };
  }

  private validateIssueInput(input: IssueLogisticsQuotationInput): void {
    if (
      !input ||
      !UUID_PATTERN.test(input.customerId) ||
      !UUID_PATTERN.test(input.providerId) ||
      !UUID_PATTERN.test(input.providerConfigurationId) ||
      (input.orderId != null && !UUID_PATTERN.test(input.orderId)) ||
      (input.sellerId != null && !UUID_PATTERN.test(input.sellerId)) ||
      (input.sellerLocationId != null &&
        !UUID_PATTERN.test(input.sellerLocationId)) ||
      ((input.sellerId == null) !==
        (input.sellerLocationId == null))
    ) {
      throw new BadRequestException(
        'Invalid logistics quotation ownership or provider identity',
      );
    }
  }

  private validateConsumptionInput(
    input: ConsumeLogisticsQuotationInput,
  ): void {
    if (
      !input ||
      !UUID_PATTERN.test(input.quotationId) ||
      !UUID_PATTERN.test(input.customerId) ||
      (input.orderId != null && !UUID_PATTERN.test(input.orderId))
    ) {
      throw new BadRequestException('Invalid logistics quotation reference');
    }
  }

  private toConsumedQuotation(
    row: LogisticsQuotationRow,
    input: ConsumeLogisticsQuotationInput,
    createdAt: Date,
    expiresAt: Date,
    consumedAt: Date,
  ): ConsumedLogisticsQuotation {
    const deliveryFeeMinor = Number(row.delivery_fee_minor);
    if (
      !Number.isSafeInteger(deliveryFeeMinor) ||
      deliveryFeeMinor < 0 ||
      (row.currency !== 'NGN' && row.currency !== 'USD')
    ) {
      throw new BadGatewayException(
        'Stored logistics quotation contains invalid payment data',
      );
    }

    return {
      quotationId: row.id,
      customerId: row.customer_id,
      orderId: input.orderId ?? row.order_id,
      providerId: row.provider_id,
      providerConfigurationId: row.provider_configuration_id,
      sellerId: row.seller_id,
      sellerLocationId: row.seller_location_id,
      origin: row.origin_snapshot,
      destination: row.destination_snapshot,
      packages: row.packages_snapshot,
      requirements: row.requirements_snapshot,
      deliveryFeeMinor,
      currency: row.currency,
      serviceType: row.service_type,
      providerQuotationReference: row.provider_quotation_reference,
      createdAt: createdAt.toISOString(),
      expiresAt: expiresAt.toISOString(),
      providerExpiryProvided: row.provider_expiry_provided,
      simulated: row.simulated,
      status: 'CONSUMED',
      consumedAt: consumedAt.toISOString(),
      consumedBy: input.customerId,
      metadata: toPublicQuotationMetadata(row.public_metadata),
    };
  }
}

export function toPublicQuotationMetadata(
  metadata: Record<string, unknown>,
): Record<string, unknown> {
  const safe: Record<string, unknown> = {};

  if (metadata.scenario === 'DETERMINISTIC_TEST_QUOTATION') {
    safe.scenario = metadata.scenario;
  }
  if (
    metadata.pricingDisclaimer ===
    'SIMULATED_TEST_VALUE_NOT_A_MARKET_PRICE'
  ) {
    safe.pricingDisclaimer = metadata.pricingDisclaimer;
  }

  return safe;
}

function parseStoredTimestamp(value: Date | string): Date | null {
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value : null;
  }
  if (!isValidLogisticsQuotationTimestamp(value)) {
    return null;
  }

  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

function jsonValuesEqual(left: unknown, right: unknown): boolean {
  const normalize = (value: unknown): unknown => {
    if (Array.isArray(value)) {
      return value.map(normalize);
    }
    if (value !== null && typeof value === 'object') {
      return Object.fromEntries(
        Object.entries(value)
          .sort(([leftKey], [rightKey]) => leftKey.localeCompare(rightKey))
          .map(([key, nested]) => [key, normalize(nested)]),
      );
    }
    return value;
  };
  return JSON.stringify(normalize(left)) === JSON.stringify(normalize(right));
}
