import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { DatabaseService } from "../../infrastructure/database/database.service";
import { SellerService } from "../sellers/seller.service";
import { LogisticsProviderRouterService } from "../providers/routing/logistics-provider-router.service";
import { ProviderSecretResolver } from "../providers/security/provider-secret-resolver.service";
import type { LogisticsProviderExecutionConfiguration } from "../providers/interfaces/logistics-provider.interface";
import { executeLogisticsProviderOperation } from "../providers/routing/logistics-provider-operation";

@Injectable()
export class MarketplaceFulfillmentService {
  constructor(
    private readonly database: DatabaseService,
    private readonly sellers: SellerService,
    private readonly logistics: LogisticsProviderRouterService,

    private readonly providerSecretResolver: ProviderSecretResolver,
  ) {}

  private async providerExecutionConfiguration(registration: {
    configuration: {
      id: string;
      config: Record<string, unknown>;
      secretRef: string;
    };
  }): Promise<LogisticsProviderExecutionConfiguration> {
    return {
      id: registration.configuration.id,
      config: registration.configuration.config,
      credentials: await this.providerSecretResolver.resolveAsync(
        registration.configuration.secretRef,
      ),
    };
  }

  async createSellerFulfillment(orderId: string, userId: string) {
    return this.database.withTransaction(async (client) => {
      const sellerId = await this.sellers.getSellerIdByUserId(userId);

      const order = await client.query<{
        id: string;
        status: string;
        customer_id: string;
        customer_address_id: string | null;
        delivery_address_snapshot: Record<string, unknown> | string | null;
      }>(
        `
          SELECT id, status, customer_id, customer_address_id,
                 delivery_address_snapshot
          FROM marketplace_orders
          WHERE id = $1
          FOR UPDATE
        `,
        [orderId],
      );

      if (order.rowCount === 0) {
        throw new NotFoundException("Marketplace order not found");
      }

      const orderRow = order.rows[0];

      if (!["PLACED", "PROCESSING", "FULFILLED"].includes(orderRow.status)) {
        throw new ConflictException("Order is not eligible for fulfillment");
      }
      if (!orderRow.customer_address_id) {
        throw new ConflictException(
          "The order does not have a delivery address selected at checkout",
        );
      }

      const existing = await client.query(
        `
          SELECT id
          FROM marketplace_fulfillments
          WHERE order_id = $1
            AND seller_id = $2
          LIMIT 1
        `,
        [orderId, sellerId],
      );

      if ((existing.rowCount ?? 0) > 0) {
        throw new ConflictException(
          "Fulfillment already exists for this seller and order",
        );
      }

      const items = await client.query<{
        id: string;
        quantity: number;
      }>(
        `
          SELECT id, quantity
          FROM marketplace_order_items
          WHERE order_id = $1
            AND seller_id = $2
          ORDER BY id
        `,
        [orderId, sellerId],
      );

      if (items.rowCount === 0) {
        throw new BadRequestException(
          "Order does not contain items for this seller",
        );
      }

      const deliverySelection = await client.query<{
        quotation_id: string;
        seller_location_id: string;
        provider_configuration_id: string;
        delivery_fee_minor: string | number;
        currency: string;
        origin_snapshot: Record<string, unknown>;
        destination_snapshot: Record<string, unknown>;
      }>(
        `SELECT selection.quotation_id,
                selection.seller_location_id,
                selection.provider_configuration_id,
                selection.delivery_fee_minor,
                selection.currency,
                quotation.origin_snapshot,
                quotation.destination_snapshot
         FROM marketplace_order_delivery_selections selection
         JOIN logistics_quotations quotation
           ON quotation.id = selection.quotation_id
          AND quotation.order_id = selection.order_id
          AND quotation.status = 'CONSUMED'
         WHERE selection.order_id = $1
           AND selection.seller_id = $2
         FOR SHARE OF selection, quotation`,
        [orderId, sellerId],
      );
      const selection = deliverySelection.rows[0];
      if (!selection) {
        throw new ConflictException(
          "A consumed delivery quotation is required for this seller shipment",
        );
      }
      const orderAddress = parseDeliveryAddressSnapshot(
        orderRow.delivery_address_snapshot,
      );
      if (!orderAddress) {
        throw new ConflictException(
          "The order does not contain a valid delivery address snapshot",
        );
      }

      const originSnapshot = toFulfillmentAddressSnapshot(
        selection.origin_snapshot,
      );
      const destinationSnapshot = {
        id: orderRow.customer_address_id,
        recipient_name: orderAddress.recipientName,
        recipient_phone: orderAddress.recipientPhone,
        ...toFulfillmentAddressSnapshot(selection.destination_snapshot),
      };
      const deliveryFeeMinor = Number(selection.delivery_fee_minor);
      if (!Number.isSafeInteger(deliveryFeeMinor) || deliveryFeeMinor < 0) {
        throw new ConflictException(
          "The consumed delivery quotation contains an invalid delivery fee",
        );
      }

      const provider =
        await this.logistics.getProviderRegistrationByConfigurationId(
          selection.provider_configuration_id,
        );

      const fulfillment = await client.query<{ id: string }>(
        `
          INSERT INTO marketplace_fulfillments (
            order_id,
            seller_id,
            provider_configuration_id,
            logistics_quotation_id,
            delivery_fee_minor,
            delivery_currency,
            origin_snapshot,
            destination_snapshot
          )
          VALUES ($1, $2, $3, $4, $5, $6::currency_code,
                  $7::jsonb, $8::jsonb)
          RETURNING id
        `,
        [
          orderId,
          sellerId,
          provider.providerConfigurationId,
          selection.quotation_id,
          deliveryFeeMinor,
          selection.currency,
          JSON.stringify(originSnapshot),
          JSON.stringify(destinationSnapshot),
        ],
      );

      const fulfillmentId = fulfillment.rows[0].id;

      for (const item of items.rows) {
        await client.query(
          `
            INSERT INTO marketplace_fulfillment_items (
              fulfillment_id,
              order_id,
              order_item_id,
              quantity
            )
            VALUES ($1, $2, $3, $4)
          `,
          [fulfillmentId, orderId, item.id, item.quantity],
        );
      }

      return {
        id: fulfillmentId,
        orderId,
        sellerId,
        quotationId: selection.quotation_id,
        deliveryFeeMinor,
        currency: selection.currency,
        status: "PENDING",
      };
    });
  }

