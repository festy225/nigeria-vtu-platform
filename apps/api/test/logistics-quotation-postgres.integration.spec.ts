import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import type { PoolClient } from 'pg';
import { DatabaseService } from '../src/infrastructure/database/database.service';
import {
  LogisticsQuotationLifecycleService,
  MAX_LOGISTICS_QUOTATION_TTL_MS,
} from '../src/modules/providers/routing/logistics-quotation-lifecycle.service';

const TEST_DATABASE_URL =
  process.env.LOGISTICS_QUOTATION_TEST_DATABASE_URL;
const describePostgres = TEST_DATABASE_URL ? describe : describe.skip;

describePostgres('Logistics quotation PostgreSQL integration', () => {
  let database: DatabaseService;
  let lifecycle: LogisticsQuotationLifecycleService;
  const customerId = randomUUID();
  const otherCustomerId = randomUUID();
  const providerId = randomUUID();
  const providerConfigurationId = randomUUID();
  const orderIds = [randomUUID(), randomUUID(), randomUUID()];
  const testRunId = randomUUID().replace(/-/g, '');
  const failFunctionName = `logistics_test_fail_${testRunId}`;
  const failTriggerName = `logistics_test_trigger_${testRunId}`;

  const quoteInput = (ownerId = customerId) => ({
    customerId: ownerId,
    providerId,
    providerConfigurationId,
    request: {
      origin: {
        addressLine1: '1 Integration Seller Road',
        city: 'Lagos',
        stateProvince: 'Lagos',
        localGovernmentArea: 'Ikeja',
        countryCode: 'NG',
      },
      destination: {
        addressLine1: '2 Integration Customer Road',
        city: 'Abuja',
        stateProvince: 'FCT',
        localGovernmentArea: 'Municipal Area Council',
        countryCode: 'NG',
      },
      packages: [{ quantity: 1, weightKg: 1.5 }],
      currency: 'NGN' as const,
      requirements: { serviceType: 'INTEGRATION_TEST' },
    },
    quotation: {
      providerIdentifier: 'integration-provider',
      quotationReference: `integration-${randomUUID()}`,
      deliveryFeeMinor: 125_500,
      currency: 'NGN' as const,
      estimatedDeliveryDurationMinutes: null,
      estimatedDeliveryDate: null,
      serviceType: 'INTEGRATION_TEST',
      expiry: { status: 'NOT_PROVIDED' as const },
      simulated: false,
      metadata: {},
    },
  });

  const createQuote = async (ownerId = customerId) =>
    lifecycle.issueQuotation(quoteInput(ownerId));

  beforeAll(async () => {
    if (!TEST_DATABASE_URL) {
      throw new Error('LOGISTICS_QUOTATION_TEST_DATABASE_URL is required');
    }

    const databaseUrl = new URL(TEST_DATABASE_URL);
    if (
      !['127.0.0.1', 'localhost', '::1'].includes(databaseUrl.hostname) ||
      databaseUrl.pathname !== '/chimzo_logistics_test' ||
      databaseUrl.username !== 'chimzo_test'
    ) {
      throw new Error(
        'PostgreSQL integration tests require the loopback chimzo_test role and isolated chimzo_logistics_test database',
      );
    }

    const config = {
      get: (name: string) =>
        name === 'DATABASE_URL' ? TEST_DATABASE_URL : undefined,
    } as unknown as ConfigService;
    database = new DatabaseService(config);
    lifecycle = new LogisticsQuotationLifecycleService(database);

    const identity = await database.query<{
      database_name: string;
      version: string;
    }>('SELECT current_database() AS database_name, version()');
    expect(identity.rows[0]?.database_name).toBe('chimzo_logistics_test');
    expect(identity.rows[0]?.version).toMatch(/^PostgreSQL 15\./);

    const migration = await database.query<{ version: string }>(
      `SELECT version
       FROM schema_migrations
       WHERE version = ANY($1::varchar[])`,
      [
        [
          '0066_logistics_quotation_lifecycle.sql',
          '0067_logistics_quotation_order_integrity.sql',
        ],
      ],
    );
    expect(migration.rows).toHaveLength(2);

    await database.query(
      `INSERT INTO users (id, email, status)
       VALUES
         ($1, $2, 'ACTIVE'),
         ($3, $4, 'ACTIVE')`,
      [
        customerId,
        `${customerId}@logistics-test.invalid`,
        otherCustomerId,
        `${otherCustomerId}@logistics-test.invalid`,
      ],
    );
    await database.query(
      `INSERT INTO api_providers (id, name, capabilities)
       VALUES ($1, $2, '{"logistics": true}'::jsonb)`,
      [providerId, `Integration Logistics ${testRunId}`],
    );
    await database.query(
      `INSERT INTO provider_configurations (id, provider_id, secret_ref)
       VALUES ($1, $2, 'test-only://unused')`,
      [providerConfigurationId, providerId],
    );
    await database.query(
      `INSERT INTO marketplace_orders
         (id, customer_id, currency, subtotal_minor, total_minor)
       VALUES
         ($1, $2, 'NGN', 1000, 1000),
         ($3, $2, 'NGN', 1000, 1000),
         ($4, $5, 'NGN', 1000, 1000)`,
      [orderIds[0], customerId, orderIds[1], orderIds[2], otherCustomerId],
    );
  });

  afterAll(async () => {
    if (!database) {
      return;
    }

    try {
      await database.query(
        `DROP TRIGGER IF EXISTS "${failTriggerName}" ON logistics_quotations`,
      );
      await database.query(`DROP FUNCTION IF EXISTS "${failFunctionName}"()`);
      await database.query(
        'DELETE FROM logistics_quotations WHERE customer_id = ANY($1::uuid[])',
        [[customerId, otherCustomerId]],
      );
      await database.query(
        'DELETE FROM marketplace_orders WHERE id = ANY($1::uuid[])',
        [orderIds],
      );
      await database.query(
        'DELETE FROM provider_configurations WHERE id = $1',
        [providerConfigurationId],
      );
      await database.query('DELETE FROM api_providers WHERE id = $1', [
        providerId,
      ]);
      await database.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [
        [customerId, otherCustomerId],
      ]);
    } finally {
      await database.onModuleDestroy();
    }
  });

  it('persists and retrieves a server-generated owner-scoped quotation', async () => {
    const issued = await createQuote();
    const retrieved = await lifecycle.getQuotation({
      quotationId: issued.quotationId,
      customerId,
    });

    expect(issued.quotationId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(Date.parse(issued.expiresAt) - Date.parse(issued.createdAt)).toBeLessThanOrEqual(
      MAX_LOGISTICS_QUOTATION_TTL_MS,
    );
    expect(retrieved).toMatchObject({
      quotationId: issued.quotationId,
      providerName: `Integration Logistics ${testRunId}`,
      deliveryFeeMinor: 125_500,
      currency: 'NGN',
      status: 'ACTIVE',
    });
    await expect(
      lifecycle.getQuotation({
        quotationId: issued.quotationId,
        customerId: otherCustomerId,
      }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('rejects database states inconsistent with consumed lifecycle fields', async () => {
    const issued = await createQuote();

    const stateCases = [
      { status: 'CONSUMED', orderId: orderIds[0], consumedAt: new Date(), consumedBy: customerId, valid: true },
      { status: 'CONSUMED', orderId: orderIds[0], consumedAt: null, consumedBy: customerId, valid: false },
      { status: 'CONSUMED', orderId: orderIds[0], consumedAt: new Date(), consumedBy: null, valid: false },
      { status: 'CONSUMED', orderId: orderIds[0], consumedAt: null, consumedBy: null, valid: false },
      { status: 'ACTIVE', orderId: null, consumedAt: null, consumedBy: null, valid: true },
      { status: 'ACTIVE', orderId: null, consumedAt: new Date(), consumedBy: null, valid: false },
      { status: 'ACTIVE', orderId: null, consumedAt: null, consumedBy: customerId, valid: false },
      { status: 'ACTIVE', orderId: null, consumedAt: new Date(), consumedBy: customerId, valid: false },
    ] as const;

    await database.withTransaction(async (client) => {
      for (const [index, state] of stateCases.entries()) {
        const savepoint = `logistics_state_${index}`;
        await client.query(`SAVEPOINT ${savepoint}`);
        let accepted = true;
        try {
          await client.query(
            `UPDATE logistics_quotations
             SET status = $2, consumed_at = $3, consumed_by = $4, order_id = $5
             WHERE id = $1`,
            [
              issued.quotationId,
              state.status,
              state.consumedAt,
              state.consumedBy,
              state.orderId,
            ],
          );
        } catch (error) {
          if (
            !error ||
            typeof error !== 'object' ||
            !('code' in error) ||
            error.code !== '23514'
          ) {
            throw error;
          }
          accepted = false;
        }
        await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
        await client.query(`RELEASE SAVEPOINT ${savepoint}`);
        expect(accepted).toBe(state.valid);
      }
    });

    const persisted = await database.query<{
      status: string;
      consumed_at: Date | null;
      consumed_by: string | null;
    }>(
      `SELECT status, consumed_at, consumed_by
       FROM logistics_quotations
       WHERE id = $1`,
      [issued.quotationId],
    );
    expect(persisted.rows[0]).toMatchObject({
      status: 'ACTIVE',
      consumed_at: null,
      consumed_by: null,
    });
  });

  it('rejects mismatched order owners and consumed quotes without an order at the database layer', async () => {
    const issued = await createQuote();

    await expect(
      database.query(
        `UPDATE logistics_quotations
         SET order_id = $2
         WHERE id = $1`,
        [issued.quotationId, orderIds[2]],
      ),
    ).rejects.toHaveProperty('code', '23503');

    await expect(
      database.query(
        `UPDATE logistics_quotations
         SET status = 'CONSUMED',
             consumed_at = now(),
             consumed_by = $2
         WHERE id = $1`,
        [issued.quotationId, customerId],
      ),
    ).rejects.toHaveProperty('code', '23514');

    const persisted = await database.query<{
      status: string;
      order_id: string | null;
      consumed_at: Date | null;
      consumed_by: string | null;
    }>(
      `SELECT status, order_id, consumed_at, consumed_by
       FROM logistics_quotations
       WHERE id = $1`,
      [issued.quotationId],
    );
    expect(persisted.rows[0]).toMatchObject({
      status: 'ACTIVE',
      order_id: null,
      consumed_at: null,
      consumed_by: null,
    });
  });

  it('rejects cross-customer order association without consuming the quote', async () => {
    const issued = await createQuote();

    await expect(
      lifecycle.consumeQuotation({
        quotationId: issued.quotationId,
        customerId,
        orderId: orderIds[2],
      }),
    ).rejects.toMatchObject({ status: 404 });

    const persisted = await database.query<{
      status: string;
      order_id: string | null;
      consumed_at: Date | null;
    }>(
      `SELECT status, order_id, consumed_at
       FROM logistics_quotations
       WHERE id = $1`,
      [issued.quotationId],
    );
    expect(persisted.rows[0]).toMatchObject({
      status: 'ACTIVE',
      order_id: null,
      consumed_at: null,
    });
  });

  it('marks and rejects quotations that have expired in PostgreSQL', async () => {
    const issued = await createQuote();
    await database.query(
      `UPDATE logistics_quotations
       SET created_at = now() - interval '2 minutes',
           expires_at = now() - interval '1 second'
       WHERE id = $1`,
      [issued.quotationId],
    );

    await expect(
      lifecycle.consumeQuotation({
        quotationId: issued.quotationId,
        customerId,
        orderId: orderIds[0],
      }),
    ).rejects.toMatchObject({ status: 410 });

    const persisted = await database.query<{ status: string }>(
      'SELECT status FROM logistics_quotations WHERE id = $1',
      [issued.quotationId],
    );
    expect(persisted.rows[0]?.status).toBe('EXPIRED');
  });

  it('rolls back a failed order association and quote consumption', async () => {
    const issued = await createQuote();
    const failingOrderId = orderIds[1];

    await database.query(`
      CREATE FUNCTION "${failFunctionName}"()
      RETURNS trigger
      LANGUAGE plpgsql
      AS $function$
      BEGIN
        RAISE EXCEPTION 'intentional integration-test failure'
          USING ERRCODE = 'P0001';
      END
      $function$
    `);
    await database.query(`
      CREATE TRIGGER "${failTriggerName}"
      BEFORE UPDATE OF status ON logistics_quotations
      FOR EACH ROW
      WHEN (
        NEW.status = 'CONSUMED'
        AND NEW.order_id = '${failingOrderId}'::uuid
      )
      EXECUTE FUNCTION "${failFunctionName}"()
    `);

    try {
      await expect(
        lifecycle.consumeQuotation({
          quotationId: issued.quotationId,
          customerId,
          orderId: failingOrderId,
        }),
      ).rejects.toHaveProperty('code', 'P0001');
    } finally {
      await database.query(
        `DROP TRIGGER IF EXISTS "${failTriggerName}" ON logistics_quotations`,
      );
      await database.query(`DROP FUNCTION IF EXISTS "${failFunctionName}"()`);
    }

    const persisted = await database.query<{
      status: string;
      order_id: string | null;
      consumed_at: Date | null;
      consumed_by: string | null;
    }>(
      `SELECT status, order_id, consumed_at, consumed_by
       FROM logistics_quotations
       WHERE id = $1`,
      [issued.quotationId],
    );
    expect(persisted.rows[0]).toMatchObject({
      status: 'ACTIVE',
      order_id: null,
      consumed_at: null,
      consumed_by: null,
    });
  });

  it('allows only one concurrent quote consumption and order attachment', async () => {
    const issued = await createQuote();
    const backendPids = new Set<number>();
    const originalTransaction = database.withTransaction.bind(database);
    const trackingDatabase = {
      withTransaction: <T>(
        work: (client: PoolClient) => Promise<T>,
      ): Promise<T> =>
        originalTransaction(async (client) => {
          const pid = await client.query<{ pid: number }>(
            'SELECT pg_backend_pid()::int AS pid',
          );
          backendPids.add(pid.rows[0].pid);
          await client.query('SELECT pg_sleep(0.15)');
          return work(client);
        }),
    } as unknown as DatabaseService;
    const concurrentLifecycle = new LogisticsQuotationLifecycleService(
      trackingDatabase,
    );

    const attempts = await Promise.allSettled([
      concurrentLifecycle.consumeQuotation({
        quotationId: issued.quotationId,
        customerId,
        orderId: orderIds[0],
      }),
      concurrentLifecycle.consumeQuotation({
        quotationId: issued.quotationId,
        customerId,
        orderId: orderIds[1],
      }),
    ]);

    expect(backendPids.size).toBe(2);
    expect(attempts.filter((attempt) => attempt.status === 'fulfilled')).toHaveLength(1);
    const rejected = attempts.find(
      (attempt): attempt is PromiseRejectedResult =>
        attempt.status === 'rejected',
    );
    expect(rejected).toBeDefined();
    expect(rejected?.reason).toMatchObject({ status: 409 });

    const persisted = await database.query<{
      status: string;
      order_id: string | null;
      consumed_at: Date | null;
      consumed_by: string | null;
    }>(
      `SELECT status, order_id, consumed_at, consumed_by
       FROM logistics_quotations
       WHERE id = $1`,
      [issued.quotationId],
    );
    expect(persisted.rows[0]?.status).toBe('CONSUMED');
    expect([orderIds[0], orderIds[1]]).toContain(
      persisted.rows[0]?.order_id,
    );
    expect(persisted.rows[0]?.consumed_at).toBeInstanceOf(Date);
    expect(persisted.rows[0]?.consumed_by).toBe(customerId);
  });
});
