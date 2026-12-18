import 'reflect-metadata';
import {
  INestApplication,
  Module,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD, NestFactory } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import type { Server } from 'node:http';
import { JwtAuthGuard } from '../src/common/auth/jwt-auth.guard';
import { RolesGuard } from '../src/common/auth/roles.guard';
import { LogisticsQuotationController } from '../src/modules/providers/routing/logistics-quotation.controller';
import { LogisticsQuotationLifecycleService } from '../src/modules/providers/routing/logistics-quotation-lifecycle.service';
import { LogisticsProviderRouterService } from '../src/modules/providers/routing/logistics-provider-router.service';

const JWT_SECRET = 'test-only-logistics-controller-secret';
const CUSTOMER_ID = '00000000-0000-4000-8000-000000000001';
const OTHER_CUSTOMER_ID = '00000000-0000-4000-8000-000000000002';
const QUOTATION_ID = '00000000-0000-4000-8000-000000000003';
const ORDER_ID = '00000000-0000-4000-8000-000000000004';

const router = {
  getDeliveryQuotations: jest.fn(),
};

const lifecycle = {
  getQuotation: jest.fn(),
};

@Module({
  imports: [JwtModule.register({ secret: JWT_SECRET })],
  controllers: [LogisticsQuotationController],
  providers: [
    { provide: LogisticsProviderRouterService, useValue: router },
    { provide: LogisticsQuotationLifecycleService, useValue: lifecycle },
    {
      provide: ConfigService,
      useValue: { getOrThrow: () => JWT_SECRET },
    },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
class LogisticsQuotationApiTestModule {}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

async function responseJson(response: Response): Promise<Record<string, unknown>> {
  const parsed: unknown = JSON.parse(await response.text());
  if (!isRecord(parsed)) {
    throw new Error('Expected the quotation API to return a JSON object');
  }
  return parsed;
}

describe('LogisticsQuotationController authenticated API', () => {
  let app: INestApplication;
  let baseUrl: string;
  let jwt: JwtService;
  let customerToken: string;
  let adminToken: string;

  const quotationRequest = () => ({
    origin: {
      addressLine1: '1 Seller Street',
      city: 'Lagos',
      stateProvince: 'Lagos',
      localGovernmentArea: 'Ikeja',
      countryCode: 'NG',
    },
    destination: {
      addressLine1: '2 Customer Street',
      city: 'Abuja',
      stateProvince: 'FCT',
      localGovernmentArea: 'Municipal Area Council',
      countryCode: 'NG',
    },
    packages: [{ quantity: 1, weightKg: 1.5 }],
    currency: 'NGN',
    requirements: { serviceType: 'EXPRESS' },
  });

  beforeAll(async () => {
    app = await NestFactory.create(LogisticsQuotationApiTestModule, {
      logger: false,
    });
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.listen(0, '127.0.0.1');
    const server = app.getHttpServer() as Server;
    const address = server.address();
    if (address === null || typeof address === 'string') {
      throw new Error('Expected the API test server to bind to a TCP port');
    }
    baseUrl = `http://127.0.0.1:${address.port}/api/v1/marketplace/logistics/quotations`;
    jwt = app.get(JwtService);
    customerToken = await jwt.signAsync({
      sub: CUSTOMER_ID,
      roles: ['CUSTOMER'],
    });
    adminToken = await jwt.signAsync({
      sub: OTHER_CUSTOMER_ID,
      roles: ['ADMIN'],
    });
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects unauthenticated quotation requests and retrieval', async () => {
    const responses = await Promise.all([
      fetch(baseUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(quotationRequest()),
      }),
      fetch(`${baseUrl}/${QUOTATION_ID}`),
    ]);

    expect(responses.map((response) => response.status)).toEqual([401, 401]);
    expect(router.getDeliveryQuotations).not.toHaveBeenCalled();
    expect(lifecycle.getQuotation).not.toHaveBeenCalled();
  });

  it('accepts only authenticated customers and derives quote ownership from the JWT principal', async () => {
    router.getDeliveryQuotations.mockResolvedValue({
      quotations: [
        {
          quotationId: QUOTATION_ID,
          providerId: OTHER_CUSTOMER_ID,
          providerConfigurationId: ORDER_ID,
          providerName: 'Carrier',
          receivedAt: '2026-12-08T12:00:00.000Z',
          createdAt: '2026-12-08T12:00:00.000Z',
          expiresAt: '2026-12-08T12:05:00.000Z',
          providerExpiryProvided: false,
          quotation: {
            providerIdentifier: OTHER_CUSTOMER_ID,
            deliveryFeeMinor: 2500,
            currency: 'NGN',
            estimatedDeliveryDurationMinutes: null,
            estimatedDeliveryDate: null,
            serviceType: 'EXPRESS',
            expiry: {
              status: 'EXPIRES_AT',
              expiresAt: '2026-12-08T12:05:00.000Z',
            },
            simulated: false,
            metadata: {},
          },
        },
      ],
      unavailableProviders: [],
    });

    const response = await fetch(baseUrl, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${customerToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(quotationRequest()),
    });
    const result = await responseJson(response);

    expect(response.status).toBe(201);
    expect(router.getDeliveryQuotations).toHaveBeenCalledWith(
      expect.objectContaining({ currency: 'NGN' }),
      { customerId: CUSTOMER_ID },
    );
    expect(result).toMatchObject({
      quotations: [
        {
          providerName: 'Carrier',
          quotation: { providerIdentifier: 'Carrier' },
        },
      ],
    });
    expect(result).not.toHaveProperty('quotations.0.providerId');
    expect(result).not.toHaveProperty(
      'quotations.0.providerConfigurationId',
    );
    expect(JSON.stringify(result)).not.toContain(OTHER_CUSTOMER_ID);

    const adminResponse = await fetch(baseUrl, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${adminToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(quotationRequest()),
    });

    expect(adminResponse.status).toBe(403);
  });

  it('rejects client-supplied ownership and authoritative quotation fields', async () => {
    const quoteResponse = await fetch(baseUrl, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${customerToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        ...quotationRequest(),
        customerId: OTHER_CUSTOMER_ID,
        orderId: ORDER_ID,
        providerId: OTHER_CUSTOMER_ID,
        deliveryFeeMinor: 1,
        expiresAt: '2099-01-01T00:00:00.000Z',
      }),
    });

    expect(quoteResponse.status).toBe(400);
    expect(router.getDeliveryQuotations).not.toHaveBeenCalled();
  });

  it('scopes retrieval to the authenticated customer and hides cross-customer quotes', async () => {
    lifecycle.getQuotation.mockRejectedValue(
      new NotFoundException('Logistics quotation not found'),
    );

    const response = await fetch(`${baseUrl}/${QUOTATION_ID}`, {
      headers: { authorization: `Bearer ${customerToken}` },
    });

    expect(response.status).toBe(404);
    expect(lifecycle.getQuotation).toHaveBeenCalledWith({
      quotationId: QUOTATION_ID,
      customerId: CUSTOMER_ID,
    });
  });

  it('does not expose a public quotation-consumption endpoint', async () => {
    const response = await fetch(`${baseUrl}/${QUOTATION_ID}/consume`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${customerToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ orderId: ORDER_ID }),
    });

    expect(response.status).toBe(404);
  });});