  async findSellerFulfillmentOffices(
    orderId: string,
    userId: string,
    radiusKm?: number | null,
  ) {
    const sellerId = await this.sellers.getSellerIdByUserId(userId);

    const fulfillment = await this.database.query<{
      id: string;
      provider_configuration_id: string | null;
      origin_snapshot: {
        address_line1: string;
        address_line2?: string | null;
        city: string;
        state_province?: string | null;
        postal_code?: string | null;
        country_code: string;
        latitude?: number | null;
        longitude?: number | null;
      };
      destination_snapshot: {
        address_line1: string;
        address_line2?: string | null;
        city: string;
        state_province?: string | null;
        postal_code?: string | null;
        country_code: string;
        latitude?: number | null;
        longitude?: number | null;
      };
    }>(
      `
        SELECT
          id,
          provider_configuration_id,
          origin_snapshot,
          destination_snapshot
        FROM marketplace_fulfillments
        WHERE order_id = $1
          AND seller_id = $2
        LIMIT 1
      `,
      [orderId, sellerId],
    );

    if (fulfillment.rowCount === 0) {
      throw new NotFoundException(
        "Fulfillment not found for this seller and order",
      );
    }

    const fulfillmentRow = fulfillment.rows[0];

    if (!fulfillmentRow.provider_configuration_id) {
      throw new BadRequestException(
        "Fulfillment logistics provider configuration is missing",
      );
    }

    const provider =
      await this.logistics.getProviderRegistrationByConfigurationId(
        fulfillmentRow.provider_configuration_id,
      );

    const providerConfiguration =
      await this.providerExecutionConfiguration(provider);
    const result = await executeLogisticsProviderOperation((signal) =>
      provider.provider.findOffices({
        providerConfiguration: { ...providerConfiguration, signal },
        origin: {
          addressLine1: fulfillmentRow.origin_snapshot.address_line1,
          addressLine2: fulfillmentRow.origin_snapshot.address_line2,
          city: fulfillmentRow.origin_snapshot.city,
          stateProvince: fulfillmentRow.origin_snapshot.state_province,
          postalCode: fulfillmentRow.origin_snapshot.postal_code,
          countryCode: fulfillmentRow.origin_snapshot.country_code,
          latitude: fulfillmentRow.origin_snapshot.latitude,
          longitude: fulfillmentRow.origin_snapshot.longitude,
        },
        destination: {
          addressLine1: fulfillmentRow.destination_snapshot.address_line1,
          addressLine2: fulfillmentRow.destination_snapshot.address_line2,
          city: fulfillmentRow.destination_snapshot.city,
          stateProvince: fulfillmentRow.destination_snapshot.state_province,
          postalCode: fulfillmentRow.destination_snapshot.postal_code,
          countryCode: fulfillmentRow.destination_snapshot.country_code,
          latitude: fulfillmentRow.destination_snapshot.latitude,
          longitude: fulfillmentRow.destination_snapshot.longitude,
        },
        radiusKm: radiusKm ?? null,
      }),
    );

    return {
      fulfillmentId: fulfillmentRow.id,
      providerConfigurationId: provider.providerConfigurationId,
      offices: result.offices,
      rawPayload: result.rawPayload,
    };
  }

