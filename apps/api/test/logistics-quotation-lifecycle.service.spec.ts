import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  GoneException,
  NotFoundException,
} from '@nestjs/common';
import type { PoolClient } from 'pg';
import type { LogisticsDeliveryQuotation } from '../src/modules/providers/interfaces/logistics-provider.interface';
import {
  MAX_LOGISTICS_QUOTATION_TTL_MS,
  LogisticsQuotationLifecycleService,
} from '../src/modules/providers/routing/logistics-quotation-lifecycle.service';

const CUSTOMER_ID = '00000000-0000-4000-8000-000000000001';
const OTHER_CUSTOMER_ID = '00000000-0000-4000-8000-000000000003';
const PROVIDER_ID = '00000000-0000-4000-8000-000000000004';
const CONFIGURATION_ID = '00000000-0000-4000-8000-000000000005';
const QUOTATION_ID = '00000000-0000-4000-8000-000000000002';
const ORDER_ID = '00000000-0000-4000-8000-000000000006';
const OTHER_ORDER_ID = '00000000-0000-4000-8000-000000000007';

describe('LogisticsQuotationLifecycleService', () => {
  const client = {
    query: jest.fn<
      Promise<{ rows: Record<string, unknown>[] }>,
      [string, unknown[]?]
    >(),
  };
  const database = {
    query: jest.fn((sql: string, values?: unknown[]) =>
      client.query(sql, values),
    ),
    withTransaction: jest.fn(
      (work: (transactionClient: PoolClient) => Promise<unknown>) =>
        Promise.resolve(work(client as unknown as PoolClient)),
    ),
  };
  const lifecycle = new LogisticsQuotationLifecycleService(
    database as never,
  );
  const now = new Date('2026-12-08T12:00:00.000Z');
  let insertedExpiry: unknown;

  const quotation = (
    overrides: Partial<LogisticsDeliveryQuotation> = {},
  ): LogisticsDeliveryQuotation => ({
    providerIdentifier: PROVIDER_ID,
    quotationReference: 'provider-reference',
    deliveryFeeMinor: 2500,
    currency: 'NGN',
    estimatedDeliveryDurationMinutes: null,
    estimatedDeliveryDate: null,
    serviceType: 'EXPRESS',
    expiry: { status: 'NOT_PROVIDED' },
    simulated: false,
    metadata: {},
    ...overrides,
  });

  const issueInput = (
    value: LogisticsDeliveryQuotation = quotation(),
  ) => ({
    customerId: CUSTOMER_ID,
    providerId: PROVIDER_ID,
    providerConfigurationId: CONFIGURATION_ID,
    request: {
      origin: {
        addressLine1: 'Seller Street',
        city: 'Lagos',
        countryCode: 'NG',
      },
      destination: {
        addressLine1: 'Customer Street',
        city: 'Abuja',
        countryCode: 'NG',
      },
      packages: [{ quantity: 1 }],
      currency: 'NGN' as const,
      requirements: { serviceType: 'EXPRESS' },
    },
    quotation: value,
  });

  const storedRow = (overrides: Record<string, unknown> = {}) => ({
    id: QUOTATION_ID,
    customer_id: CUSTOMER_ID,
    order_id: null,
    provider_id: PROVIDER_ID,
    provider_configuration_id: CONFIGURATION_ID,
    origin_snapshot: { addressLine1: 'Seller Street', city: 'Lagos', countryCode: 'NG' },
    destination_snapshot: { addressLine1: 'Customer Street', city: 'Abuja', countryCode: 'NG' },
    packages_snapshot: [{ quantity: 1 }],
    requirements_snapshot: { serviceType: 'EXPRESS' },
    delivery_fee_minor: '2500',
    currency: 'NGN',
    service_type: 'EXPRESS',
    provider_quotation_reference: 'provider-reference',
    provider_expiry_provided: false,
    created_at: now,
    expires_at: new Date(now.getTime() + MAX_LOGISTICS_QUOTATION_TTL_MS),
    simulated: false,
    status: 'ACTIVE',
    public_metadata: {},
    ...overrides,
  });

  const mockConsumptionQueries = (
    row: ReturnType<typeof storedRow>,
    options: { ownedOrder?: boolean; consumedAt?: Date | null } = {},
  ): void => {
    client.query.mockImplementation((sql: string, values?: unknown[]) => {
      if (sql.includes('FROM logistics_quotations')) {
        return Promise.resolve({ rows: [row] });
      }
      if (sql.includes('FROM marketplace_orders')) {
        return Promise.resolve({
          rows: options.ownedOrder ? [{ id: values?.[0] }] : [],
        });
      }
      if (sql.includes("SET status = 'CONSUMED'")) {
        return Promise.resolve({
          rows: options.consumedAt ? [{ consumed_at: options.consumedAt }] : [],
        });
      }
      return Promise.resolve({ rows: [] });
    });
  };

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(now);
    jest.clearAllMocks();
    insertedExpiry = undefined;
    database.withTransaction.mockImplementation((work) =>
      Promise.resolve(work(client as unknown as PoolClient)),
    );
    client.query.mockImplementation(
      (sql: string, values?: unknown[]) => {
        if (sql.startsWith('INSERT INTO logistics_quotations')) {
          insertedExpiry = values?.[17];
          return Promise.resolve({ rows: [{ id: values?.[0] }] });
        }
        return Promise.resolve({ rows: [] });
      },
    );
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('assigns a bounded server expiry when the provider supplies none', async () => {
    const issued = await lifecycle.issueQuotation(issueInput());

    expect(issued.quotationId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(issued).toMatchObject({
      createdAt: now.toISOString(),
      expiresAt: new Date(
        now.getTime() + MAX_LOGISTICS_QUOTATION_TTL_MS,
      ).toISOString(),
      providerExpiryProvided: false,
    });
    expect(insertedExpiry).toEqual(
      new Date(now.getTime() + MAX_LOGISTICS_QUOTATION_TTL_MS),
    );
  });

  it('caps provider expiry at the server-controlled maximum', async () => {
    const input = issueInput(
      quotation({
        expiry: {
          status: 'EXPIRES_AT',
          expiresAt: new Date(
            now.getTime() + MAX_LOGISTICS_QUOTATION_TTL_MS * 2,
          ).toISOString(),
        },
      }),
    );

    const issued = await lifecycle.issueQuotation(input);

    expect(issued.providerExpiryProvided).toBe(true);
    expect(issued.expiresAt).toBe(
      new Date(now.getTime() + MAX_LOGISTICS_QUOTATION_TTL_MS).toISOString(),
    );
  });

  it('rejects invalid provider expiry timestamps', async () => {
    await expect(
      lifecycle.issueQuotation(
        issueInput(
          quotation({
            expiry: { status: 'EXPIRES_AT', expiresAt: 'not-a-timestamp' },
          }),
        ),
      ),
    ).rejects.toBeInstanceOf(BadGatewayException);

    expect(client.query).not.toHaveBeenCalled();
  });

  it('rejects malformed expiry stored in the database on consumption', async () => {
    client.query.mockImplementation((sql: string) =>
      Promise.resolve(
        sql.includes('FROM logistics_quotations')
          ? { rows: [storedRow({ expires_at: 'malformed' })] }
          : { rows: [] },
      ),
    );

    await expect(
      lifecycle.consumeQuotation({
        quotationId: QUOTATION_ID,
        customerId: CUSTOMER_ID,
      }),
    ).rejects.toBeInstanceOf(BadGatewayException);
    expect(client.query).toHaveBeenCalledWith(
      expect.stringContaining("SET status = 'INVALID'"),
      [QUOTATION_ID],
    );
  });

  it('marks and rejects an expired quote when consumed', async () => {
    client.query.mockImplementation((sql: string) =>
      Promise.resolve(
        sql.includes('FROM logistics_quotations')
          ? {
              rows: [
                storedRow({
                  created_at: new Date(now.getTime() - 60 * 1000),
                  expires_at: new Date(now.getTime() - 1),
                }),
              ],
            }
          : { rows: [] },
      ),
    );

    await expect(
      lifecycle.consumeQuotation({
        quotationId: QUOTATION_ID,
        customerId: CUSTOMER_ID,
      }),
    ).rejects.toBeInstanceOf(GoneException);
    expect(client.query).toHaveBeenCalledWith(
      expect.stringContaining("SET status = 'EXPIRED'"),
      [QUOTATION_ID],
    );
  });

  it('retrieves a quote only for its owner and returns a public projection', async () => {
    client.query.mockResolvedValue({
      rows: [
        {
          id: QUOTATION_ID,
          order_id: ORDER_ID,
          provider_name: 'Test carrier',
          delivery_fee_minor: '2500',
          currency: 'NGN',
          service_type: 'EXPRESS',
          created_at: now,
          expires_at: new Date(now.getTime() + 60_000),
          simulated: false,
          status: 'ACTIVE',
          public_metadata: {
            scenario: 'DETERMINISTIC_TEST_QUOTATION',
            secret: 'must-not-be-returned',
          },
          provider_quotation_reference: 'must-not-be-returned',
        },
      ],
    });

    const retrieved = await lifecycle.getQuotation({
      quotationId: QUOTATION_ID,
      customerId: CUSTOMER_ID,
    });

    expect(client.query).toHaveBeenCalledWith(
      expect.stringContaining('WHERE q.id = $1 AND q.customer_id = $2'),
      [QUOTATION_ID, CUSTOMER_ID],
    );
    expect(retrieved).toMatchObject({
      quotationId: QUOTATION_ID,
      providerName: 'Test carrier',
      deliveryFeeMinor: 2500,
      currency: 'NGN',
    });
    expect(JSON.stringify(retrieved)).not.toContain('must-not-be-returned');
  });

  it('does not disclose a quote when the authenticated customer is not its owner', async () => {
    client.query.mockResolvedValue({ rows: [] });

    await expect(
      lifecycle.getQuotation({
        quotationId: QUOTATION_ID,
        customerId: CUSTOMER_ID,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('does not disclose a quotation owned by another customer', async () => {
    client.query.mockImplementation((sql: string) =>
      Promise.resolve(
        sql.includes('FROM logistics_quotations')
          ? { rows: [storedRow({ customer_id: OTHER_CUSTOMER_ID })] }
          : { rows: [] },
      ),
    );

    await expect(
      lifecycle.consumeQuotation({
        quotationId: QUOTATION_ID,
        customerId: CUSTOMER_ID,
        orderId: ORDER_ID,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(client.query).toHaveBeenCalledTimes(1);
    expect(client.query).not.toHaveBeenCalledWith(
      expect.stringContaining('FROM marketplace_orders'),
      expect.anything(),
    );
  });

  it("associates an unbound quotation with its owner's order on consumption", async () => {
    mockConsumptionQueries(storedRow(), {
      ownedOrder: true,
      consumedAt: now,
    });

    const consumed = await lifecycle.consumeQuotation({
      quotationId: QUOTATION_ID,
      customerId: CUSTOMER_ID,
      orderId: ORDER_ID,
    });

    expect(consumed.orderId).toBe(ORDER_ID);
    expect(client.query).toHaveBeenCalledWith(
      expect.stringContaining(
        'WHERE id = $1 AND customer_id = $2',
      ),
      [ORDER_ID, CUSTOMER_ID],
    );
    expect(client.query).toHaveBeenCalledWith(
      expect.stringContaining("SET status = 'CONSUMED'"),
      [QUOTATION_ID, CUSTOMER_ID, ORDER_ID],
    );
  });

  it('does not consume an active unbound quotation without an order', async () => {
    mockConsumptionQueries(storedRow());

    await expect(
      lifecycle.consumeQuotation({
        quotationId: QUOTATION_ID,
        customerId: CUSTOMER_ID,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(client.query).not.toHaveBeenCalledWith(
      expect.stringContaining("SET status = 'CONSUMED'"),
      expect.anything(),
    );
    expect(client.query).not.toHaveBeenCalledWith(
      expect.stringContaining('FROM marketplace_orders'),
      expect.anything(),
    );
  });

  it("rejects association with another customer's order", async () => {
    mockConsumptionQueries(storedRow(), { ownedOrder: false });

    await expect(
      lifecycle.consumeQuotation({
        quotationId: QUOTATION_ID,
        customerId: CUSTOMER_ID,
        orderId: OTHER_ORDER_ID,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(client.query).not.toHaveBeenCalledWith(
      expect.stringContaining("SET status = 'CONSUMED'"),
      expect.anything(),
    );
  });

  it('does not replace an existing order association', async () => {
    mockConsumptionQueries(
      storedRow({ order_id: ORDER_ID }),
      { ownedOrder: true, consumedAt: now },
    );

    await expect(
      lifecycle.consumeQuotation({
        quotationId: QUOTATION_ID,
        customerId: CUSTOMER_ID,
        orderId: OTHER_ORDER_ID,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(client.query).not.toHaveBeenCalledWith(
      expect.stringContaining('FROM marketplace_orders'),
      expect.anything(),
    );
    expect(client.query).not.toHaveBeenCalledWith(
      expect.stringContaining("SET status = 'CONSUMED'"),
      expect.anything(),
    );
  });

  it('revalidates ownership of an existing order association', async () => {
    mockConsumptionQueries(
      storedRow({ order_id: ORDER_ID }),
      { ownedOrder: false },
    );

    await expect(
      lifecycle.consumeQuotation({
        quotationId: QUOTATION_ID,
        customerId: CUSTOMER_ID,
        orderId: ORDER_ID,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(client.query).not.toHaveBeenCalledWith(
      expect.stringContaining("SET status = 'CONSUMED'"),
      expect.anything(),
    );
  });

  it('rejects order association for an expired quotation', async () => {
    mockConsumptionQueries(
      storedRow({
        created_at: new Date(now.getTime() - 60 * 1000),
        expires_at: new Date(now.getTime() - 1),
      }),
      { ownedOrder: true },
    );

    await expect(
      lifecycle.consumeQuotation({
        quotationId: QUOTATION_ID,
        customerId: CUSTOMER_ID,
        orderId: ORDER_ID,
      }),
    ).rejects.toBeInstanceOf(GoneException);
    expect(client.query).not.toHaveBeenCalledWith(
      expect.stringContaining('FROM marketplace_orders'),
      expect.anything(),
    );
  });

  it('rejects order association for an already consumed quotation', async () => {
    mockConsumptionQueries(
      storedRow({
        status: 'CONSUMED',
        consumed_at: now,
        consumed_by: CUSTOMER_ID,
      }),
      { ownedOrder: true },
    );

    await expect(
      lifecycle.consumeQuotation({
        quotationId: QUOTATION_ID,
        customerId: CUSTOMER_ID,
        orderId: ORDER_ID,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(client.query).not.toHaveBeenCalledWith(
      expect.stringContaining('FROM marketplace_orders'),
      expect.anything(),
    );
  });

  it('rejects order association for a cancelled quotation', async () => {
    mockConsumptionQueries(storedRow({ status: 'CANCELLED' }), {
      ownedOrder: true,
    });

    await expect(
      lifecycle.consumeQuotation({
        quotationId: QUOTATION_ID,
        customerId: CUSTOMER_ID,
        orderId: ORDER_ID,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(client.query).not.toHaveBeenCalledWith(
      expect.stringContaining('FROM marketplace_orders'),
      expect.anything(),
    );
  });

  it('serializes competing order attachments in the transaction mock', async () => {
    let rowState: Record<string, unknown> = storedRow();
    let transactionTail = Promise.resolve();
    client.query.mockImplementation((sql: string, values?: unknown[]) => {
      if (sql.includes('FROM logistics_quotations')) {
        return Promise.resolve({ rows: [{ ...rowState }] });
      }
      if (sql.includes('FROM marketplace_orders')) {
        return Promise.resolve({ rows: [{ id: values?.[0] }] });
      }
      if (sql.includes("SET status = 'CONSUMED'")) {
        if (rowState.status !== 'ACTIVE') {
          return Promise.resolve({ rows: [] });
        }
        rowState = {
          ...rowState,
          status: 'CONSUMED',
          order_id: rowState.order_id ?? values?.[2],
          consumed_at: now,
          consumed_by: values?.[1],
        };
        return Promise.resolve({ rows: [{ consumed_at: now }] });
      }
      return Promise.resolve({ rows: [] });
    });
    database.withTransaction.mockImplementation((work) => {
      const transaction = transactionTail.then(() =>
        work(client as unknown as PoolClient),
      );
      transactionTail = transaction.then(
        () => undefined,
        () => undefined,
      );
      return transaction;
    });

    const results = await Promise.allSettled([
      lifecycle.consumeQuotation({
        quotationId: QUOTATION_ID,
        customerId: CUSTOMER_ID,
        orderId: ORDER_ID,
      }),
      lifecycle.consumeQuotation({
        quotationId: QUOTATION_ID,
        customerId: CUSTOMER_ID,
        orderId: OTHER_ORDER_ID,
      }),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(
      1,
    );
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(
      1,
    );
    expect(rowState).toMatchObject({
      status: 'CONSUMED',
      consumed_at: now,
      consumed_by: CUSTOMER_ID,
    });
    expect([ORDER_ID, OTHER_ORDER_ID]).toContain(rowState.order_id);
    expect(client.query).toHaveBeenCalledWith(
      expect.stringContaining('FOR UPDATE'),
      [QUOTATION_ID],
    );
  });

  it('rejects duplicate consumption of a single-use quotation', async () => {
    client.query.mockResolvedValueOnce({
      rows: [storedRow({ status: 'CONSUMED' })],
    });

    await expect(
      lifecycle.consumeQuotation({
        quotationId: QUOTATION_ID,
        customerId: CUSTOMER_ID,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('uses stored payment and provider data instead of client-supplied values', async () => {
    client.query.mockImplementation((sql: string) =>
      Promise.resolve(
        sql.includes('FROM logistics_quotations')
          ? { rows: [storedRow()] }
          : sql.includes('FROM marketplace_orders')
            ? { rows: [{ id: ORDER_ID }] }
          : sql.includes("SET status = 'CONSUMED'")
            ? { rows: [{ consumed_at: now }] }
            : { rows: [] },
      ),
    );
    const untrustedInput = {
      quotationId: QUOTATION_ID,
      customerId: CUSTOMER_ID,
      orderId: ORDER_ID,
      deliveryFeeMinor: 1,
      providerId: OTHER_CUSTOMER_ID,
      currency: 'USD',
      expiresAt: new Date(now.getTime() + 60 * 60 * 1000).toISOString(),
    };

    const consumed = await lifecycle.consumeQuotation(untrustedInput);

    expect(consumed).toMatchObject({
      providerId: PROVIDER_ID,
      providerConfigurationId: CONFIGURATION_ID,
      orderId: ORDER_ID,
      deliveryFeeMinor: 2500,
      currency: 'NGN',
      providerQuotationReference: 'provider-reference',
      expiresAt: new Date(
        now.getTime() + MAX_LOGISTICS_QUOTATION_TTL_MS,
      ).toISOString(),
    });
  });

  it('rejects invalid quotation ownership identifiers', async () => {
    await expect(
      lifecycle.issueQuotation({
        ...issueInput(),
        customerId: 'not-a-uuid',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
