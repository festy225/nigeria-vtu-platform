import { BadGatewayException, BadRequestException, ConflictException, ForbiddenException, Injectable, InternalServerErrorException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import type { PoolClient } from 'pg';
import type { CurrencyCode } from '@nigeria-vtu-platform/shared';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { PaymentProviderRouterService } from '../providers/routing/payment-provider-router.service';
import { AuditService } from '../audit/audit.service';
import { ProviderSecretResolver } from '../providers/security/provider-secret-resolver.service';
import type {
  CreateMembershipPaymentDto,
  MembershipBillingPeriod,
} from './dto/create-membership-payment.dto';
import type { CreateMarketplacePaymentDto } from './dto/create-marketplace-payment.dto';
import type { FundWalletDto } from './dto/fund-wallet.dto';
import { WalletService } from '../wallets/wallet.service';
import { MarketplaceOrderService } from '../marketplace-orders/marketplace-order.service';
import { MarketplaceCartService } from '../marketplace-cart/marketplace-cart.service';

type PaymentPurpose =
  | 'WALLET_FUNDING'
  | 'BUSINESS_MEMBERSHIP'
  | 'MARKETPLACE_ORDER';

interface FundingIntentRow {
  payment_id: string;
  payment_reference: string;
  payment_user_id: string;
  payment_amount_minor: string;
  payment_currency: CurrencyCode;
  payment_state: string;
  payment_idempotency_key: string;
  payment_created_at: Date;
  payment_provider_name: string | null;
  payment_provider_reference: string | null;
  payment_provider_status: string | null;
  payment_provider_checkout_url: string | null;
  payment_provider_configuration_id: string | null;
  deposit_id: string;
  deposit_reference: string;
  deposit_wallet_id: string;
  deposit_amount_minor: string;
  deposit_currency: CurrencyCode;
  deposit_state: string;
  deposit_created_at: Date;
}

interface WalletRow { id: string; user_id: string; currency: CurrencyCode; status: string; }

interface MembershipProgramRow {
  id: string;
  program_code: 'SELLER' | 'WHOLESALER' | 'DISTRIBUTOR';
  enabled: boolean;
  monthly_price_minor: string | null;
  annual_price_minor: string | null;
  currency: CurrencyCode;
  terms_configured: boolean;
  terms_accepted: boolean;
}

interface MembershipPaymentRow {
  payment_id: string;
  payment_reference: string;
  payment_user_id: string;
  payment_amount_minor: string;
  payment_currency: CurrencyCode;
  payment_state: string;
  payment_purpose: PaymentPurpose;
  membership_program_id: string | null;
  membership_billing_period: MembershipBillingPeriod | null;
  payment_provider_name: string | null;
  payment_provider_reference: string | null;
  payment_provider_status: string | null;
  payment_provider_checkout_url: string | null;
  payment_provider_configuration_id: string | null;
  payment_created_at: Date;
}

interface PaymentSettlementRow {
  payment_id: string;
  payment_reference: string;
  payment_user_id: string;
  payment_amount_minor: string;
  payment_currency: CurrencyCode;
  payment_state: string;
  payment_purpose: PaymentPurpose;
  membership_program_id: string | null;
  provider_configuration_id: string | null;
  payment_provider_name: string | null;
  payment_provider_reference: string | null;
  deposit_id: string | null;
  marketplace_order_id: string | null;
}

interface MarketplaceOrderPaymentSource {
  id: string;
  customer_id: string;
  status: string;
  total_minor: string;
  currency: CurrencyCode;
}

interface MarketplacePaymentRow {
  payment_id: string;
  payment_reference: string;
  payment_user_id: string;
  payment_amount_minor: string;
  payment_currency: CurrencyCode;
  payment_state: string;
  payment_purpose: PaymentPurpose;
  payment_provider_configuration_id: string | null;
  payment_provider_name: string | null;
  payment_provider_reference: string | null;
  payment_provider_status: string | null;
  payment_provider_checkout_url: string | null;
}

interface MembershipValidityRow {
  validity_duration: number | null;
  validity_unit: string | null;
}

interface DepositSettlementRow {
  id: string;
  wallet_id: string;
  amount_minor: string;
  currency: CurrencyCode;
  state: string;
}

@Injectable()
export class PaymentService {
  constructor(
    private readonly db: DatabaseService,
    private readonly providers: PaymentProviderRouterService,
    private readonly config: ConfigService,
    private readonly walletService: WalletService,
    private readonly marketplaceOrderService: MarketplaceOrderService,
    private readonly marketplaceCartService: MarketplaceCartService,
    private readonly providerSecretResolver: ProviderSecretResolver,
    private readonly audit: AuditService,
  ) {}

  async createFundingIntent(userId: string, customerEmail: string | null, request: FundWalletDto) {
    if (!request.idempotencyKey.trim()) throw new BadRequestException('idempotencyKey is required');
    if (!customerEmail?.trim()) throw new BadRequestException('An email address is required to initialize payment');

    const initialization = await this.db.withTransaction(async (client) => {
      const existing = await this.findExisting(client, userId, request.idempotencyKey);
      if (existing) {
        this.validateExisting(existing, request);
        if (existing.payment_provider_reference && existing.payment_provider_checkout_url && existing.payment_provider_name) {
          return { row: existing, shouldInitialize: false };
        }
        if (existing.payment_provider_status === 'INITIALIZING') {
          throw new ConflictException('Payment provider initialization is already in progress');
        }
        if (existing.payment_provider_status === 'FAILED') {
          throw new ServiceUnavailableException('Payment provider initialization previously failed');
        }

        const claimed = await client.query<{ id: string }>(
          `UPDATE payments SET provider_status='INITIALIZING'
           WHERE id=$1 AND provider_status IS NULL
           RETURNING id`,
          [existing.payment_id],
        );
        if (!claimed.rows[0]) throw new ConflictException('Payment provider initialization is already in progress');
        return { row: { ...existing, payment_provider_status: 'INITIALIZING' }, shouldInitialize: true };
      }

      const wallet = await this.lockWallet(client, userId, request.walletId);
      if (wallet.status !== 'ACTIVE') throw new BadRequestException('Wallet is not active');
      if (wallet.currency !== request.currency) throw new BadRequestException('Currency does not match wallet currency');

      const deposit = await client.query<{ id: string }>(
        `INSERT INTO deposits(wallet_id,reference,amount_minor,currency,state)
         VALUES($1,$2,$3,$4,'PENDING')
         RETURNING id`,
        [wallet.id, `DEP-${randomUUID()}`, request.amountMinor, request.currency],
      );
      const depositId = deposit.rows[0].id;
      const payment = await client.query<{ id: string }>(
        `INSERT INTO payments(reference,user_id,deposit_id,amount_minor,currency,state,idempotency_key,provider_status)
         VALUES($1,$2,$3,$4,$5,'PENDING',$6,'INITIALIZING')
         ON CONFLICT (user_id,idempotency_key) DO NOTHING
         RETURNING id`,
        [`PAY-${randomUUID()}`, userId, depositId, request.amountMinor, request.currency, request.idempotencyKey],
      );

      if (!payment.rows[0]) {
        await client.query('DELETE FROM deposits WHERE id=$1', [depositId]);
        const concurrent = await this.findExisting(client, userId, request.idempotencyKey);
        if (!concurrent) throw new ConflictException('Unable to resolve idempotent payment request');
        this.validateExisting(concurrent, request);
        if (concurrent.payment_provider_reference && concurrent.payment_provider_checkout_url && concurrent.payment_provider_name) {
          return { row: concurrent, shouldInitialize: false };
        }
        throw new ConflictException('Payment provider initialization is already in progress');
      }

      const created = await this.findByPaymentId(client, payment.rows[0].id);
      if (!created) throw new ConflictException('Unable to load created payment');
      return { row: created, shouldInitialize: true };
    });

    if (!initialization.shouldInitialize) return this.toFundingIntent(initialization.row);

    let providerName: string | undefined;
    try {
      const providerRegistration =
        await this.providers.getProviderRegistration();
      const provider = providerRegistration.provider;
      providerName = provider.name;

      const response = await provider.initializePayment({
        providerConfiguration: {
          id: providerRegistration.configuration.id,
          config: providerRegistration.configuration.config,
          credentials: await this.providerSecretResolver.resolveAsync(
            providerRegistration.configuration.secretRef,
          ),
        },
        paymentReference: initialization.row.payment_reference,
        amountMinor: Number(initialization.row.payment_amount_minor),
        currency: initialization.row.payment_currency,
        customerEmail: customerEmail.trim(),
        callbackUrl: this.callbackUrl(),
        metadata: {
          paymentReference: initialization.row.payment_reference,
          depositReference: initialization.row.deposit_reference,
          walletId: initialization.row.deposit_wallet_id,
        },
      });
if (response.status !== 'PENDING') {
  throw new BadGatewayException(
    `Payment provider returned unexpected initialization status: ${response.status}`,
  );
}
      await this.db.query(
        `UPDATE payments
         SET provider_name=$1,provider_reference=$2,provider_status=$3,provider_checkout_url=$4,
             provider_metadata=$5
         WHERE id=$6 AND state='PENDING' AND provider_status='INITIALIZING'`,
        [response.providerName, response.providerReference, response.status, response.checkoutUrl, JSON.stringify({ status: response.status }), initialization.row.payment_id],
      );

      return this.toFundingIntent({
        ...initialization.row,
        payment_provider_name: response.providerName,
        payment_provider_reference: response.providerReference,
        payment_provider_status: response.status,
        payment_provider_checkout_url: response.checkoutUrl,
      });
    } catch (error) {
      await this.db.query(
        `UPDATE payments SET provider_name=COALESCE(provider_name,$1),provider_status='FAILED'
         WHERE id=$2 AND state='PENDING' AND provider_status='INITIALIZING'`,
        [providerName ?? null, initialization.row.payment_id],
      );
      if (error instanceof ServiceUnavailableException) throw error;
      throw new BadGatewayException('Payment provider initialization failed');
    }
  }

  async createMembershipPaymentIntent(
    userId: string,
    customerEmail: string | null,
    request: CreateMembershipPaymentDto,
  ) {
    if (!request.idempotencyKey.trim()) {
      throw new BadRequestException('idempotencyKey is required');
    }
    if (!customerEmail?.trim()) {
      throw new BadRequestException(
        'An email address is required to initialize payment',
      );
    }
    if (!['MONTHLY', 'ANNUAL'].includes(request.billingPeriod)) {
      throw new BadRequestException('A valid membership billing period is required');
    }

    const initialization = await this.db.withTransaction(async (client) => {
      const programResult = await client.query<MembershipProgramRow>(
        `SELECT program.id, program.program_code, program.enabled,
                program.monthly_price_minor, program.annual_price_minor,
                program.currency,
                (program.terms_and_conditions IS NOT NULL
                  AND btrim(program.terms_and_conditions) <> '') AS terms_configured,
                EXISTS (
                  SELECT 1
                  FROM business_membership_terms_acceptances acceptance
                  WHERE acceptance.user_id = $2
                    AND acceptance.membership_program_id = program.id
                    AND acceptance.terms_version = program.terms_version
                ) AS terms_accepted
         FROM business_membership_programs program
         WHERE program.id = $1
         FOR SHARE`,
        [request.membershipProgramId, userId],
      );
      const program = programResult.rows[0];
      if (!program) {
        throw new NotFoundException('Business membership program not found');
      }
      if (!program.enabled) {
        throw new ForbiddenException(
          'Business membership program is not enabled',
        );
      }
      if (!program.terms_accepted) {
        throw new ForbiddenException(
          'Accept the current membership terms before purchasing this program',
        );
      }
      if (!program.terms_configured) {
        throw new ForbiddenException(
          'Membership terms and conditions are not configured for this program',
        );
      }

      const configuredPrice = request.billingPeriod === 'MONTHLY'
        ? program.monthly_price_minor
        : program.annual_price_minor;
      const amountMinor = configuredPrice === null
        ? NaN
        : Number(configuredPrice);
      if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
        throw new BadRequestException(
          `The configured ${request.billingPeriod.toLowerCase()} price is not valid for this program`,
        );
      }
      if (program.program_code !== 'SELLER') {
        await this.assertMembershipUpgradeEligible(
          client,
          userId,
          program.program_code,
        );
      }

      const existing = await this.findMembershipPaymentByIdempotencyKey(
        client,
        userId,
        request.idempotencyKey,
      );
      if (existing) {
        this.validateExistingMembershipPayment(existing, request);
        if (
          existing.payment_provider_reference &&
          existing.payment_provider_checkout_url &&
          existing.payment_provider_name
        ) {
          return { row: existing, shouldInitialize: false };
        }
        if (existing.payment_provider_status === 'INITIALIZING') {
          throw new ConflictException(
            'Payment provider initialization is already in progress',
          );
        }
        if (existing.payment_provider_status === 'FAILED') {
          throw new ServiceUnavailableException(
            'Payment provider initialization previously failed',
          );
        }

        const claimed = await client.query<{ id: string }>(
          `UPDATE payments
           SET provider_status = 'INITIALIZING'
           WHERE id = $1 AND state = 'PENDING' AND provider_status IS NULL
           RETURNING id`,
          [existing.payment_id],
        );
        if (!claimed.rows[0]) {
          throw new ConflictException(
            'Payment provider initialization is already in progress',
          );
        }

        return {
          row: { ...existing, payment_provider_status: 'INITIALIZING' },
          shouldInitialize: true,
        };
      }

      const inserted = await client.query<MembershipPaymentRow>(
        `INSERT INTO payments (
           reference,
           user_id,
           amount_minor,
           currency,
           state,
           idempotency_key,
           provider_status,
           purpose,
           membership_program_id,
           membership_billing_period
         )
         VALUES (
           $1, $2, $3, $4, 'PENDING', $5, 'INITIALIZING',
           'BUSINESS_MEMBERSHIP', $6, $7
         )
         ON CONFLICT (user_id, idempotency_key) DO NOTHING
         RETURNING
           id payment_id,
           reference payment_reference,
           user_id payment_user_id,
           amount_minor payment_amount_minor,
           currency payment_currency,
           state payment_state,
           purpose payment_purpose,
           membership_program_id,
           membership_billing_period,
           provider_name payment_provider_name,
           provider_reference payment_provider_reference,
           provider_status payment_provider_status,
           provider_checkout_url payment_provider_checkout_url,
           created_at payment_created_at`,
        [
          `PAY-${randomUUID()}`,
          userId,
          amountMinor,
          program.currency,
          request.idempotencyKey,
          program.id,
          request.billingPeriod,
        ],
      );

      if (inserted.rows[0]) {
        return { row: inserted.rows[0], shouldInitialize: true };
      }

      const concurrent = await this.findMembershipPaymentByIdempotencyKey(
        client,
        userId,
        request.idempotencyKey,
      );
      if (!concurrent) {
        throw new ConflictException(
          'Unable to resolve idempotent membership payment request',
        );
      }
      this.validateExistingMembershipPayment(concurrent, request);
      if (
        concurrent.payment_provider_reference &&
        concurrent.payment_provider_checkout_url &&
        concurrent.payment_provider_name
      ) {
        return { row: concurrent, shouldInitialize: false };
      }
      throw new ConflictException(
        'Payment provider initialization is already in progress',
      );
    });

    if (!initialization.shouldInitialize) {
      return this.toMembershipPaymentIntent(initialization.row);
    }

    let providerName: string | undefined;
    try {
      const providerRegistration =
        await this.providers.getProviderRegistration();
      const provider = providerRegistration.provider;
      providerName = provider.name;

      const response = await provider.initializePayment({
        providerConfiguration: {
          id: providerRegistration.configuration.id,
          config: providerRegistration.configuration.config,
          credentials: await this.providerSecretResolver.resolveAsync(
            providerRegistration.configuration.secretRef,
          ),
        },
        paymentReference: initialization.row.payment_reference,
        amountMinor: Number(initialization.row.payment_amount_minor),
        currency: initialization.row.payment_currency,
        customerEmail: customerEmail.trim(),
        callbackUrl: this.callbackUrl(),
        metadata: {
          paymentReference: initialization.row.payment_reference,
          paymentPurpose: 'BUSINESS_MEMBERSHIP',
          membershipProgramId: initialization.row.membership_program_id ?? '',
          billingPeriod: initialization.row.membership_billing_period ?? '',
        },
      });

      if (response.status !== 'PENDING') {
        throw new BadGatewayException(
          `Payment provider returned unexpected initialization status: ${response.status}`,
        );
      }

      await this.db.query(
        `UPDATE payments
         SET provider_name = $1,
             provider_reference = $2,
             provider_status = $3,
             provider_checkout_url = $4,
             provider_metadata = $5,
             provider_configuration_id = $6
         WHERE id = $7
           AND state = 'PENDING'
           AND purpose = 'BUSINESS_MEMBERSHIP'
           AND provider_status = 'INITIALIZING'
           AND provider_configuration_id IS NULL`,
        [
          response.providerName,
          response.providerReference,
          response.status,
          response.checkoutUrl,
          JSON.stringify({ status: response.status }),
          providerRegistration.providerConfigurationId,
          initialization.row.payment_id,
        ],
      );

      return this.toMembershipPaymentIntent({
        ...initialization.row,
        payment_provider_name: response.providerName,
        payment_provider_reference: response.providerReference,
        payment_provider_status: response.status,
        payment_provider_checkout_url: response.checkoutUrl,
      });
    } catch (error) {
      await this.db.query(
        `UPDATE payments
         SET provider_name = COALESCE(provider_name, $1),
             provider_status = 'FAILED'
         WHERE id = $2
           AND state = 'PENDING'
           AND purpose = 'BUSINESS_MEMBERSHIP'
           AND provider_status = 'INITIALIZING'`,
        [providerName ?? null, initialization.row.payment_id],
      );
      if (
        error instanceof ServiceUnavailableException ||
        error instanceof BadGatewayException
      ) {
        throw error;
      }
      throw new BadGatewayException('Payment provider initialization failed');
    }
  }

  private async assertMembershipUpgradeEligible(
    client: PoolClient,
    userId: string,
    target: 'WHOLESALER' | 'DISTRIBUTOR',
  ): Promise<void> {
    const result = await client.query<{ eligible: boolean }>(
      `SELECT EXISTS (
         SELECT 1
         FROM marketplace_sellers seller
         WHERE seller.user_id = $1
           AND seller.onboarding_status = 'APPROVED'
           AND seller.kyc_status = 'VERIFIED'
           AND (
             ($2 = 'WHOLESALER'
               AND seller.seller_type IN ('RETAILER', 'WHOLESALER', 'DISTRIBUTOR'))
             OR ($2 = 'DISTRIBUTOR' AND seller.seller_type = 'WHOLESALER')
           )
           AND EXISTS (
             SELECT 1
             FROM business_membership_programs source_program
             JOIN business_membership_entitlements entitlement
               ON entitlement.membership_program_id = source_program.id
             JOIN payments payment
               ON payment.id = entitlement.payment_id
              AND payment.user_id = entitlement.user_id
              AND payment.membership_program_id = entitlement.membership_program_id
             WHERE source_program.program_code = 'SELLER'
               AND entitlement.user_id = seller.user_id
               AND entitlement.status = 'ACTIVE'
               AND entitlement.starts_at <= now()
               AND (entitlement.expires_at IS NULL OR entitlement.expires_at > now())
               AND payment.purpose = 'BUSINESS_MEMBERSHIP'
               AND payment.state = 'SUCCESSFUL'
               AND EXISTS (
                 SELECT 1
                 FROM business_membership_terms_acceptances acceptance
                 WHERE acceptance.user_id = entitlement.user_id
                   AND acceptance.membership_program_id = source_program.id
                   AND acceptance.terms_version = source_program.terms_version
               )
           )
           AND (
             $2 <> 'DISTRIBUTOR'
             OR EXISTS (
               SELECT 1
               FROM business_membership_programs source_program
               JOIN business_membership_entitlements entitlement
                 ON entitlement.membership_program_id = source_program.id
               JOIN payments payment
                 ON payment.id = entitlement.payment_id
                AND payment.user_id = entitlement.user_id
                AND payment.membership_program_id = entitlement.membership_program_id
               WHERE source_program.program_code = 'WHOLESALER'
                 AND entitlement.user_id = seller.user_id
                 AND entitlement.status = 'ACTIVE'
                 AND entitlement.starts_at <= now()
                 AND (entitlement.expires_at IS NULL OR entitlement.expires_at > now())
                 AND payment.purpose = 'BUSINESS_MEMBERSHIP'
                 AND payment.state = 'SUCCESSFUL'
                 AND EXISTS (
                   SELECT 1
                   FROM business_membership_terms_acceptances acceptance
                   WHERE acceptance.user_id = entitlement.user_id
                     AND acceptance.membership_program_id = source_program.id
                     AND acceptance.terms_version = source_program.terms_version
                 )
             )
           )
       ) AS eligible`,
      [userId, target],
    );
    if (!result.rows[0]?.eligible) {
      throw new ForbiddenException(
        target === 'WHOLESALER'
          ? 'Wholesaler membership requires an approved seller account, verified KYC, and active Seller membership'
          : 'Distributor membership requires an approved Wholesaler account, verified KYC, and active Seller and Wholesaler memberships',
      );
    }
  }

  async getMembershipPaymentStatus(userId: string, paymentId: string) {
    const result = await this.db.query<{
      id: string;
      reference: string;
      state: string;
      purpose: string;
      amount_minor: string;
      currency: CurrencyCode;
      membership_program_id: string | null;
      membership_billing_period: MembershipBillingPeriod | null;
      provider_name: string | null;
      provider_reference: string | null;
      provider_status: string | null;
      created_at: Date | string;
    }>(
      `SELECT
         id,
         reference,
         state,
         purpose,
         amount_minor::text AS amount_minor,
         currency,
         membership_program_id,
         membership_billing_period,
         provider_name,
         provider_reference,
         provider_status,
         created_at
       FROM payments
       WHERE id = $1
         AND user_id = $2
         AND purpose = 'BUSINESS_MEMBERSHIP'
       LIMIT 1`,
      [paymentId, userId],
    );

    const payment = result.rows[0];
    if (!payment) {
      throw new NotFoundException('Membership payment not found');
    }

    return {
      payment: {
        id: payment.id,
        reference: payment.reference,
        state: payment.state,
        purpose: payment.purpose,
        amountMinor: Number(payment.amount_minor),
        currency: payment.currency,
        membershipProgramId: payment.membership_program_id,
        billingPeriod: payment.membership_billing_period,
        createdAt: new Date(payment.created_at).toISOString(),
      },
      provider: payment.provider_name
        ? {
            name: payment.provider_name,
            reference: payment.provider_reference,
            status: payment.provider_status,
          }
        : undefined,
    };
  }
  async getMarketplaceOrderPaymentStatus(userId: string, orderId: string) {
    const result = await this.db.query<{
      id: string;
      order_number: string;
      order_status: string;
      currency: string;
      total_minor: string;
      created_at: Date | string;
      payment_id: string | null;
      payment_reference: string | null;
      payment_state: string | null;
      payment_provider_status: string | null;
      payment_provider_name: string | null;
      payment_provider_reference: string | null;
    }>(
      `SELECT
         o.id,
         o.order_number::text AS order_number,
         o.status AS order_status,
         o.currency,
         o.total_minor::text AS total_minor,
         o.created_at,
         p.id AS payment_id,
         p.reference AS payment_reference,
         p.state AS payment_state,
         p.provider_status AS payment_provider_status,
         p.provider_name AS payment_provider_name,
         p.provider_reference AS payment_provider_reference
       FROM marketplace_orders o
       LEFT JOIN LATERAL (
         SELECT p.*
         FROM payments p
         WHERE p.marketplace_order_id = o.id
           AND p.user_id = o.customer_id
           AND p.purpose = 'MARKETPLACE_ORDER'
         ORDER BY p.created_at DESC, p.id DESC
         LIMIT 1
       ) p ON true
       WHERE o.id = $1 AND o.customer_id = $2
       LIMIT 1`,
      [orderId, userId],
    );

    const order = result.rows[0];
    if (!order) {
      throw new NotFoundException('Marketplace order not found');
    }

    return {
      order: {
        id: order.id,
        orderNumber: order.order_number,
        status: order.order_status,
        currency: order.currency,
        totalMinor: Number(order.total_minor),
        createdAt: new Date(order.created_at).toISOString(),
      },
      payment: order.payment_id
        ? {
            id: order.payment_id,
            reference: order.payment_reference,
            state: order.payment_state,
            providerStatus: order.payment_provider_status,
            providerName: order.payment_provider_name,
            providerReference: order.payment_provider_reference,
          }
        : null,
    };
  }

  async verifyMarketplaceOrderPayment(userId: string, orderId: string) {
    return this.db.withTransaction(async (client) => {
      const order = await this.lockMarketplaceOrder(client, userId, orderId);
      const payment = await this.findMarketplacePaymentForOrder(
        client,
        orderId,
        userId,
      );
      if (!payment) {
        throw new NotFoundException('Marketplace payment not found');
      }
      if (
        payment.payment_state === 'SUCCESSFUL' ||
        payment.payment_state === 'FAILED' ||
        payment.payment_state === 'CANCELLED'
      ) {
        return this.getMarketplaceOrderPaymentStatus(userId, orderId);
      }

      this.validateMarketplaceOrderForPayment(order);
      if (
        !payment.payment_provider_configuration_id ||
        !payment.payment_provider_name ||
        !payment.payment_provider_reference
      ) {
        throw new ConflictException(
        'Marketplace payment has not been initialized with a provider',
        );
      }

      const registration =
        await this.providers.getProviderRegistrationByConfigurationId(
        payment.payment_provider_configuration_id,
        );
      const verification = await registration.provider.verifyPayment({
        paymentReference: payment.payment_reference,
        providerReference:
        payment.payment_provider_reference ??
        payment.payment_reference,
        amountMinor: Number(payment.payment_amount_minor),
        currency: payment.payment_currency,
        providerConfiguration: {
        id: registration.configuration.id,
        config: registration.configuration.config,
        credentials: await this.providerSecretResolver.resolveAsync(
          registration.configuration.secretRef,
        ),
        },
      });

      if (verification.status === 'SUCCESS') {
        const settlementPayment: PaymentSettlementRow = {
        payment_id: payment.payment_id,
        payment_reference: payment.payment_reference,
        payment_user_id: payment.payment_user_id,
        payment_amount_minor: payment.payment_amount_minor,
        payment_currency: payment.payment_currency,
        payment_state: payment.payment_state,
        payment_purpose: 'MARKETPLACE_ORDER',
        membership_program_id: null,
        provider_configuration_id:
          payment.payment_provider_configuration_id,
        payment_provider_name: payment.payment_provider_name,
        payment_provider_reference: verification.providerReference,
        deposit_id: null,
        marketplace_order_id: orderId,
        };
        await this.settleMarketplacePayment(
        client,
        settlementPayment,
        verification.providerReference,
        verification.rawPayload,
        );
      } else if (verification.status === 'FAILED') {
        await this.releaseFailedMarketplaceOrder(
          client,
          payment.payment_user_id,
          orderId,
        );

        await client.query(
          `UPDATE payments
           SET state = 'FAILED',
               provider_status = 'FAILED',
               provider_metadata = $1
           WHERE id = $2
             AND purpose = 'MARKETPLACE_ORDER'
             AND state = 'PENDING'`,
          [
            JSON.stringify(verification.rawPayload),
            payment.payment_id,
          ],
        );
      }

      return this.getMarketplaceOrderPaymentStatus(userId, orderId);
    });
  }

  async createMarketplacePaymentIntent(
    userId: string,
    customerEmail: string | null,
    request: CreateMarketplacePaymentDto,
  ) {
    if (!customerEmail?.trim()) {
      throw new BadRequestException(
        'An email address is required to initialize payment',
      );
    }

    const preflight = await this.db.withTransaction(async (client) => {
      const order = await this.lockMarketplaceOrder(
        client,
        userId,
        request.orderId,
      );
      this.validateMarketplaceOrderForPayment(order);
      await this.requireAvailableMarketplaceOrderProducts(client, order.id);
      await this.requireCompleteMarketplaceDeliverySelections(client, order.id);

      const existing = await this.findMarketplacePaymentForOrder(
        client,
        order.id,
      );
      return { order, existing };
    });

    if (preflight.existing) {
      if (
        preflight.existing.payment_state === 'PENDING' &&
        preflight.existing.payment_provider_status === 'PENDING' &&
        preflight.existing.payment_provider_checkout_url
      ) {
        return this.toReusableMarketplacePayment(preflight.existing);
      }
      if (
        preflight.existing.payment_state === 'PENDING' &&
        ['FAILED', 'CANCELLED', 'UNKNOWN'].includes(
          String(preflight.existing.payment_provider_status),
        )
      ) {
        // Continue below and safely reset this existing payment for reinitialization.
      } else if (
        preflight.existing.payment_state === 'FAILED' ||
        preflight.existing.payment_state === 'CANCELLED'
      ) {
        // Continue below and safely reset this existing payment for reinitialization.
      } else if (preflight.existing.payment_state === 'SUCCESSFUL') {
        throw new ConflictException(
          'Marketplace payment has already been completed',
        );
      } else {
        throw new ConflictException(
          'A marketplace payment already exists and cannot be safely reused',
        );
      }
    }

    const providerRegistration =
      await this.providers.getProviderRegistration('ECOMMERCE');
    const initialization = await this.db.withTransaction(async (client) => {
      const order = await this.lockMarketplaceOrder(
        client,
        userId,
        request.orderId,
      );
      this.validateMarketplaceOrderForPayment(order);
      await this.requireAvailableMarketplaceOrderProducts(client, order.id);
      await this.requireCompleteMarketplaceDeliverySelections(client, order.id);

      const existing = await this.findMarketplacePaymentForOrder(
        client,
        order.id,
      );
      if (existing) {
        if (
          existing.payment_state === 'PENDING' &&
          existing.payment_provider_status === 'PENDING' &&
          existing.payment_provider_checkout_url
        ) {
          return { row: existing, created: false };
        }
        if (
          existing.payment_state === 'SUCCESSFUL'
        ) {
          throw new ConflictException(
            'Marketplace payment has already been completed',
          );
        }

        const reset = await client.query<MarketplacePaymentRow>(
          `UPDATE payments
           SET state = 'PENDING',
               provider_status = 'INITIALIZING',
               provider_name = NULL,
               provider_reference = NULL,
               provider_checkout_url = NULL,
               provider_metadata = NULL
           WHERE id = $1
             AND purpose = 'MARKETPLACE_ORDER'
             AND marketplace_order_id = $2
           RETURNING
             id payment_id,
             reference payment_reference,
             user_id payment_user_id,
             amount_minor payment_amount_minor,
             currency payment_currency,
             state payment_state,
             purpose payment_purpose,
             provider_configuration_id payment_provider_configuration_id,
             provider_name payment_provider_name,
             provider_reference payment_provider_reference,
             provider_status payment_provider_status,
             provider_checkout_url payment_provider_checkout_url`,
          [existing.payment_id, order.id],
        );
        if (!reset.rows[0]) {
          throw new ConflictException(
            'Unable to reset marketplace payment for reinitialization',
          );
        }
        return { row: reset.rows[0], created: true };
      }

      const paymentReference = `PAY-${randomUUID()}`;
      const result = await client.query<MarketplacePaymentRow>(
        `INSERT INTO payments (
           reference,
           user_id,
           amount_minor,
           currency,
           state,
           idempotency_key,
           provider_status,
           purpose,
           marketplace_order_id,
           provider_configuration_id
         )
         VALUES (
           $1, $2, $3, $4, 'PENDING', $5, 'INITIALIZING',
           'MARKETPLACE_ORDER', $6, $7
         )
         RETURNING
           id payment_id,
           reference payment_reference,
           user_id payment_user_id,
           amount_minor payment_amount_minor,
           currency payment_currency,
           state payment_state,
           purpose payment_purpose,
           provider_configuration_id payment_provider_configuration_id,
           provider_name payment_provider_name,
           provider_reference payment_provider_reference,
           provider_status payment_provider_status,
           provider_checkout_url payment_provider_checkout_url`,
        [
          paymentReference,
          userId,
          order.total_minor,
          order.currency,
          `marketplace-order-${order.id}`,
          order.id,
          providerRegistration.providerConfigurationId,
        ],
      );

      const row = result.rows[0];
      if (!row) {
        throw new ConflictException(
          'Unable to create marketplace payment for this order',
        );
      }
      return { row, created: true };
    });

    if (!initialization.created) {
      return this.toReusableMarketplacePayment(initialization.row);
    }

    const row = initialization.row;
    const provider = providerRegistration.provider;
    let providerConfirmedFailure = false;

    try {
      const response = await provider.initializePayment({
        providerConfiguration: {
          id: providerRegistration.configuration.id,
          config: providerRegistration.configuration.config,
          credentials: await this.providerSecretResolver.resolveAsync(
            providerRegistration.configuration.secretRef,
          ),
        },
        paymentReference: row.payment_reference,
        amountMinor: Number(row.payment_amount_minor),
        currency: row.payment_currency,
        customerEmail: customerEmail.trim(),
        callbackUrl: this.marketplaceCallbackUrl(request.orderId),
        metadata: {
          paymentReference: row.payment_reference,
          marketplaceOrderId: request.orderId,
          paymentPurpose: 'MARKETPLACE_ORDER',
        },
      });

      if (response.status === 'FAILED') {
        providerConfirmedFailure = true;
        throw new BadGatewayException(
          'Payment provider reported initialization failure',
        );
      }

      if (response.status !== 'PENDING') {
        throw new BadGatewayException(
          `Payment provider returned unexpected initialization status: ${response.status}`,
        );
      }

      const updated = await this.db.query(
        `UPDATE payments
         SET provider_name = $1,
             provider_reference = $2,
             provider_status = $3,
             provider_checkout_url = $4,
             provider_metadata = $5
         WHERE id = $6
           AND state = 'PENDING'
           AND purpose = 'MARKETPLACE_ORDER'
           AND provider_configuration_id = $7
           AND provider_status = 'INITIALIZING'
         RETURNING id`,
        [
          response.providerName,
          response.providerReference,
          response.status,
          response.checkoutUrl,
          JSON.stringify({ status: response.status }),
          row.payment_id,
          providerRegistration.providerConfigurationId,
        ],
      );
      if (!updated.rows[0]) {
        throw new ConflictException(
          'Marketplace payment initialization is no longer pending',
        );
      }

      return this.toMarketplacePaymentIntent({
        ...row,
        payment_provider_name: response.providerName,
        payment_provider_reference: response.providerReference,
        payment_provider_status: response.status,
        payment_provider_checkout_url: response.checkoutUrl,
      });
    } catch (error) {
      if (providerConfirmedFailure) {
        await this.db.query(
          `UPDATE payments
           SET provider_name = COALESCE(provider_name, $1),
               provider_status = 'FAILED'
           WHERE id = $2
             AND state = 'PENDING'
             AND purpose = 'MARKETPLACE_ORDER'
             AND provider_status = 'INITIALIZING'`,
          [provider.name, row.payment_id],
        );
      }

      if (
        error instanceof ServiceUnavailableException ||
        error instanceof BadGatewayException ||
        error instanceof ConflictException
      ) {
        throw error;
      }
      throw new BadGatewayException('Payment provider initialization failed');
    }
  }


  getTestPaymentSimulatorStatus() {
    const nodeEnv =
      this.config.get<string>('NODE_ENV') ?? process.env.NODE_ENV;
    const simulatorEnabled =
      this.config.get<string>('ENABLE_TEST_PAYMENT_SIMULATOR') ??
      process.env.ENABLE_TEST_PAYMENT_SIMULATOR;

    const production = nodeEnv === 'production';
    return {
      enabled: !production && simulatorEnabled === 'true',
      production,
    };
  }

  async listPendingSellerMembershipPayments() {
    const result = await this.db.query(
      `SELECT p.id, p.reference, p.user_id, p.amount_minor,
              p.currency, p.state, p.provider_status, p.created_at,
              program.program_code
       FROM payments p
       INNER JOIN business_membership_programs program
         ON program.id = p.membership_program_id
       WHERE p.purpose = 'BUSINESS_MEMBERSHIP'
         AND p.state = 'PENDING'
         AND program.program_code = 'SELLER'
         AND p.deposit_id IS NULL
         AND p.marketplace_order_id IS NULL
       ORDER BY p.created_at ASC
       LIMIT 200`,
    );

    return result.rows;
  }

  async simulateSellerMembershipPayment(
    paymentId: string,
    actorId: string,
  ): Promise<{
    status: 'SUCCESSFUL';
    paymentReference: string;
    simulated: true;
    alreadyProcessed: boolean;
  }> {
    const nodeEnv =
      this.config.get<string>('NODE_ENV') ?? process.env.NODE_ENV;
    const simulatorEnabled =
      this.config.get<string>('ENABLE_TEST_PAYMENT_SIMULATOR') ??
      process.env.ENABLE_TEST_PAYMENT_SIMULATOR;

    if (nodeEnv === 'production' || simulatorEnabled !== 'true') {
      throw new ForbiddenException(
        'The test payment simulator is disabled.',
      );
    }

    return this.db.withTransaction(async (client) => {
      const result = await client.query<PaymentSettlementRow & {
        provider_metadata: unknown;
      }>(
        `SELECT
           id AS payment_id,
           reference AS payment_reference,
           user_id AS payment_user_id,
           amount_minor AS payment_amount_minor,
           currency AS payment_currency,
           state AS payment_state,
           purpose AS payment_purpose,
           membership_program_id,
           provider_configuration_id,
           provider_name AS payment_provider_name,
           provider_reference AS payment_provider_reference,
           deposit_id,
           marketplace_order_id,
           provider_metadata
         FROM payments
         WHERE id = $1
         FOR UPDATE`,
        [paymentId],
      );

      const payment = result.rows[0];
      if (!payment) {
        throw new NotFoundException('Payment not found.');
      }

      if (
        payment.payment_purpose !== 'BUSINESS_MEMBERSHIP' ||
        !payment.membership_program_id ||
        payment.marketplace_order_id ||
        payment.deposit_id
      ) {
        throw new BadRequestException(
          'Only seller membership payments can be simulated.',
        );
      }

      const programResult = await client.query<{ program_code: string }>(
        `SELECT program_code
         FROM business_membership_programs
         WHERE id = $1
         FOR SHARE`,
        [payment.membership_program_id],
      );

      if (programResult.rows[0]?.program_code !== 'SELLER') {
        throw new BadRequestException(
          'The payment is not for the SELLER membership program.',
        );
      }

      let metadata: Record<string, unknown> = {};
      if (typeof payment.provider_metadata === 'string') {
        try {
          metadata = JSON.parse(payment.provider_metadata);
        } catch {
          metadata = {};
        }
      } else if (
        payment.provider_metadata &&
        typeof payment.provider_metadata === 'object'
      ) {
        metadata = payment.provider_metadata as Record<string, unknown>;
      }

      if (payment.payment_state === 'SUCCESSFUL') {
        if (
          metadata.source !== 'TEST_SIMULATOR' ||
          metadata.simulated !== true
        ) {
          throw new ConflictException(
            'A real successful payment cannot be simulated or overwritten.',
          );
        }

        await this.ensureMembershipEntitlement(client, payment);

        return {
          status: 'SUCCESSFUL',
          paymentReference: payment.payment_reference,
          simulated: true,
          alreadyProcessed: true,
        };
      }

      if (payment.payment_state !== 'PENDING') {
        throw new ConflictException(
          `Payment in ${payment.payment_state} state cannot be simulated.`,
        );
      }

      const simulatedReference = `test:${payment.payment_reference}`;
      const simulatedMetadata = {
        source: 'TEST_SIMULATOR',
        simulated: true,
      };

      const update = await client.query(
        `UPDATE payments
         SET state = 'SUCCESSFUL',
             provider_reference = $1,
             provider_status = 'SUCCESS',
             provider_metadata = $2
         WHERE id = $3
           AND state = 'PENDING'
         RETURNING id`,
        [
          simulatedReference,
          JSON.stringify(simulatedMetadata),
          payment.payment_id,
        ],
      );

      if (!update.rows[0]) {
        throw new ConflictException(
          'Payment state changed before the test confirmation could be applied.',
        );
      }

      await this.ensureMembershipEntitlement(client, payment);

      await this.audit.record(
        {
          actorId,
          action: 'PAYMENT_TEST_SIMULATED',
          resourceType: 'PAYMENT',
          resourceId: payment.payment_id,
          beforeData: { state: 'PENDING' },
          afterData: {
            state: 'SUCCESSFUL',
            paymentReference: payment.payment_reference,
            programCode: 'SELLER',
            source: 'TEST_SIMULATOR',
          },
        },
        client,
      );

      return {
        status: 'SUCCESSFUL',
        paymentReference: payment.payment_reference,
        simulated: true,
        alreadyProcessed: false,
      };
    });
  }

  async completeFromWebhook(
    rawPayload: unknown,
    headers: Record<string, string | string[] | undefined> = {},
    rawBody?: Buffer,
  ) {
    const paymentReference = this.readWebhookPaymentReference(rawPayload);

    return this.db.withTransaction(async (client) => {
      const identityResult = await client.query<{
        payment_user_id: string;
        payment_purpose: string;
        marketplace_order_id: string | null;
      }>(
        `SELECT
           user_id payment_user_id,
           purpose payment_purpose,
           marketplace_order_id
         FROM payments
         WHERE reference = $1`,
        [paymentReference],
      );

      const identity = identityResult.rows[0];

      if (!identity) {
        throw new NotFoundException('Payment not found');
      }

      if (identity.payment_purpose === 'MARKETPLACE_ORDER') {
        if (!identity.marketplace_order_id) {
          throw new ConflictException(
            'Marketplace payment is missing its associated order',
          );
        }

        // Marketplace transactions always lock the order before the payment.
        await this.lockMarketplaceOrder(
          client,
          identity.payment_user_id,
          identity.marketplace_order_id,
        );
      }

      const result = await client.query<PaymentSettlementRow>(
        `SELECT
           id payment_id,
           reference payment_reference,
           user_id payment_user_id,
           amount_minor payment_amount_minor,
           currency payment_currency,
           state payment_state,
           purpose payment_purpose,
           membership_program_id,
           provider_configuration_id,
           provider_name payment_provider_name,
           provider_reference payment_provider_reference,
           deposit_id,
           marketplace_order_id
         FROM payments
         WHERE reference = $1
         FOR UPDATE`,
        [paymentReference],
      );

      const payment = result.rows[0];

      if (!payment) {
        throw new NotFoundException('Payment not found');
      }

      if (
        payment.payment_purpose !== identity.payment_purpose ||
        payment.payment_user_id !== identity.payment_user_id ||
        payment.marketplace_order_id !== identity.marketplace_order_id
      ) {
        throw new ConflictException(
          'Payment association changed while processing the webhook',
        );
      }

      if (
        (payment.payment_purpose === 'MARKETPLACE_ORDER' ||
          payment.payment_purpose === 'BUSINESS_MEMBERSHIP') &&
        !payment.provider_configuration_id
      ) {
        throw new ServiceUnavailableException(
          'Payment provider configuration is unavailable for this payment',
        );
      }

      const providerRegistration = payment.provider_configuration_id
        ? await this.providers.getProviderRegistrationByConfigurationId(
            payment.provider_configuration_id,
          )
        : undefined;

      const provider = providerRegistration?.provider ??
        await this.providers.getProvider();
      const verification = await provider.verifyWebhook({
        rawPayload,
        headers,
        ...(rawBody ? { rawBody } : {}),
        ...(providerRegistration
          ? {
              providerConfiguration: {
                id: providerRegistration.configuration.id,
                config: {
                  ...providerRegistration.configuration.config,
                  resolvedWebhookSecret:
                    typeof providerRegistration.configuration.config.webhookSecretRef === 'string'
                      ? await this.providerSecretResolver.resolveAsync(
                          providerRegistration.configuration.config.webhookSecretRef,
                        )
                      : undefined,
                },
                credentials: await this.providerSecretResolver.resolveAsync(
                  providerRegistration.configuration.secretRef,
                ),
              },
            }
          : {}),
      });

      if (!verification.valid) {
        throw new BadRequestException('Invalid payment provider webhook');
      }

      const event = provider.parseWebhook(verification.rawPayload);
      if (
        !event.paymentReference ||
        !event.providerReference ||
        event.paymentReference !== payment.payment_reference
      ) {
        throw new BadRequestException(
          'Payment webhook references do not match the identified payment',
        );
      }

      if (
        payment.payment_provider_reference &&
        payment.payment_provider_reference !== event.providerReference
      ) {
        throw new ConflictException(
          'Payment provider reference does not match',
        );
      }

      if (
        Number(payment.payment_amount_minor) !== event.amountMinor ||
        payment.payment_currency !== event.currency
      ) {
        throw new ConflictException(
          'Payment amount or currency does not match',
        );
      }

      if (
        payment.payment_provider_name &&
        payment.payment_provider_name !== event.providerName
      ) {
        throw new ConflictException('Payment provider does not match');
      }

      // A valid webhook signature authenticates the sender, but settlement
      // still requires an independent Paystack transaction verification.
      if (provider.name === 'PAYSTACK' && event.status === 'SUCCESS') {
        if (!providerRegistration) {
          throw new ConflictException(
            'Paystack payment has no pinned provider configuration',
          );
        }

        const lookup = await provider.lookupPayment({
          paymentReference: payment.payment_reference,
          amountMinor: Number(payment.payment_amount_minor),
          currency: payment.payment_currency,
          providerConfiguration: {
            id: providerRegistration.configuration.id,
            config: providerRegistration.configuration.config,
            credentials: await this.providerSecretResolver.resolveAsync(
              providerRegistration.configuration.secretRef,
            ),
          },
        });

        const transaction = lookup.transaction;
        if (
          lookup.status !== 'FOUND' ||
          !transaction ||
          transaction.providerName !== provider.name ||
          transaction.paymentReference !== payment.payment_reference ||
          transaction.providerReference !== event.providerReference ||
          transaction.amountMinor !== Number(payment.payment_amount_minor) ||
          transaction.currency !== payment.payment_currency ||
          transaction.status !== 'SUCCESS' ||
          !transaction.providerReference
        ) {
          throw new ConflictException(
            'Paystack could not independently confirm the successful payment',
          );
        }
      }

      if (payment.payment_state === 'SUCCESSFUL') {
        if (
          event.status === 'SUCCESS' &&
          payment.payment_purpose === 'BUSINESS_MEMBERSHIP'
        ) {
          await this.ensureMembershipEntitlement(client, payment);
        }
        return {
          status: 'SUCCESSFUL',
          paymentReference: payment.payment_reference,
          alreadyProcessed: true,
        };
      }

      if (
        payment.payment_purpose === 'BUSINESS_MEMBERSHIP' &&
        ['FAILED', 'CANCELLED', 'REFUNDED'].includes(payment.payment_state) &&
        event.status === 'SUCCESS'
      ) {
        throw new ConflictException(
          'A terminal membership payment cannot be settled as successful; reconcile any late provider charge separately',
        );
      }

  if (
      payment.payment_purpose === 'MARKETPLACE_ORDER' &&
      payment.payment_state === 'FAILED' &&
      event.status === 'SUCCESS'
    ) {
      throw new ConflictException(
        'A failed marketplace payment cannot be settled as successful; reconcile any late provider charge separately',
      );
    }

        let deposit: DepositSettlementRow | undefined;
      if (payment.payment_purpose === 'WALLET_FUNDING') {
        if (!payment.deposit_id) {
          throw new NotFoundException('Payment not found');
        }
        const depositResult = await client.query<DepositSettlementRow>(
          `SELECT id, wallet_id, amount_minor, currency, state
           FROM deposits
           WHERE id = $1
           FOR UPDATE`,
          [payment.deposit_id],
        );
        deposit = depositResult.rows[0];
        if (!deposit) {
          throw new NotFoundException('Payment not found');
        }
      }

      if (event.status === 'FAILED') {
        if (payment.payment_purpose === 'MARKETPLACE_ORDER') {
          if (payment.payment_state === 'FAILED') {
            return {
              status: 'FAILED',
              paymentReference: payment.payment_reference,
              alreadyProcessed: true,
            };
          }

          if (!payment.marketplace_order_id) {
            throw new ConflictException(
              'Marketplace payment is missing its associated order',
            );
          }

          await this.releaseFailedMarketplaceOrder(
            client,
            payment.payment_user_id,
            payment.marketplace_order_id,
          );
        }

        await client.query(
          `UPDATE payments
           SET state='FAILED',
               provider_status='FAILED',
               provider_metadata=$1
           WHERE id=$2`,
          [JSON.stringify(event.rawPayload), payment.payment_id],
        );

        if (deposit) {
          await client.query(
            `UPDATE deposits
             SET state='FAILED',
                 external_reference=$1
             WHERE id=$2`,
            [event.providerReference, deposit.id],
          );
        }

        return {
          status: 'FAILED',
          paymentReference: payment.payment_reference,
          alreadyProcessed: false,
        };
      }

      if (event.status !== 'SUCCESS') {
        return {
          status: 'PENDING',
          paymentReference: payment.payment_reference,
          alreadyProcessed: false,
        };
      }

      if (payment.payment_purpose === 'MARKETPLACE_ORDER') {
        return this.settleMarketplacePayment(
          client,
          payment,
          event.providerReference,
          event.rawPayload,
        );
      }

      if (deposit) {
        await this.walletService.creditWithClient(
          client,
          payment.payment_user_id,
          deposit.wallet_id,
          {
            amountMinor: Number(deposit.amount_minor),
            currency: deposit.currency,
            idempotencyKey: `payment-deposit:${payment.payment_id}`,
            description: `Wallet funding ${payment.payment_reference}`,
          },
          'DEPOSIT',
        );
      }

      await client.query(
        `UPDATE payments
         SET state='SUCCESSFUL',
             provider_reference=$1,
             provider_status='SUCCESS',
             provider_metadata=$2
         WHERE id=$3`,
        [
          event.providerReference,
          JSON.stringify(event.rawPayload),
          payment.payment_id,
        ],
      );

      if (deposit) {
        await client.query(
          `UPDATE deposits
           SET state='SUCCESSFUL',
               external_reference=$1
           WHERE id=$2`,
          [event.providerReference, deposit.id],
        );
      }

      if (payment.payment_purpose === 'BUSINESS_MEMBERSHIP') {
        await this.ensureMembershipEntitlement(client, payment);
      }

      return {
        status: 'SUCCESSFUL',
        paymentReference: payment.payment_reference,
        alreadyProcessed: false,
      };
    });
  }

  private async ensureMembershipEntitlement(
    client: PoolClient,
    payment: PaymentSettlementRow,
  ): Promise<void> {
    if (!payment.membership_program_id) {
      throw new ConflictException(
        'Business membership payment has no membership program',
      );
    }

    const programResult = await client.query<MembershipValidityRow>(
      `SELECT validity_duration, validity_unit
       FROM business_membership_programs
       WHERE id = $1
       FOR SHARE`,
      [payment.membership_program_id],
    );
    const program = programResult.rows[0];

    if (!program) {
      throw new NotFoundException('Membership program not found');
    }

    const duration = program.validity_duration;
    const unit = program.validity_unit;
    const validUnits = ['DAY', 'WEEK', 'MONTH', 'YEAR'];
    if (
      (duration === null) !== (unit === null) ||
      (duration !== null &&
        (duration <= 0 || unit === null || !validUnits.includes(unit)))
    ) {
      throw new InternalServerErrorException(
        'Membership program validity configuration is invalid',
      );
    }

    await client.query(
      `WITH grant_time AS (
         SELECT now() AS starts_at
       )
       INSERT INTO business_membership_entitlements (
         user_id,
         membership_program_id,
         payment_id,
         status,
         starts_at,
         expires_at
       )
       SELECT
         $1,
         $2,
         $3,
         'ACTIVE',
         grant_time.starts_at,
         CASE
           WHEN $4::integer IS NULL THEN NULL
           ELSE grant_time.starts_at + CASE $5::text
             WHEN 'DAY' THEN make_interval(days => $4::integer)
             WHEN 'WEEK' THEN make_interval(weeks => $4::integer)
             WHEN 'MONTH' THEN make_interval(months => $4::integer)
             WHEN 'YEAR' THEN make_interval(years => $4::integer)
           END
         END
       FROM grant_time
       ON CONFLICT (payment_id) DO NOTHING`,
      [
        payment.payment_user_id,
        payment.membership_program_id,
        payment.payment_id,
        duration,
        unit,
      ],
    );
  }

  private async lockMarketplaceOrder(
    client: PoolClient,
    userId: string,
    orderId: string,
  ): Promise<MarketplaceOrderPaymentSource> {
    const result = await client.query<MarketplaceOrderPaymentSource>(
      `SELECT id, customer_id, status, total_minor, currency
       FROM marketplace_orders
       WHERE id = $1 AND customer_id = $2
       FOR UPDATE`,
      [orderId, userId],
    );
    const order = result.rows[0];
    if (!order) {
      throw new NotFoundException('Marketplace order not found');
    }
    return order;
  }

  private readWebhookPaymentReference(rawPayload: unknown): string {
    if (typeof rawPayload !== 'object' || rawPayload === null) {
      throw new BadRequestException(
        'Payment webhook is missing the payment reference',
      );
    }

    const payload = rawPayload as Record<string, unknown>;
    const data =
      typeof payload.data === 'object' && payload.data !== null
        ? (payload.data as Record<string, unknown>)
        : undefined;
    const metadata =
      data &&
      typeof data.metadata === 'object' &&
      data.metadata !== null
        ? (data.metadata as Record<string, unknown>)
        : undefined;

    const candidates = [
      payload.paymentReference,
      data?.reference,
      metadata?.paymentReference,
    ];

    const reference = candidates.find(
      (value): value is string =>
        typeof value === 'string' && value.trim().length > 0,
    );

    if (!reference) {
      throw new BadRequestException(
        'Payment webhook is missing the payment reference',
      );
    }

    return reference;
  }

  /**
   * Reconcile old marketplace payments whose provider initialization result
   * was ambiguous. This method must be invoked internally, not exposed as a
   * public HTTP endpoint.
   */
  async recoverInitializingMarketplacePayments(
    staleAfterSeconds = 300,
    batchSize = 25,
    recoveryLeaseSeconds = 600,
  ) {
    if (
      !Number.isSafeInteger(staleAfterSeconds) ||
      staleAfterSeconds < 1 ||
      !Number.isSafeInteger(batchSize) ||
      batchSize < 1 ||
      batchSize > 100 ||
      !Number.isSafeInteger(recoveryLeaseSeconds) ||
      recoveryLeaseSeconds < 30 ||
      recoveryLeaseSeconds > 3600
    ) {
      throw new BadRequestException(
        'Payment recovery limits are invalid',
      );
    }

    /*
     * Claim stale payments in one atomic database statement.
     *
     * FOR UPDATE SKIP LOCKED allows concurrent workers to claim
     * different rows instead of selecting the same candidates.
     * Expired claims are eligible for reclamation after a worker
     * crashes or stops responding.
     */
    const candidates = await this.db.query<
      PaymentSettlementRow & {
        recovery_claim_token: string;
      }
    >(
      `WITH candidates AS (
         SELECT id
         FROM payments
         WHERE purpose = 'MARKETPLACE_ORDER'
           AND state = 'PENDING'
           AND provider_status = 'INITIALIZING'
           AND created_at <=
             NOW() - ($1::integer * INTERVAL '1 second')
           AND (
             recovery_claim_token IS NULL
             OR recovery_claim_expires_at <= NOW()
           )
         ORDER BY created_at ASC
         LIMIT $2
         FOR UPDATE SKIP LOCKED
       )
       UPDATE payments AS p
       SET
         recovery_claim_token = gen_random_uuid(),
         recovery_claim_expires_at =
           NOW() + ($3::integer * INTERVAL '1 second')
       FROM candidates AS c
       WHERE p.id = c.id
       RETURNING
         p.id payment_id,
         p.reference payment_reference,
         p.user_id payment_user_id,
         p.amount_minor payment_amount_minor,
         p.currency payment_currency,
         p.state payment_state,
         p.purpose payment_purpose,
         p.membership_program_id,
         p.provider_configuration_id,
         p.provider_name payment_provider_name,
         p.provider_reference payment_provider_reference,
         p.deposit_id,
         p.marketplace_order_id,
         p.recovery_claim_token`,
      [staleAfterSeconds, batchSize, recoveryLeaseSeconds],
    );

    let settled = 0;
    let unresolved = 0;

    for (const candidate of candidates.rows) {
      try {
        if (
          !candidate.recovery_claim_token ||
          !candidate.provider_configuration_id
        ) {
          unresolved++;
          continue;
        }

        const amountMinor = Number(candidate.payment_amount_minor);

        if (
          !Number.isSafeInteger(amountMinor) ||
          amountMinor <= 0
        ) {
          unresolved++;
          continue;
        }

        // Use the provider configuration pinned to this payment.
        const registration =
          await this.providers.getProviderRegistrationByConfigurationId(
            candidate.provider_configuration_id,
          );

        const configuredProvider = registration.provider;

        if (
          candidate.payment_provider_name &&
          candidate.payment_provider_name !== configuredProvider.name
        ) {
          unresolved++;
          continue;
        }

        // Look up the existing transaction; never initiate another one.
        const lookup = await configuredProvider.lookupPayment({
          providerConfiguration: {
            id: registration.configuration.id,
            config: registration.configuration.config,
            credentials: await this.providerSecretResolver.resolveAsync(
              registration.configuration.secretRef,
            ),
          },
          paymentReference: candidate.payment_reference,
          amountMinor,
          currency: candidate.payment_currency,
        });

        if (lookup.status !== 'FOUND' || !lookup.transaction) {
          unresolved++;
          continue;
        }

        const transaction = lookup.transaction;

        // Verify the complete transaction identity before settlement.
        if (
          transaction.providerName !== configuredProvider.name ||
          transaction.paymentReference !== candidate.payment_reference ||
          transaction.amountMinor !== amountMinor ||
          transaction.currency !== candidate.payment_currency ||
          transaction.status !== 'SUCCESS' ||
          !transaction.providerReference
        ) {
          unresolved++;
          continue;
        }

        /*
         * The external provider request happens outside the transaction.
         * Before settlement, lock the payment and verify that this worker
         * still owns an unexpired claim and that the payment is unchanged.
         */
        const outcome = await this.db.withTransaction(async (client) => {
          const lockedResult = await client.query<
            PaymentSettlementRow & {
              payment_provider_status: string;
              recovery_claim_token: string | null;
              recovery_claim_expires_at: Date | string | null;
            }
          >(
            `SELECT
               id payment_id,
               reference payment_reference,
               user_id payment_user_id,
               amount_minor payment_amount_minor,
               currency payment_currency,
               state payment_state,
               purpose payment_purpose,
               membership_program_id,
               provider_configuration_id,
               provider_name payment_provider_name,
               provider_reference payment_provider_reference,
               deposit_id,
               marketplace_order_id,
               provider_status payment_provider_status,
               recovery_claim_token,
               recovery_claim_expires_at
             FROM payments
             WHERE id = $1
             FOR UPDATE`,
            [candidate.payment_id],
          );

          const payment = lockedResult.rows[0];

          if (
            !payment ||
            payment.payment_state !== 'PENDING' ||
            payment.payment_provider_status !== 'INITIALIZING' ||
            payment.payment_purpose !== 'MARKETPLACE_ORDER' ||
            payment.payment_reference !== candidate.payment_reference ||
            payment.payment_user_id !== candidate.payment_user_id ||
            Number(payment.payment_amount_minor) !== amountMinor ||
            payment.payment_currency !== candidate.payment_currency ||
            payment.payment_provider_name !==
              (candidate.payment_provider_name ?? null) ||
            payment.marketplace_order_id !==
              (candidate.marketplace_order_id ?? null) ||
            payment.provider_configuration_id !==
              candidate.provider_configuration_id ||
            payment.recovery_claim_token !==
              candidate.recovery_claim_token ||
            !payment.recovery_claim_expires_at ||
            new Date(payment.recovery_claim_expires_at).getTime() <= Date.now()
          ) {
            return 'SKIPPED' as const;
          }

          await this.settleMarketplacePayment(
            client,
            payment,
            transaction.providerReference,
            transaction.rawPayload,
          );

          // Clear this worker's claim in the same transaction.
          const claimClearResult = await client.query(
            `UPDATE payments
             SET
               recovery_claim_token = NULL,
               recovery_claim_expires_at = NULL
             WHERE id = $1
               AND recovery_claim_token = $2`,
            [
              candidate.payment_id,
              candidate.recovery_claim_token,
            ],
          );

          if (claimClearResult.rowCount === 0) {
            throw new ConflictException(
              'Marketplace payment recovery claim was not cleared',
            );
          }

          return 'SETTLED' as const;
        });

        if (outcome === 'SETTLED') {
          settled++;
        } else if (outcome !== 'SKIPPED') {
          unresolved++;
        }
      } catch {
        /*
         * Leave an unsuccessful claim to expire naturally. This avoids
         * immediately reclaiming and repeatedly querying an unresolved
         * provider transaction. Exceptions never imply payment failure.
         */
        unresolved++;
      }
    }

    return {
      scanned: candidates.rows.length,
      settled,
      unresolved,
    };
  }
  private async settleMarketplacePayment(
    client: PoolClient,
    payment: PaymentSettlementRow,
    providerReference: string,
    rawPayload: unknown,
  ) {
    if (!payment.marketplace_order_id) {
      throw new NotFoundException('Marketplace order not found');
    }

    const order = await this.lockMarketplaceOrder(
      client,
      payment.payment_user_id,
      payment.marketplace_order_id,
    );
    this.validateMarketplaceOrderForPayment(order);
    await this.requireAvailableMarketplaceOrderProducts(client, order.id);

    const orderAmountMinor = Number(order.total_minor);
    if (
      !Number.isSafeInteger(orderAmountMinor) ||
      orderAmountMinor !== Number(payment.payment_amount_minor) ||
      order.currency !== payment.payment_currency
    ) {
      throw new ConflictException(
        'Marketplace order amount or currency does not match payment',
      );
    }

    const itemsResult = await client.query<{ id: string }>(
      `SELECT id
       FROM marketplace_order_items
       WHERE order_id = $1
       ORDER BY id`,
      [order.id],
    );

    if (itemsResult.rows.length === 0) {
      throw new ConflictException(
        'Marketplace order has no items to settle',
      );
    }

    for (const item of itemsResult.rows) {
      await this.marketplaceOrderService.consumeInventoryReservation(
        client,
        order.id,
        item.id,
      );
    }

    await this.marketplaceOrderService.placePendingPaymentOrder(
      client,
      order.id,
    );
    await this.marketplaceCartService.finalizePendingOrderCart(
      client,
      payment.payment_user_id,
      order.id,
    );

    const paymentUpdateResult = await client.query(
      `UPDATE payments
       SET state='SUCCESSFUL',
           provider_reference=$1,
           provider_status='SUCCESS',
           provider_metadata=$2
       WHERE id=$3`,
      [
        providerReference,
        JSON.stringify(rawPayload),
        payment.payment_id,
      ],
    );

    if (paymentUpdateResult.rowCount === 0) {
      throw new ConflictException(
        'Marketplace payment could not be finalized',
      );
    }

    return {
      status: 'SUCCESSFUL',
      paymentReference: payment.payment_reference,
      alreadyProcessed: false,
    };
  }

  private async releaseFailedMarketplaceOrder(
    client: PoolClient,
    userId: string,
    orderId: string,
  ): Promise<void> {
    const order = await this.lockMarketplaceOrder(client, userId, orderId);
    this.validateMarketplaceOrderForPayment(order);

    const itemsResult = await client.query<{ id: string }>(
      `SELECT id
       FROM marketplace_order_items
       WHERE order_id = $1
       ORDER BY id`,
      [order.id],
    );

    if (itemsResult.rows.length === 0) {
      throw new ConflictException(
        'Marketplace order has no items to release',
      );
    }

    for (const item of itemsResult.rows) {
      await this.marketplaceOrderService.releaseInventoryReservation(
        client,
        order.id,
        item.id,
      );
    }

    await this.marketplaceOrderService.cancelPendingPaymentOrder(
      client,
      order.id,
    );

    await this.marketplaceCartService.releasePendingOrderCart(
      client,
      userId,
      order.id,
    );
  }
  private validateMarketplaceOrderForPayment(
    order: MarketplaceOrderPaymentSource,
  ) {
    if (order.status !== 'PENDING_PAYMENT') {
      throw new ConflictException(
        'Marketplace order is not awaiting payment',
      );
    }

    const amountMinor = Number(order.total_minor);
    if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) {
      throw new BadRequestException(
        'Marketplace order total is not a valid payment amount',
      );
    }
    if (amountMinor === 0) {
      throw new BadRequestException(
        'Zero-total marketplace orders cannot be paid until a payment policy is defined',
      );
    }
  }

  private async requireCompleteMarketplaceDeliverySelections(
    client: PoolClient,
    orderId: string,
  ): Promise<void> {
    const result = await client.query<{
      seller_count: string;
      selection_count: string;
      distinct_selection_seller_count: string;
      matching_selection_count: string;
      selected_delivery_fee_minor: string;
      stored_delivery_fee_minor: string;
      subtotal_minor: string;
      total_minor: string;
      invalid_selection_currency_count: string;
    }>(
      `SELECT
         (SELECT COUNT(DISTINCT seller_id)::text
          FROM marketplace_order_items
          WHERE order_id = $1) AS seller_count,
         (SELECT COUNT(*)::text
          FROM marketplace_order_delivery_selections
          WHERE order_id = $1) AS selection_count,
         (SELECT COUNT(DISTINCT seller_id)::text
          FROM marketplace_order_delivery_selections
          WHERE order_id = $1) AS distinct_selection_seller_count,
         (SELECT COUNT(*)::text
          FROM marketplace_order_delivery_selections ds
          WHERE ds.order_id = $1
            AND EXISTS (
              SELECT 1
              FROM marketplace_order_items oi
              WHERE oi.order_id = $1
                AND oi.seller_id = ds.seller_id
            )) AS matching_selection_count,
         (SELECT COALESCE(SUM(delivery_fee_minor), 0)::text
          FROM marketplace_order_delivery_selections
          WHERE order_id = $1) AS selected_delivery_fee_minor,
         o.delivery_fee_minor::text AS stored_delivery_fee_minor,
         o.subtotal_minor::text AS subtotal_minor,
         o.total_minor::text AS total_minor,
         (SELECT COUNT(*)::text
          FROM marketplace_order_delivery_selections ds
          WHERE ds.order_id = $1
            AND ds.currency <> o.currency) AS invalid_selection_currency_count
       FROM marketplace_orders o
       WHERE o.id = $1`,
      [orderId],
    );

    const check = result.rows[0];

    if (
      !check ||
      check.seller_count === '0' ||
      check.selection_count !== check.seller_count ||
      check.distinct_selection_seller_count !== check.selection_count ||
      check.matching_selection_count !== check.selection_count ||
      check.selected_delivery_fee_minor !== check.stored_delivery_fee_minor ||
      check.invalid_selection_currency_count !== '0' ||
      BigInt(check.subtotal_minor) + BigInt(check.stored_delivery_fee_minor) !==
        BigInt(check.total_minor)
    ) {
      throw new ConflictException(
        'Complete delivery selections are required for every seller shipment before payment can be initialized.',
      );
    }
  }

  private async requireAvailableMarketplaceOrderProducts(
    client: PoolClient,
    orderId: string,
  ): Promise<void> {
    const result = await client.query<{ id: string }>(
      `SELECT item.id
       FROM marketplace_order_items item
       JOIN marketplace_products product ON product.id = item.product_id
       JOIN marketplace_product_categories category
         ON category.id = product.category_id
       JOIN marketplace_sellers seller ON seller.id = product.seller_id
       WHERE item.order_id = $1
         AND NOT (
           product.status = 'LIVE'
           AND product.enabled = true
           AND category.enabled = true
           AND seller.onboarding_status = 'APPROVED'
           AND seller.kyc_status = 'VERIFIED'
           AND seller.risk_status IN ('NORMAL', 'WATCH')
         )
       LIMIT 1`,
      [orderId],
    );
    if (result.rows[0]) {
      throw new ConflictException(
        'This marketplace order contains a product that is no longer available',
      );
    }
  }

  private async findMarketplacePaymentForOrder(
    client: PoolClient,
    orderId: string,
    userId?: string,
  ): Promise<MarketplacePaymentRow | undefined> {
    const result = await client.query<MarketplacePaymentRow>(
      `SELECT
         id payment_id,
         reference payment_reference,
         user_id payment_user_id,
         amount_minor payment_amount_minor,
         currency payment_currency,
         state payment_state,
         purpose payment_purpose,
         provider_configuration_id payment_provider_configuration_id,
         provider_name payment_provider_name,
         provider_reference payment_provider_reference,
         provider_status payment_provider_status,
         provider_checkout_url payment_provider_checkout_url
       FROM payments
       WHERE marketplace_order_id = $1
         AND purpose = 'MARKETPLACE_ORDER'
         AND ($2::uuid IS NULL OR user_id = $2)
       FOR UPDATE`,
      [orderId, userId ?? null],
    );
    return result.rows[0];
  }

  private toReusableMarketplacePayment(row: MarketplacePaymentRow) {
    if (
      row.payment_purpose !== 'MARKETPLACE_ORDER' ||
      row.payment_state !== 'PENDING' ||
      row.payment_provider_status !== 'PENDING' ||
      !row.payment_provider_configuration_id ||
      !row.payment_provider_name ||
      !row.payment_provider_reference ||
      !row.payment_provider_checkout_url
    ) {
      throw new ConflictException(
        'A marketplace payment already exists and cannot be safely reused',
      );
    }

    return this.toMarketplacePaymentIntent(row);
  }

  private toMarketplacePaymentIntent(row: MarketplacePaymentRow) {
    return {
      payment: {
        id: row.payment_id,
        reference: row.payment_reference,
        userId: row.payment_user_id,
        purpose: row.payment_purpose,
        amountMinor: Number(row.payment_amount_minor),
        currency: row.payment_currency,
        state: row.payment_state,
      },
      provider: row.payment_provider_name && row.payment_provider_reference
        ? {
          name: row.payment_provider_name,
          reference: row.payment_provider_reference,
          status: row.payment_provider_status ?? 'PENDING',
        }
        : undefined,
      checkout: row.payment_provider_checkout_url
        ? { url: row.payment_provider_checkout_url }
        : undefined,
    };
  }

  private async findMembershipPaymentByIdempotencyKey(
    client: PoolClient,
    userId: string,
    idempotencyKey: string,
  ) {
    const result = await client.query<MembershipPaymentRow>(
      `SELECT
         id payment_id,
         reference payment_reference,
         user_id payment_user_id,
         amount_minor payment_amount_minor,
         currency payment_currency,
         state payment_state,
         purpose::text payment_purpose,
         membership_program_id,
         membership_billing_period::text membership_billing_period,
         provider_name payment_provider_name,
         provider_reference payment_provider_reference,
         provider_status payment_provider_status,
         provider_checkout_url payment_provider_checkout_url,
 provider_configuration_id payment_provider_configuration_id,
         created_at payment_created_at
       FROM payments
       WHERE user_id = $1 AND idempotency_key = $2
       FOR UPDATE`,
      [userId, idempotencyKey],
    );
    return result.rows[0];
  }

  private validateExistingMembershipPayment(
    existing: MembershipPaymentRow,
    request: CreateMembershipPaymentDto,
  ) {
    if (
      existing.payment_purpose !== 'BUSINESS_MEMBERSHIP' ||
      existing.membership_program_id?.toLowerCase() !==
        request.membershipProgramId.toLowerCase() ||
      existing.membership_billing_period !== request.billingPeriod
    ) {
      throw new ConflictException(
        'Idempotency key was reused with a different request',
      );
    }
  }

  private toMembershipPaymentIntent(row: MembershipPaymentRow) {
    return {
      payment: {
        id: row.payment_id,
        reference: row.payment_reference,
        userId: row.payment_user_id,
        purpose: row.payment_purpose,
        membershipProgramId: row.membership_program_id,
        billingPeriod: row.membership_billing_period,
        amountMinor: Number(row.payment_amount_minor),
        currency: row.payment_currency,
        state: row.payment_state,
      },
      provider: row.payment_provider_name && row.payment_provider_reference
        ? {
          name: row.payment_provider_name,
          reference: row.payment_provider_reference,
          status: row.payment_provider_status ?? 'PENDING',
        }
        : undefined,
      checkout: row.payment_provider_checkout_url
        ? { url: row.payment_provider_checkout_url }
        : undefined,
    };
  }

  private callbackUrl() {
    const configured = this.config.get<string>('PAYMENT_CALLBACK_URL');
    if (configured) return configured;
    const apiBaseUrl = this.config.get<string>('API_BASE_URL') ?? `http://localhost:${this.config.get<number>('PORT', 3001)}/api/v1`;
    return `${apiBaseUrl.replace(/\/$/, '')}/payments/callback`;
  }

  private marketplaceCallbackUrl(orderId: string): string {
    const configured = this.config.get<string>('PAYMENT_MARKETPLACE_RETURN_URL');
    if (configured) {
      const separator = configured.includes('?') ? '&' : '?';
      return `${configured}${separator}orderId=${encodeURIComponent(orderId)}`;
    }
    const appBaseUrl =
      this.config.get<string>('APP_BASE_URL') ??
      this.config.get<string>('NEXT_PUBLIC_APP_URL') ??
      'http://localhost:3000';
    return `${appBaseUrl.replace(/\/$/, '')}/marketplace/payment/callback?orderId=${encodeURIComponent(orderId)}`;
  }

  private async lockWallet(client: PoolClient, userId: string, walletId: string) {
    const result = await client.query<WalletRow>(
      `SELECT id,user_id,currency,status FROM wallets WHERE id=$1 FOR UPDATE`,
      [walletId],
    );
    const wallet = result.rows[0];
    if (!wallet || wallet.user_id !== userId) throw new NotFoundException('Wallet not found');
    return wallet;
  }

  private async findExisting(client: PoolClient, userId: string, idempotencyKey: string) {
    const result = await client.query<FundingIntentRow>(
      `SELECT p.id payment_id,p.reference payment_reference,p.user_id payment_user_id,
              p.amount_minor payment_amount_minor,p.currency payment_currency,p.state payment_state,
              p.idempotency_key payment_idempotency_key,p.created_at payment_created_at,
              p.provider_name payment_provider_name,p.provider_reference payment_provider_reference,
              p.provider_status payment_provider_status,p.provider_checkout_url payment_provider_checkout_url,
       p.provider_configuration_id payment_provider_configuration_id,
              d.id deposit_id,d.reference deposit_reference,d.wallet_id deposit_wallet_id,
              d.amount_minor deposit_amount_minor,d.currency deposit_currency,d.state deposit_state,
              d.created_at deposit_created_at
       FROM payments p JOIN deposits d ON d.id=p.deposit_id
       WHERE p.user_id=$1 AND p.idempotency_key=$2
       FOR UPDATE OF p,d`,
      [userId, idempotencyKey],
    );
    return result.rows[0];
  }

  private async findByPaymentId(client: PoolClient, paymentId: string) {
    const result = await client.query<FundingIntentRow>(
      `SELECT p.id payment_id,p.reference payment_reference,p.user_id payment_user_id,
              p.amount_minor payment_amount_minor,p.currency payment_currency,p.state payment_state,
              p.idempotency_key payment_idempotency_key,p.created_at payment_created_at,
              p.provider_name payment_provider_name,p.provider_reference payment_provider_reference,
              p.provider_status payment_provider_status,p.provider_checkout_url payment_provider_checkout_url,
       p.provider_configuration_id payment_provider_configuration_id,
              d.id deposit_id,d.reference deposit_reference,d.wallet_id deposit_wallet_id,
              d.amount_minor deposit_amount_minor,d.currency deposit_currency,d.state deposit_state,
              d.created_at deposit_created_at
       FROM payments p JOIN deposits d ON d.id=p.deposit_id WHERE p.id=$1`,
      [paymentId],
    );
    return result.rows[0];
  }

  private validateExisting(existing: FundingIntentRow, request: FundWalletDto) {
    if (
      existing.deposit_wallet_id !== request.walletId ||
      Number(existing.payment_amount_minor) !== request.amountMinor ||
      existing.payment_currency !== request.currency
    ) {
      throw new ConflictException('Idempotency key was reused with a different request');
    }
  }

  private toFundingIntent(row: FundingIntentRow) {
    return {
      payment: {
        id: row.payment_id,
        reference: row.payment_reference,
        userId: row.payment_user_id,
        depositId: row.deposit_id,
        amountMinor: Number(row.payment_amount_minor),
        currency: row.payment_currency,
        state: row.payment_state,
      },
      deposit: {
        id: row.deposit_id,
        reference: row.deposit_reference,
        walletId: row.deposit_wallet_id,
        amountMinor: Number(row.deposit_amount_minor),
        currency: row.deposit_currency,
        state: row.deposit_state,
      },
      provider: row.payment_provider_name && row.payment_provider_reference
        ? {
          name: row.payment_provider_name,
          reference: row.payment_provider_reference,
          status: row.payment_provider_status ?? 'PENDING',
        }
        : undefined,
      checkout: row.payment_provider_checkout_url
        ? { url: row.payment_provider_checkout_url }
        : undefined,
    };
  }
}