  async checkSellerFulfillmentServiceability(orderId: string, userId: string) {
    const sellerId = await this.sellers.getSellerIdByUserId(userId);

    const fulfillment = await this.database.query<{
      id: string;
      provider_configuration_id: string | null;
      origin_snapshot: {
        address_line1: string;
        address_line2?: string | null;
        city: string;
        state_province?: string | null;
        postal_code?: string | null;
        country_code: string;
        latitude?: number | null;
        longitude?: number | null;
      };
      destination_snapshot: {
        address_line1: string;
        address_line2?: string | null;
        city: string;
        state_province?: string | null;
        postal_code?: string | null;
        country_code: string;
        latitude?: number | null;
        longitude?: number | null;
      };
    }>(
      `
        SELECT
          id,
          provider_configuration_id,
          origin_snapshot,
          destination_snapshot
        FROM marketplace_fulfillments
        WHERE order_id = $1
          AND seller_id = $2
        LIMIT 1
      `,
      [orderId, sellerId],
    );

    if (fulfillment.rowCount === 0) {
      throw new NotFoundException(
        "Fulfillment not found for this seller and order",
      );
    }

    const fulfillmentRow = fulfillment.rows[0];

    const items = await this.database.query<{
      quantity: number;
    }>(
      `
        SELECT quantity
        FROM marketplace_fulfillment_items
        WHERE fulfillment_id = $1
        ORDER BY id
      `,
      [fulfillmentRow.id],
    );

    if (!fulfillmentRow.provider_configuration_id) {
      throw new BadRequestException(
        "Fulfillment logistics provider configuration is missing",
      );
    }

    const provider =
      await this.logistics.getProviderRegistrationByConfigurationId(
        fulfillmentRow.provider_configuration_id,
      );

    const providerConfiguration =
      await this.providerExecutionConfiguration(provider);
    const result = await executeLogisticsProviderOperation((signal) =>
      provider.provider.checkServiceability({
        providerConfiguration: { ...providerConfiguration, signal },
        origin: {
          addressLine1: fulfillmentRow.origin_snapshot.address_line1,
          addressLine2: fulfillmentRow.origin_snapshot.address_line2,
          city: fulfillmentRow.origin_snapshot.city,
          stateProvince: fulfillmentRow.origin_snapshot.state_province,
          postalCode: fulfillmentRow.origin_snapshot.postal_code,
          countryCode: fulfillmentRow.origin_snapshot.country_code,
          latitude: fulfillmentRow.origin_snapshot.latitude,
          longitude: fulfillmentRow.origin_snapshot.longitude,
        },
        destination: {
          addressLine1: fulfillmentRow.destination_snapshot.address_line1,
          addressLine2: fulfillmentRow.destination_snapshot.address_line2,
          city: fulfillmentRow.destination_snapshot.city,
          stateProvince: fulfillmentRow.destination_snapshot.state_province,
          postalCode: fulfillmentRow.destination_snapshot.postal_code,
          countryCode: fulfillmentRow.destination_snapshot.country_code,
          latitude: fulfillmentRow.destination_snapshot.latitude,
          longitude: fulfillmentRow.destination_snapshot.longitude,
        },
        packages: items.rows.map((item) => ({
          quantity: item.quantity,
        })),
      }),
    );

    return {
      fulfillmentId: fulfillmentRow.id,
      providerConfigurationId: provider.providerConfigurationId,
      serviceable: result.serviceable,
      rawPayload: result.rawPayload,
    };
  }

  async selectSellerFulfillmentOffice(
    orderId: string,
    userId: string,
    providerOfficeId: string,
  ) {
    return this.database.withTransaction(async (client) => {
      const sellerId = await this.sellers.getSellerIdByUserId(userId);

      const fulfillment = await client.query<{
        id: string;
        order_id: string;
        seller_id: string;
        status: string;
        provider_configuration_id: string | null;
        origin_snapshot: {
          address_line1: string;
          address_line2?: string | null;
          city: string;
          state_province?: string | null;
          postal_code?: string | null;
          country_code: string;
          latitude?: number | null;
          longitude?: number | null;
        };
        destination_snapshot: {
          address_line1: string;
          address_line2?: string | null;
          city: string;
          state_province?: string | null;
          postal_code?: string | null;
          country_code: string;
          latitude?: number | null;
          longitude?: number | null;
        };
      }>(
        `
          SELECT
            id,
            order_id,
            seller_id,
            status,
            provider_configuration_id,
            origin_snapshot,
            destination_snapshot
          FROM marketplace_fulfillments
          WHERE order_id = $1
            AND seller_id = $2
          LIMIT 1
          FOR UPDATE
        `,
        [orderId, sellerId],
      );

      if (fulfillment.rowCount === 0) {
        throw new NotFoundException(
          "Fulfillment not found for this seller and order",
        );
      }

      const fulfillmentRow = fulfillment.rows[0];

      if (fulfillmentRow.status !== "PENDING") {
        throw new ConflictException(
          "Fulfillment office can only be selected while the fulfillment is pending",
        );
      }

      if (!fulfillmentRow.provider_configuration_id) {
        throw new BadRequestException(
          "Fulfillment logistics provider configuration is missing",
        );
      }

      const provider =
        await this.logistics.getProviderRegistrationByConfigurationId(
          fulfillmentRow.provider_configuration_id,
        );

      const providerConfiguration =
        await this.providerExecutionConfiguration(provider);
      const result = await executeLogisticsProviderOperation((signal) =>
        provider.provider.findOffices({
          providerConfiguration: { ...providerConfiguration, signal },
          origin: {
            addressLine1: fulfillmentRow.origin_snapshot.address_line1,
            addressLine2: fulfillmentRow.origin_snapshot.address_line2,
            city: fulfillmentRow.origin_snapshot.city,
            stateProvince: fulfillmentRow.origin_snapshot.state_province,
            postalCode: fulfillmentRow.origin_snapshot.postal_code,
            countryCode: fulfillmentRow.origin_snapshot.country_code,
            latitude: fulfillmentRow.origin_snapshot.latitude,
            longitude: fulfillmentRow.origin_snapshot.longitude,
          },
          destination: {
            addressLine1: fulfillmentRow.destination_snapshot.address_line1,
            addressLine2: fulfillmentRow.destination_snapshot.address_line2,
            city: fulfillmentRow.destination_snapshot.city,
            stateProvince: fulfillmentRow.destination_snapshot.state_province,
            postalCode: fulfillmentRow.destination_snapshot.postal_code,
            countryCode: fulfillmentRow.destination_snapshot.country_code,
            latitude: fulfillmentRow.destination_snapshot.latitude,
            longitude: fulfillmentRow.destination_snapshot.longitude,
          },
          radiusKm: null,
        }),
      );

      const selectedOffice = result.offices.find(
        (office) => office.providerOfficeId === providerOfficeId,
      );

      if (!selectedOffice) {
        throw new NotFoundException("Selected logistics office was not found");
      }

      if (!selectedOffice.pickupAvailable) {
        throw new BadRequestException(
          "Selected logistics office does not support pickup",
        );
      }

      await client.query(
        `
          UPDATE marketplace_fulfillments
          SET
            selected_office_id = $1,
            selected_office_snapshot = $2::jsonb,
            status = 'READY_FOR_FULFILLMENT',
            updated_at = now()
          WHERE id = $3
        `,
        [
          selectedOffice.providerOfficeId,
          JSON.stringify(selectedOffice),
          fulfillmentRow.id,
        ],
      );

      return {
        fulfillmentId: fulfillmentRow.id,
        orderId: fulfillmentRow.order_id,
        sellerId: fulfillmentRow.seller_id,
        providerConfigurationId: provider.providerConfigurationId,
        selectedOfficeId: selectedOffice.providerOfficeId,
        selectedOffice,
        status: "READY_FOR_FULFILLMENT",
      };
    });
  }

  async bookSellerFulfillment(orderId: string, userId: string) {
    // Claim the booking in a short transaction. Never hold a database
    // transaction open while waiting for an external logistics provider.
    const booking = await this.database.withTransaction(async (client) => {
      const sellerId = await this.sellers.getSellerIdByUserId(userId);

      const fulfillment = await client.query<{
        id: string;
        order_id: string;
        seller_id: string;
        status: string;
        provider_configuration_id: string | null;
        tracking_reference: string | null;
        booking_idempotency_key: string | null;
        booking_started_at: Date | string | null;
        booking_recovery_token: string | null;
        booking_recovery_claimed_at: Date | string | null;
        origin_snapshot: {
          address_line1: string;
          address_line2?: string | null;
          city: string;
          state_province?: string | null;
          postal_code?: string | null;
          country_code: string;
          latitude?: number | null;
          longitude?: number | null;
        };
        destination_snapshot: {
          address_line1: string;
          address_line2?: string | null;
          city: string;
          state_province?: string | null;
          postal_code?: string | null;
          country_code: string;
          latitude?: number | null;
          longitude?: number | null;
        };
        selected_office_id: string | null;
        selected_office_snapshot: {
          providerOfficeId: string;
          name: string;
          address: {
            addressLine1: string;
            addressLine2?: string | null;
            city: string;
            stateProvince?: string | null;
            postalCode?: string | null;
            countryCode: string;
            latitude?: number | null;
            longitude?: number | null;
          };
          distanceKm?: number | null;
          phone?: string | null;
          pickupAvailable: boolean;
          deliveryAvailable: boolean;
          metadata?: Record<string, unknown>;
        } | null;
      }>(
        `
          SELECT
            id,
            order_id,
            seller_id,
            status,
            provider_configuration_id,
            tracking_reference,
            booking_idempotency_key,
            booking_started_at,
            booking_recovery_token,
            booking_recovery_claimed_at,
            origin_snapshot,
            destination_snapshot,
            selected_office_id,
            selected_office_snapshot
          FROM marketplace_fulfillments
          WHERE order_id = $1
            AND seller_id = $2
          LIMIT 1
          FOR UPDATE
        `,
        [orderId, sellerId],
      );

      if (fulfillment.rowCount === 0) {
        throw new NotFoundException(
          "Fulfillment not found for this seller and order",
        );
      }

      const row = fulfillment.rows[0];

      if (row.status === "BOOKED") {
        throw new ConflictException("Fulfillment shipment is already booked");
      }

      if (
        row.status !== "READY_FOR_FULFILLMENT" &&
        row.status !== "BOOKING_IN_PROGRESS"
      ) {
        throw new ConflictException(
          "Fulfillment shipment can only be booked when it is ready for fulfillment",
        );
      }

      if (!row.provider_configuration_id) {
        throw new BadRequestException(
          "Fulfillment logistics provider configuration is missing",
        );
      }

      if (!row.selected_office_id || !row.selected_office_snapshot) {
        throw new BadRequestException(
          "A logistics pickup office must be selected before booking",
        );
      }

      const idempotencyKey =
        row.booking_idempotency_key ?? `chimzo-fulfillment-${row.id}`;
      let recoveryToken: string | null = null;

      if (row.status === "BOOKING_IN_PROGRESS") {
        const startedAt = row.booking_started_at
          ? new Date(row.booking_started_at).getTime()
          : 0;

        const recoveryWindowMs = 5 * 60 * 1000;
        const isStale =
          !Number.isFinite(startedAt) ||
          startedAt <= 0 ||
          Date.now() - startedAt >= recoveryWindowMs;

        if (!isStale) {
          throw new ConflictException(
            "Shipment booking is already in progress. Retry after the recovery window if the result remains uncertain.",
          );
        }

        const claimedAt = row.booking_recovery_claimed_at
          ? new Date(row.booking_recovery_claimed_at).getTime()
          : 0;
        const claimIsActive =
          Number.isFinite(claimedAt) &&
          claimedAt > 0 &&
          Date.now() - claimedAt < recoveryWindowMs;

        if (claimIsActive) {
          throw new ConflictException(
            "Shipment recovery is already claimed. Retry after the recovery lease expires.",
          );
        }

        recoveryToken = randomUUID();

        // Reuse the exact same key on recovery. Do not create a new
        // provider-side shipment identity for the same fulfillment.
      }

      const items = await client.query<{ quantity: number }>(
        `
          SELECT quantity
          FROM marketplace_fulfillment_items
          WHERE fulfillment_id = $1
          ORDER BY id
        `,
        [row.id],
      );

      if (items.rowCount === 0) {
        throw new BadRequestException("Fulfillment does not contain any items");
      }

      await client.query(
        `
          UPDATE marketplace_fulfillments
          SET
            status = 'BOOKING_IN_PROGRESS',
            booking_idempotency_key = $1,
            booking_started_at = now(),
            booking_recovery_token = $3::uuid,
            booking_recovery_claimed_at =
              CASE WHEN $3::uuid IS NULL THEN NULL ELSE now() END,
            updated_at = now()
          WHERE id = $2
        `,
        [idempotencyKey, row.id, recoveryToken],
      );

      return {
        fulfillment: row,
        sellerId,
        idempotencyKey,
        recoveryToken,
        items: items.rows,
      };
    });

    const row = booking.fulfillment;
    const provider =
      await this.logistics.getProviderRegistrationByConfigurationId(
        row.provider_configuration_id!,
      );

    let result: Awaited<ReturnType<typeof provider.provider.bookShipment>>;

    if (row.status === "BOOKING_IN_PROGRESS") {
      // Never blindly repeat a potentially successful external booking.
      // Providers without lookup support remain safely unresolved.
      if (!provider.provider.lookupBooking) {
        throw new ConflictException(
          "The logistics provider cannot reconcile the previous booking. The fulfillment remains in progress for manual or provider-specific recovery.",
        );
      }

      let lookup: Awaited<
        ReturnType<NonNullable<typeof provider.provider.lookupBooking>>
      >;

      try {
        const providerConfiguration =
          await this.providerExecutionConfiguration(provider);
        lookup = await executeLogisticsProviderOperation((signal) =>
          provider.provider.lookupBooking!({
            providerConfiguration: { ...providerConfiguration, signal },
            idempotencyKey: booking.idempotencyKey,
          }),
        );
      } catch {
        throw new ConflictException(
          "Shipment booking outcome remains unknown. No new booking was attempted; retry reconciliation later.",
        );
      }

      if (lookup.status === "UNKNOWN") {
        throw new ConflictException(
          "Shipment booking outcome remains unknown. No new booking was attempted; retry reconciliation later.",
        );
      }

      if (lookup.status === "FOUND") {
        result = {
          trackingReference: lookup.trackingReference,
          rawPayload: lookup.rawPayload,
        };
      } else {
        // Only an explicit NOT_FOUND allows another booking attempt.
        // The exact original key is retained.
        try {
          const providerConfiguration =
            await this.providerExecutionConfiguration(provider);
          result = await executeLogisticsProviderOperation((signal) =>
            provider.provider.bookShipment({
              providerConfiguration: { ...providerConfiguration, signal },
              idempotencyKey: booking.idempotencyKey,
              origin: {
                addressLine1: row.origin_snapshot.address_line1,
                addressLine2: row.origin_snapshot.address_line2,
                city: row.origin_snapshot.city,
                stateProvince: row.origin_snapshot.state_province,
                postalCode: row.origin_snapshot.postal_code,
                countryCode: row.origin_snapshot.country_code,
                latitude: row.origin_snapshot.latitude,
                longitude: row.origin_snapshot.longitude,
              },
              destination: {
                addressLine1: row.destination_snapshot.address_line1,
                addressLine2: row.destination_snapshot.address_line2,
                city: row.destination_snapshot.city,
                stateProvince: row.destination_snapshot.state_province,
                postalCode: row.destination_snapshot.postal_code,
                countryCode: row.destination_snapshot.country_code,
                latitude: row.destination_snapshot.latitude,
                longitude: row.destination_snapshot.longitude,
              },
              packages: booking.items.map((item) => ({
                quantity: item.quantity,
              })),
              selectedOffice: row.selected_office_snapshot!,
            }),
          );
        } catch {
          throw new ConflictException(
            "Shipment booking outcome is uncertain. The booking key has been retained for safe recovery.",
          );
        }
      }
    } else {
      try {
        const providerConfiguration =
          await this.providerExecutionConfiguration(provider);
        result = await executeLogisticsProviderOperation((signal) =>
          provider.provider.bookShipment({
            providerConfiguration: { ...providerConfiguration, signal },
            idempotencyKey: booking.idempotencyKey,
            origin: {
              addressLine1: row.origin_snapshot.address_line1,
              addressLine2: row.origin_snapshot.address_line2,
              city: row.origin_snapshot.city,
              stateProvince: row.origin_snapshot.state_province,
              postalCode: row.origin_snapshot.postal_code,
              countryCode: row.origin_snapshot.country_code,
              latitude: row.origin_snapshot.latitude,
              longitude: row.origin_snapshot.longitude,
            },
            destination: {
              addressLine1: row.destination_snapshot.address_line1,
              addressLine2: row.destination_snapshot.address_line2,
              city: row.destination_snapshot.city,
              stateProvince: row.destination_snapshot.state_province,
              postalCode: row.destination_snapshot.postal_code,
              countryCode: row.destination_snapshot.country_code,
              latitude: row.destination_snapshot.latitude,
              longitude: row.destination_snapshot.longitude,
            },
            packages: booking.items.map((item) => ({
              quantity: item.quantity,
            })),
            selectedOffice: row.selected_office_snapshot!,
          }),
        );
      } catch {
        // The provider may have created the shipment before the connection
        // failed. Keep BOOKING_IN_PROGRESS for later reconciliation.
        throw new ConflictException(
          "Shipment booking outcome is uncertain. The booking key has been retained for safe recovery.",
        );
      }
    }

    // Persist the provider result in a separate, short transaction.
    // If persistence fails, the retained key allows safe recovery with a
    // provider that honors idempotency keys.
    await this.database.withTransaction(async (client) => {
      const update = await client.query(
        `
          UPDATE marketplace_fulfillments
          SET
            tracking_reference = $1,
            status = 'BOOKED',
            booking_started_at = NULL,
            booking_recovery_token = NULL,
            booking_recovery_claimed_at = NULL,
            updated_at = now()
          WHERE id = $2
            AND status = 'BOOKING_IN_PROGRESS'
            AND booking_idempotency_key = $3
            AND booking_recovery_token IS NOT DISTINCT FROM $4::uuid
        `,
        [
          result.trackingReference ?? null,
          row.id,
          booking.idempotencyKey,
          booking.recoveryToken,
        ],
      );

      if (update.rowCount !== 1) {
        throw new ConflictException(
          "The shipment provider returned a booking result, but the fulfillment could not be finalized. The booking key has been retained for recovery.",
        );
      }
    });

    return {
      fulfillmentId: row.id,
      orderId: row.order_id,
      sellerId: row.seller_id,
      providerConfigurationId: provider.providerConfigurationId,
      trackingReference: result.trackingReference ?? null,
      status: "BOOKED",
    };
  }

  async trackSellerFulfillment(orderId: string, userId: string) {
    const sellerId = await this.sellers.getSellerIdByUserId(userId);

    const result = await this.database.query<{
      id: string;
      order_id: string;
      status: string;
      provider_configuration_id: string | null;
      tracking_reference: string | null;
    }>(
      `SELECT id, order_id, status, provider_configuration_id,
              tracking_reference
       FROM marketplace_fulfillments
       WHERE order_id = $1 AND seller_id = $2
       LIMIT 1`,
      [orderId, sellerId],
    );

    const fulfillment = result.rows[0];
    if (!fulfillment) {
      throw new NotFoundException("Fulfillment not found for this seller");
    }

    return this.trackFulfillmentRecord(orderId, fulfillment);
  }

  private async trackFulfillmentRecord(
    orderId: string,
    fulfillment: {
      id: string;
      order_id: string;
      status: string;
      provider_configuration_id: string | null;
      tracking_reference: string | null;
    },
  ) {
    if (fulfillment.status === "CANCELLED") {
      throw new ConflictException("Cancelled shipments cannot be tracked");
    }

    if (fulfillment.status === "DELIVERED" || fulfillment.status === "FAILED") {
      throw new ConflictException(
        "Tracking is unavailable for a terminal fulfillment",
      );
    }

    if (
      !fulfillment.provider_configuration_id ||
      !fulfillment.tracking_reference
    ) {
      throw new ConflictException(
        "Shipment must be booked before tracking is available",
      );
    }

    const registration =
      await this.logistics.getProviderRegistrationByConfigurationId(
        fulfillment.provider_configuration_id,
      );

    const providerConfiguration =
      await this.providerExecutionConfiguration(registration);
    const tracking = await executeLogisticsProviderOperation((signal) =>
      registration.provider.trackShipment({
        providerConfiguration: { ...providerConfiguration, signal },
        trackingReference: fulfillment.tracking_reference!,
      }),
    );

    const allowedStatuses = new Set([
      "BOOKED",
      "PICKED_UP",
      "IN_TRANSIT",
      "OUT_FOR_DELIVERY",
      "DELIVERED",
      "FAILED",
      "RETURNED",
      "UNKNOWN",
    ]);

    const validEvents = tracking.events
      .filter(
        (event) =>
          allowedStatuses.has(event.status) &&
          Number.isFinite(Date.parse(event.occurredAt)),
      )
      .sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt));

    const statusFromEvent: Record<string, string | null> = {
      BOOKED: "BOOKED",
      PICKED_UP: "PICKED_UP",
      IN_TRANSIT: "IN_TRANSIT",
      OUT_FOR_DELIVERY: "IN_TRANSIT",
      DELIVERED: "DELIVERED",
      FAILED: "FAILED",
      RETURNED: null,
      UNKNOWN: null,
    };

    // Only the newest valid event may determine a status transition.
    // Do not fall back to an older event when the newest maps to null.
    const newestEvent = validEvents[validEvents.length - 1];
    const nextStatus = newestEvent ? statusFromEvent[newestEvent.status] : null;

    let skippedStatus: string | null | undefined = undefined;

    await this.database.withTransaction(async (client) => {
      // Lock and re-read the current status after the provider request.
      // Cancellation or another terminal transition may have happened
      // while the external tracking request was in flight.
      const locked = await client.query<{ status: string }>(
        `SELECT status
         FROM marketplace_fulfillments
         WHERE id = $1
         FOR UPDATE`,
        [fulfillment.id],
      );

      const currentStatus = locked.rows[0]?.status;

      if (
        !currentStatus ||
        ["CANCELLED", "DELIVERED", "FAILED"].includes(currentStatus)
      ) {
        skippedStatus = currentStatus ?? null;
        return;
      }

      for (const event of validEvents) {
        await client.query(
          `INSERT INTO marketplace_fulfillment_tracking_events
             (fulfillment_id, provider_event_id, status, provider_status,
              description, location, occurred_at, metadata, raw_payload)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb)
           ON CONFLICT (fulfillment_id, provider_event_id)
             WHERE provider_event_id IS NOT NULL DO NOTHING`,
          [
            fulfillment.id,
            event.providerEventId ?? null,
            event.status,
            event.providerStatus ?? null,
            event.description ?? null,
            event.location ?? null,
            event.occurredAt,
            JSON.stringify(event.metadata ?? {}),
            JSON.stringify(tracking.rawPayload ?? null),
          ],
        );
      }

      if (validEvents.some((event) => event.status === "DELIVERED")) {
        // Record the earliest provider delivery event and snapshot the
        // currently configured customer complaint window.
        await client.query(
          `UPDATE marketplace_fulfillments fulfillment
           SET customer_delivered_at = delivery.delivered_at,
               customer_complaint_deadline_at =
                 delivery.delivered_at
                 + make_interval(hours => policy.complaint_window_hours),
               updated_at = now()
           FROM (
             SELECT MIN(occurred_at) AS delivered_at
             FROM marketplace_fulfillment_tracking_events
             WHERE fulfillment_id = $1
               AND status = 'DELIVERED'
           ) delivery
           CROSS JOIN marketplace_order_policy_settings policy
           WHERE fulfillment.id = $1
             AND delivery.delivered_at IS NOT NULL
             AND (
               fulfillment.customer_delivered_at IS NULL
               OR delivery.delivered_at < fulfillment.customer_delivered_at
             )
             AND policy.id = true`,
          [fulfillment.id],
        );
      }
      if (!nextStatus) {
        return;
      }

      await client.query(
        `UPDATE marketplace_fulfillments
         SET status = $2::marketplace_fulfillment_status,
             updated_at = now()
         WHERE id = $1
           AND status NOT IN (
             'CANCELLED', 'DELIVERED', 'FAILED'
           )
           AND CASE status
             WHEN 'PENDING' THEN 0
             WHEN 'READY_FOR_FULFILLMENT' THEN 1
             WHEN 'BOOKED' THEN 2
             WHEN 'PICKED_UP' THEN 3
             WHEN 'IN_TRANSIT' THEN 4
             ELSE 0
           END
           < CASE $2::marketplace_fulfillment_status
             WHEN 'PENDING' THEN 0
             WHEN 'READY_FOR_FULFILLMENT' THEN 1
             WHEN 'BOOKED' THEN 2
             WHEN 'PICKED_UP' THEN 3
             WHEN 'IN_TRANSIT' THEN 4
             WHEN 'DELIVERED' THEN 5
             WHEN 'FAILED' THEN 5
             ELSE 0
           END`,
        [fulfillment.id, nextStatus],
      );
    });

    if (skippedStatus !== undefined) {
      if (skippedStatus === null) {
        throw new NotFoundException("Fulfillment not found for this seller");
      }

      if (skippedStatus === "CANCELLED") {
        throw new ConflictException("Cancelled shipments cannot be tracked");
      }

      throw new ConflictException(
        "Tracking is unavailable for a terminal fulfillment",
      );
    }

    return {
      fulfillmentId: fulfillment.id,
      orderId,
      trackingReference: fulfillment.tracking_reference,
      providerStatus: tracking.status,
      events: tracking.events,
    };
  }

  async reconcileTrackingBatch(batchSize: number): Promise<{
    selected: number;
    succeeded: number;
    failed: number;
  }> {
    if (!Number.isSafeInteger(batchSize) || batchSize < 1 || batchSize > 100) {
      throw new BadRequestException(
        "Tracking batch size must be between 1 and 100",
      );
    }

    const result = await this.database.query<{
      id: string;
      order_id: string;
      status: string;
      provider_configuration_id: string | null;
      tracking_reference: string | null;
    }>(
      `SELECT id, order_id, status, provider_configuration_id,
              tracking_reference
       FROM marketplace_fulfillments
       WHERE status IN ('BOOKED', 'PICKED_UP', 'IN_TRANSIT')
         AND provider_configuration_id IS NOT NULL
         AND tracking_reference IS NOT NULL
         AND btrim(tracking_reference) <> ''
       ORDER BY updated_at ASC, id ASC
       LIMIT $1`,
      [batchSize],
    );

    let succeeded = 0;
    let failed = 0;

    // Process sequentially to avoid flooding configured logistics providers.
    // Each shipment is isolated so a single provider failure cannot stop the batch.
    for (const fulfillment of result.rows) {
      try {
        await this.trackFulfillmentRecord(fulfillment.order_id, fulfillment);
        succeeded += 1;
      } catch {
        failed += 1;
      }
    }

    return {
      selected: result.rows.length,
      succeeded,
      failed,
    };
  }

  async getCustomerTrackingHistory(orderId: string, userId: string) {
    const result = await this.database.query<{
      order_id: string;
      fulfillment_id: string | null;
      fulfillment_status: string | null;
      tracking_reference: string | null;
      event_id: string | null;
      event_status: string | null;
      provider_status: string | null;
      description: string | null;
      location: string | null;
      occurred_at: Date | string | null;
    }>(
      `SELECT
         o.id AS order_id,
         f.id AS fulfillment_id,
         f.status AS fulfillment_status,
         f.tracking_reference,
         e.id AS event_id,
         e.status AS event_status,
         e.provider_status,
         e.description,
         e.location,
         e.occurred_at
       FROM marketplace_orders o
       LEFT JOIN marketplace_fulfillments f
         ON f.order_id = o.id
       LEFT JOIN marketplace_fulfillment_tracking_events e
         ON e.fulfillment_id = f.id
       WHERE o.id = $1
         AND o.customer_id = $2
       ORDER BY
         f.created_at ASC NULLS LAST,
         e.occurred_at ASC NULLS LAST,
         e.id ASC`,
      [orderId, userId],
    );

    // Return the same not-found response for nonexistent orders and orders
    // owned by another customer, preventing order-existence disclosure.
    if (result.rows.length === 0) {
      throw new NotFoundException("Order not found");
    }

    const fulfillments = new Map<
      string,
      {
        fulfillmentId: string;
        status: string;
        trackingReference: string | null;
        events: Array<{
          status: string;
          providerStatus: string | null;
          description: string | null;
          location: string | null;
          occurredAt: Date | string;
        }>;
      }
    >();

    for (const row of result.rows) {
      if (!row.fulfillment_id || !row.fulfillment_status) {
        continue;
      }

      let fulfillment = fulfillments.get(row.fulfillment_id);

      if (!fulfillment) {
        fulfillment = {
          fulfillmentId: row.fulfillment_id,
          status: row.fulfillment_status,
          trackingReference: row.tracking_reference,
          events: [],
        };
        fulfillments.set(row.fulfillment_id, fulfillment);
      }

      if (row.event_id && row.event_status && row.occurred_at) {
        fulfillment.events.push({
          status: row.event_status,
          providerStatus: row.provider_status,
          description: row.description,
          location: row.location,
          occurredAt: row.occurred_at,
        });
      }
    }

    return {
      orderId: result.rows[0].order_id,
      fulfillments: Array.from(fulfillments.values()),
    };
  }

  async getSellerFulfillment(orderId: string, userId: string) {
    const sellerId = await this.sellers.getSellerIdByUserId(userId);

    const fulfillment = await this.database.query<{
      id: string;
      order_id: string;
      seller_id: string;
      status: string;
      provider_configuration_id: string | null;
      logistics_quotation_id: string | null;
      delivery_fee_minor: string | number;
      delivery_currency: string | null;
      provider_name: string | null;
      tracking_reference: string | null;
      origin_snapshot: unknown;
      destination_snapshot: unknown;
      selected_office_id: string | null;
      selected_office_snapshot: {
        providerOfficeId: string;
        name: string;
        address: {
          addressLine1: string;
          addressLine2?: string | null;
          city: string;
          stateProvince?: string | null;
          postalCode?: string | null;
          countryCode: string;
          latitude?: number | null;
          longitude?: number | null;
        };
        distanceKm?: number | null;
        phone?: string | null;
        pickupAvailable: boolean;
        deliveryAvailable: boolean;
        metadata?: Record<string, unknown>;
      } | null;
      created_at: Date;
      updated_at: Date;
    }>(
      `
        SELECT
          fulfillment.id,
          fulfillment.order_id,
          fulfillment.seller_id,
          fulfillment.status,
          fulfillment.provider_configuration_id,
          fulfillment.logistics_quotation_id,
          fulfillment.delivery_fee_minor,
          fulfillment.delivery_currency,
          provider.name AS provider_name,
          fulfillment.tracking_reference,
          fulfillment.origin_snapshot,
          fulfillment.destination_snapshot,
          fulfillment.selected_office_id,
          fulfillment.selected_office_snapshot,
          fulfillment.created_at,
          fulfillment.updated_at
        FROM marketplace_fulfillments fulfillment
        LEFT JOIN provider_configurations configuration
          ON configuration.id = fulfillment.provider_configuration_id
        LEFT JOIN api_providers provider
          ON provider.id = configuration.provider_id
        WHERE fulfillment.order_id = $1
          AND fulfillment.seller_id = $2
        LIMIT 1
      `,
      [orderId, sellerId],
    );

    if (fulfillment.rowCount === 0) {
      throw new NotFoundException(
        "Fulfillment not found for this seller and order",
      );
    }

    const fulfillmentRow = fulfillment.rows[0];

    const items = await this.database.query<{
      id: string;
      order_item_id: string;
      quantity: number;
    }>(
      `
        SELECT
          id,
          order_item_id,
          quantity
        FROM marketplace_fulfillment_items
        WHERE fulfillment_id = $1
        ORDER BY id
      `,
      [fulfillmentRow.id],
    );

    return {
      ...fulfillmentRow,
      items: items.rows,
    };
  }
}

function parseDeliveryAddressSnapshot(
  value: Record<string, unknown> | string | null,
): {
  recipientName: string;
  recipientPhone: string;
} | null {
  let snapshot: Record<string, unknown> | null;
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      snapshot =
        parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)
          ? (parsed as Record<string, unknown>)
          : null;
    } catch {
      return null;
    }
  } else {
    snapshot = value;
  }
  if (
    !snapshot ||
    typeof snapshot.recipientName !== "string" ||
    typeof snapshot.recipientPhone !== "string"
  ) {
    return null;
  }
  return {
    recipientName: snapshot.recipientName,
    recipientPhone: snapshot.recipientPhone,
  };
}

function toFulfillmentAddressSnapshot(
  value: Record<string, unknown>,
): Record<string, unknown> {
  for (const key of ["addressLine1", "city", "countryCode"] as const) {
    if (typeof value[key] !== "string" || value[key] === "") {
      throw new ConflictException(
        "The consumed delivery quotation contains an invalid address snapshot",
      );
    }
  }
  return {
    address_line1: value.addressLine1,
    address_line2:
      typeof value.addressLine2 === "string" ? value.addressLine2 : null,
    city: value.city,
    state_province:
      typeof value.stateProvince === "string" ? value.stateProvince : null,
    postal_code: typeof value.postalCode === "string" ? value.postalCode : null,
    country_code: value.countryCode,
    latitude: typeof value.latitude === "number" ? value.latitude : null,
    longitude: typeof value.longitude === "number" ? value.longitude : null,
  };
}
