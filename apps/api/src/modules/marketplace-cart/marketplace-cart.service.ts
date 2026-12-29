import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash } from 'crypto';
import type { PoolClient } from 'pg';
import type { CurrencyCode } from '@nigeria-vtu-platform/shared';
import { DatabaseService } from '../../infrastructure/database/database.service';
import {
  MarketplacePriceResolver,
  type MarketplaceResolvedPrice,
  type MarketplaceResolvedVariantPrice,
} from '../marketplace-orders/marketplace-price-resolver.service';
import { MarketplaceOrderService } from '../marketplace-orders/marketplace-order.service';
import { LogisticsProviderRouterService } from '../providers/routing/logistics-provider-router.service';
import { LogisticsQuotationLifecycleService } from '../providers/routing/logistics-quotation-lifecycle.service';
import type { LogisticsLocation } from '../providers/interfaces/logistics-provider.interface';
import type { AddMarketplaceCartItemDto } from './dto/add-marketplace-cart-item.dto';
import type { MarketplaceDeliveryQuoteSelectionDto } from './dto/checkout-marketplace-cart.dto';

interface CartRow {
  id: string;
  pending_order_id?: string | null;
  created_at: Date;
  updated_at: Date;
}

interface CartItemRow {
  id: string;
  product_id: string;
  seller_id: string;
  product_name: string;
  store_name: string;
  product_image_url: string | null;
  variant_id: string | null;
  quantity: number;
  created_at: Date;
  updated_at: Date;
  product_available: boolean;
  has_variants: boolean;
  variant_exists: boolean;
  variant_enabled: boolean | null;
  price_configured: boolean;
  available_quantity: number | string;
  media_id: string | null;
}

interface CartVariantAttributeRow {
  attribute_id: string;
  attribute_code: string;
  attribute_name: string;
  value_id: string;
  value_code: string;
  value: string;
}

interface CartItemProductAttributeSelectionRow {
  cart_item_id: string;
  attribute_id: string;
  attribute_code: string;
  attribute_name: string;
  value_id: string;
  value_code: string;
  value: string;
}

export interface CartItemProductAttributeSelection {
  attributeId: string;
  attributeCode: string;
  attributeName: string;
  values: Array<{
    valueId: string;
    valueCode: string;
    value: string;
  }>;
}

interface CartItemResult extends CartItemRow {
  price: MarketplaceResolvedPrice | MarketplaceResolvedVariantPrice | null;
  attributes: CartVariantAttributeRow[];
  productAttributeSelections: CartItemProductAttributeSelection[];
  unavailableReason: string | null;
}

interface CheckoutCartItemRow {
  cartItemId: string;
  productId: string;
  sellerId: string;
  variantId: string | null;
  quantity: number;
  selectionSignature: string;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface MarketplaceCartResponse {
  id: string | null;
  pendingOrderId?: string | null;
  pendingOrder?: {
    id: string;
    orderNumber: string;
    status: string;
    currency: string;
    deliveryFeeMinor: number;
    totalMinor: number;
    paymentStatus: string | null;
  } | null;
  createdAt?: Date;
  updatedAt?: Date;
  items: Array<{
    id: string;
    productId: string;
    sellerId: string;
    productName: string;
    sellerName: string;
    variantId: string | null;
    sku: string | null;
    variantAttributes: Array<{
      attributeId: string;
      attributeCode: string;
      attributeName: string;
      valueId: string;
      valueCode: string;
      value: string;
    }>;
    productAttributeSelections: Array<{
      attributeId: string;
      attributeCode: string;
      attributeName: string;
      values: Array<{
        valueId: string;
        valueCode: string;
        value: string;
      }>;
    }>;
    quantity: number;
    availableQuantity: number;
    unitPriceMinor: number | null;
    lineTotalMinor: number | null;
    currency: string | null;
    imageUrl: string | null;
    isAvailable: boolean;
    unavailableReason: string | null;
    createdAt: Date;
    updatedAt: Date;
  }>;
  totals: Array<{
    currency: string;
    subtotalMinor: number;
    totalMinor: number;
  }>;
}

@Injectable()
export class MarketplaceCartService {
  constructor(
    private readonly database: DatabaseService,
    private readonly prices: MarketplacePriceResolver,
    private readonly orders: MarketplaceOrderService,
    private readonly logistics: LogisticsProviderRouterService,
    private readonly quotations: LogisticsQuotationLifecycleService,
  ) {}

  async getMarketplaceOrderPolicy() {
    return this.database.withTransaction(async (client) => {
      const result = await client.query<{
        complaint_window_hours: number;
        return_dispatch_working_days: number;
        updated_at: Date;
      }>(
        `SELECT complaint_window_hours,
                return_dispatch_working_days,
                updated_at
         FROM marketplace_order_policy_settings
         WHERE id = true`,
      );

      const policy = result.rows[0];
      if (!policy) {
        throw new Error('Marketplace order policy settings are not initialized');
      }

      return {
        complaintWindowHours: policy.complaint_window_hours,
        returnDispatchWorkingDays: policy.return_dispatch_working_days,
        updatedAt: new Date(policy.updated_at).toISOString(),
      };
    });
  }

  async updateMarketplaceOrderPolicy(
    userId: string,
    input: {
      complaintWindowHours?: number;
      returnDispatchWorkingDays?: number;
    },
  ) {
    const hasComplaintWindow =
      input.complaintWindowHours !== undefined;
    const hasReturnWindow =
      input.returnDispatchWorkingDays !== undefined;

    if (!hasComplaintWindow && !hasReturnWindow) {
      throw new BadRequestException('At least one policy setting is required');
    }

    if (
      hasComplaintWindow &&
      (!Number.isInteger(input.complaintWindowHours) ||
        input.complaintWindowHours! < 1 ||
        input.complaintWindowHours! > 720)
    ) {
      throw new BadRequestException(
        'Complaint window must be between 1 and 720 hours',
      );
    }

    if (
      hasReturnWindow &&
      (!Number.isInteger(input.returnDispatchWorkingDays) ||
        input.returnDispatchWorkingDays! < 1 ||
        input.returnDispatchWorkingDays! > 60)
    ) {
      throw new BadRequestException(
        'Return dispatch period must be between 1 and 60 working days',
      );
    }

    return this.database.withTransaction(async (client) => {
      const result = await client.query<{
        complaint_window_hours: number;
        return_dispatch_working_days: number;
        updated_at: Date;
      }>(
        `UPDATE marketplace_order_policy_settings
         SET complaint_window_hours =
               COALESCE($1, complaint_window_hours),
             return_dispatch_working_days =
               COALESCE($2, return_dispatch_working_days),
             updated_by_user_id = $3,
             updated_at = now()
         WHERE id = true
         RETURNING complaint_window_hours,
                   return_dispatch_working_days,
                   updated_at`,
        [
          hasComplaintWindow ? input.complaintWindowHours : null,
          hasReturnWindow ? input.returnDispatchWorkingDays : null,
          userId,
        ],
      );

      const policy = result.rows[0];
      if (!policy) {
        throw new Error('Marketplace order policy settings are not initialized');
      }

      return {
        complaintWindowHours: policy.complaint_window_hours,
        returnDispatchWorkingDays: policy.return_dispatch_working_days,
        updatedAt: new Date(policy.updated_at).toISOString(),
      };
    });
  }
  async getCart(userId: string): Promise<MarketplaceCartResponse> {
    return this.database.withTransaction((client) =>
      this.getCartInTransaction(client, userId),
    );
  }

  private createProductAttributeSelectionSignature(
    selections: Array<{ attributeId: string; valueIds: string[] }>,
  ): string {
    const canonical = selections
      .map((selection) => ({
        attributeId: selection.attributeId,
        valueIds: [...selection.valueIds].sort(),
      }))
      .sort((a, b) => a.attributeId.localeCompare(b.attributeId));

    return createHash('sha256')
      .update(JSON.stringify(canonical))
      .digest('hex');
  }

  private async validateProductAttributeSelections(
    client: any,
    productId: string,
    selections: Array<{ attributeId: string; valueIds: string[] }> = [],
  ): Promise<Array<{ attributeId: string; valueIds: string[] }>> {
    const result = await client.query(
      `SELECT attribute.id AS "attributeId",
              attribute.attribute_type AS "attributeType",
              assignment.customer_selectable AS "customerSelectable",
              assignment.customer_selection_required AS "customerSelectionRequired",
              attribute.variant_defining AS "variantDefining",
              attribute_value.id AS "valueId"
       FROM marketplace_product_attribute_assignments assignment
       JOIN marketplace_product_attributes attribute
         ON attribute.id = assignment.attribute_id
        AND attribute.category_id = assignment.category_id
       LEFT JOIN marketplace_product_attribute_assignment_values assignment_value
         ON assignment_value.product_id = assignment.product_id
        AND assignment_value.attribute_id = assignment.attribute_id
       LEFT JOIN marketplace_product_attribute_values attribute_value
         ON attribute_value.id = assignment_value.attribute_value_id
        AND attribute_value.attribute_id = attribute.id
        AND attribute_value.enabled = true
       WHERE assignment.product_id = $1
         AND attribute.enabled = true
         AND attribute.attribute_type IN ('SELECT', 'MULTI_SELECT')
       ORDER BY attribute.id, assignment_value.attribute_value_id`,
      [productId],
    );

    const allowed = new Map<string, {
      type: string;
      customerSelectable: boolean;
      customerSelectionRequired: boolean;
      variantDefining: boolean;
      values: Set<string>;
    }>();

    for (const row of result.rows) {
      let entry = allowed.get(row.attributeId);
      if (!entry) {
        entry = {
          type: row.attributeType,
          customerSelectable: row.customerSelectable,
          customerSelectionRequired: row.customerSelectionRequired,
          variantDefining: row.variantDefining,
          values: new Set<string>(),
        };
        allowed.set(row.attributeId, entry);
      }
      if (row.valueId) entry.values.add(row.valueId);
    }

    const submitted = new Map<string, string[]>();
    for (const selection of selections) {
      if (submitted.has(selection.attributeId)) {
        throw new BadRequestException('Duplicate product specification selection.');
      }
      submitted.set(selection.attributeId, [...new Set(selection.valueIds)].sort());
    }

    for (const [attributeId, entry] of allowed) {
      const selected = submitted.get(attributeId) ?? [];
      if (entry.variantDefining && selected.length > 0) {
        throw new BadRequestException('Variant specifications must be selected using the variant selector.');
      }
      if (!entry.customerSelectable && selected.length > 0) {
        throw new BadRequestException('This product specification cannot be selected by customers.');
      }
      if (entry.customerSelectable && entry.customerSelectionRequired && selected.length === 0) {
        throw new BadRequestException('Please select all required product specifications.');
      }
      if (entry.type === 'SELECT' && selected.length > 1) {
        throw new BadRequestException('Only one value can be selected for this specification.');
      }
      if (entry.variantDefining && selected.length > 0) {
        throw new BadRequestException('Variant specifications must be selected using the variant selector.');
      }
      for (const valueId of selected) {
        if (!entry.values.has(valueId)) {
          throw new BadRequestException('One or more selected product specification values are invalid.');
        }
      }
    }

    for (const attributeId of submitted.keys()) {
      if (!allowed.has(attributeId)) {
        throw new BadRequestException('A selected product specification is not available for this product.');
      }
    }

    return [...submitted.entries()]
      .filter(([, valueIds]) => valueIds.length > 0)
      .map(([attributeId, valueIds]) => ({ attributeId, valueIds }));
  }
  async addItem(userId: string, dto: AddMarketplaceCartItemDto) {
    this.validateQuantity(dto.quantity);

    return this.database.withTransaction(async (client) => {
      const cartResult = await client.query<CartRow>(
        `INSERT INTO marketplace_carts (user_id)
         VALUES ($1)
         ON CONFLICT (user_id)
         DO UPDATE SET updated_at = marketplace_carts.updated_at
         RETURNING id, pending_order_id, created_at, updated_at`,
        [userId],
      );
      const cart = cartResult.rows[0];
      this.assertCartEditable(cart);
      const sellerId = await this.getProductSeller(
        client,
        dto.productId,
      );
      const price = await this.resolvePrice(
        client,
        dto.productId,
        sellerId,
        dto.variantId,
      );

      const selections = await this.validateProductAttributeSelections(
        client,
        dto.productId,
        dto.productAttributeSelections ?? [],
      );
      const selectionSignature =
        this.createProductAttributeSelectionSignature(selections);

      const currentResult = await client.query<{ id: string; quantity: number }>(
        `SELECT id, quantity
         FROM marketplace_cart_items
         WHERE cart_id = $1
           AND product_id = $2
           AND variant_id IS NOT DISTINCT FROM $3::uuid
           AND selection_signature = $4
         FOR UPDATE`,
        [cart.id, dto.productId, dto.variantId ?? null, selectionSignature],
      );
      const current = currentResult.rows[0];
      if (current) {
        const quantity = current.quantity + dto.quantity;
        this.validateQuantity(quantity);
        await this.validateAvailableStock(
          client,
          dto.productId,
          price,
          quantity,
        );
        await client.query(
          `UPDATE marketplace_cart_items
           SET quantity = $1, updated_at = now()
           WHERE id = $2 AND cart_id = $3`,
          [quantity, current.id, cart.id],
        );
      } else {
        await this.validateAvailableStock(
          client,
          dto.productId,
          price,
          dto.quantity,
        );
        const insertedItemResult = await client.query<{ id: string }>(
          `INSERT INTO marketplace_cart_items (
             cart_id, product_id, variant_id, quantity, selection_signature
           )
           VALUES ($1, $2, $3, $4, $5)
           RETURNING id`,
          [cart.id, dto.productId, dto.variantId ?? null, dto.quantity, selectionSignature],
        );

        const insertedItemId = insertedItemResult.rows[0]?.id;
        if (!insertedItemId) {
          throw new Error('The cart item could not be created.');
        }

        for (const selection of selections) {
          for (const valueId of selection.valueIds) {
            await client.query(
              `INSERT INTO marketplace_cart_item_attribute_selections (
                 cart_item_id, product_id, attribute_id, attribute_value_id
               )
               VALUES ($1, $2, $3, $4)
               ON CONFLICT DO NOTHING`,
              [insertedItemId, dto.productId, selection.attributeId, valueId],
            );
          }
        }
      }

      await client.query(
        'UPDATE marketplace_carts SET updated_at = now() WHERE id = $1',
        [cart.id],
      );
      return this.getCartInTransaction(client, userId);
    });
  }

  async updateItemQuantity(
    userId: string,
    itemId: string,
    quantity: number,
  ) {
    this.validateQuantity(quantity);
    return this.database.withTransaction(async (client) => {
      const cartResult = await client.query<{
        id: string;
        pending_order_id: string | null;
      }>(
        `SELECT id, pending_order_id
         FROM marketplace_carts
         WHERE user_id = $1
         FOR UPDATE`,
        [userId],
      );
      const cart = cartResult.rows[0];
      if (!cart) {
        throw new NotFoundException('Marketplace cart item not found');
      }
      this.assertCartEditable(cart);
      const item = await this.getOwnedItem(client, userId, itemId, true);
      const price = await this.resolvePrice(
        client,
        item.product_id,
        item.seller_id,
        item.variant_id ?? undefined,
      );
      await this.validateAvailableStock(
        client,
        item.product_id,
        price,
        quantity,
      );
      await client.query(
        `UPDATE marketplace_cart_items
         SET quantity = $1, updated_at = now()
         WHERE id = $2`,
        [quantity, item.id],
      );
      await client.query(
        `UPDATE marketplace_carts
         SET updated_at = now()
         WHERE id = $1`,
        [cart.id],
      );
      return this.getCartInTransaction(client, userId);
    });
  }

  async removeItem(userId: string, itemId: string) {
    return this.database.withTransaction(async (client) => {
      const cartResult = await client.query<{
        id: string;
        pending_order_id: string | null;
      }>(
        `SELECT id, pending_order_id
         FROM marketplace_carts
         WHERE user_id = $1
         FOR UPDATE`,
        [userId],
      );
      const cart = cartResult.rows[0];
      if (!cart) {
        throw new NotFoundException('Marketplace cart item not found');
      }
      this.assertCartEditable(cart);
      const result = await client.query<{ id: string; cart_id: string }>(
        `DELETE FROM marketplace_cart_items item
         WHERE item.cart_id = $1
           AND item.id = $2
         RETURNING item.id, item.cart_id`,
        [cart.id, itemId],
      );
      const removed = result.rows[0];
      if (!removed) {
        throw new NotFoundException('Marketplace cart item not found');
      }
      await client.query(
        `UPDATE marketplace_carts
         SET updated_at = now()
         WHERE id = $1`,
        [removed.cart_id],
      );
      return { removed: true, itemId: removed.id };
    });
  }

  async clearCart(userId: string) {
    return this.database.withTransaction(async (client) => {
      const result = await client.query<{
        id: string;
        pending_order_id: string | null;
      }>(
        `SELECT id, pending_order_id
         FROM marketplace_carts
         WHERE user_id = $1
         FOR UPDATE`,
        [userId],
      );
      const cart = result.rows[0];
      if (cart) {
        this.assertCartEditable(cart);
        await client.query(
          'DELETE FROM marketplace_cart_items WHERE cart_id = $1',
          [cart.id],
        );
        await client.query(
          'UPDATE marketplace_carts SET updated_at = now() WHERE id = $1',
          [cart.id],
        );
      }
      return { cleared: true };
    });
  }
  async releasePendingOrderCart(
    client: PoolClient,
    userId: string,
    orderId: string,
  ): Promise<void> {
    const result = await client.query<{
      id: string;
      pending_order_id: string | null;
    }>(
      `SELECT id, pending_order_id
       FROM marketplace_carts
       WHERE user_id = $1
       FOR UPDATE`,
      [userId],
    );

    const cart = result.rows[0];

    if (!cart) {
      throw new ConflictException(
        'The customer cart is missing while releasing the failed marketplace order',
      );
    }

    if (cart.pending_order_id !== orderId) {
      throw new ConflictException(
        'The cart is not linked to the marketplace order being released',
      );
    }

    const released = await client.query<{ id: string }>(
      `UPDATE marketplace_carts
       SET pending_order_id = NULL, updated_at = now()
       WHERE id = $1
         AND user_id = $2
         AND pending_order_id = $3
       RETURNING id`,
      [cart.id, userId, orderId],
    );

    if (!released.rows[0]) {
      throw new ConflictException(
        'The cart is no longer linked to this pending marketplace order',
      );
    }
  }
  async finalizePendingOrderCart(
    client: PoolClient,
    userId: string,
    orderId: string,
  ): Promise<void> {
    const result = await client.query<{
      id: string;
      pending_order_id: string | null;
    }>(
      `SELECT id, pending_order_id
       FROM marketplace_carts
       WHERE user_id = $1
       FOR UPDATE`,
      [userId],
    );
    const cart = result.rows[0];
    if (!cart) {
      throw new ConflictException(
        'The customer cart is missing during marketplace order settlement',
      );
    }
    if (!cart.pending_order_id) {
      throw new ConflictException(
        'The customer cart is not linked to the marketplace order being settled',
      );
    }
    if (cart.pending_order_id !== orderId) {
      throw new ConflictException(
        'The cart is linked to a different pending marketplace order',
      );
    }

    await client.query(
      'DELETE FROM marketplace_cart_items WHERE cart_id = $1',
      [cart.id],
    );
    const cleared = await client.query<{ id: string }>(
      `UPDATE marketplace_carts
       SET pending_order_id = NULL, updated_at = now()
       WHERE id = $1 AND user_id = $2 AND pending_order_id = $3
       RETURNING id`,
      [cart.id, userId, orderId],
    );
    if (!cleared.rows[0]) {
      throw new ConflictException(
        'The cart is no longer linked to this pending marketplace order',
      );
    }
  }

  async getCustomerOrders(userId: string) {
    const result = await this.database.query<{
      id: string;
      order_number: string;
      status: string;
      currency: string;
      subtotal_minor: string;
      delivery_fee_minor: string;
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
         o.status,
         o.currency,
         o.subtotal_minor::text AS subtotal_minor,
         o.delivery_fee_minor::text AS delivery_fee_minor,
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
       WHERE o.customer_id = $1
       ORDER BY o.created_at DESC, o.id DESC
       LIMIT 100`,
      [userId],
    );

    if (!result.rows.length) {
      return [];
    }

    const orderIds = result.rows.map((row) => row.id);
    const [itemsResult, fulfillmentsResult] = await Promise.all([
      this.database.query<{
        order_id: string;
        product_id: string;
        product_name_snapshot: string;
        seller_name_snapshot: string;
        variant_description_snapshot: CartVariantAttributeRow[];
        product_attribute_selections_snapshot: CartItemProductAttributeSelection[];
        quantity: number;
        unit_price_minor: string | number;
        line_total_minor: string | number;
        currency: string;
        media_id: string | null;
      }>(
        `SELECT item.order_id,
                item.product_id,
                item.product_name_snapshot,
                item.seller_name_snapshot,
                item.variant_description_snapshot,
                item.product_attribute_selections_snapshot,
                item.quantity,
                item.unit_price_minor,
                item.line_total_minor,
                item.currency,
                media.id AS media_id
         FROM marketplace_order_items item
         LEFT JOIN LATERAL (
           SELECT id
           FROM marketplace_product_media
           WHERE product_id = item.product_id AND media_type = 'IMAGE'
           ORDER BY display_order, created_at, id
           LIMIT 1
         ) media ON true
         WHERE item.order_id = ANY($1::uuid[])
         ORDER BY item.order_id, item.id`,
        [orderIds],
      ),
      this.database.query<{
        order_id: string;
        seller_id: string;
        status: string;
        tracking_reference: string | null;
        provider_name: string | null;
        delivery_fee_minor: string | null;
        delivery_currency: string | null;
      }>(
        `SELECT fulfillment.order_id,
                fulfillment.seller_id,
                fulfillment.status,
                fulfillment.tracking_reference,
                provider.name AS provider_name,
                fulfillment.delivery_fee_minor::text AS delivery_fee_minor,
                fulfillment.delivery_currency
         FROM marketplace_fulfillments fulfillment
         LEFT JOIN provider_configurations configuration
           ON configuration.id = fulfillment.provider_configuration_id
         LEFT JOIN api_providers provider
           ON provider.id = configuration.provider_id
         WHERE fulfillment.order_id = ANY($1::uuid[])
         ORDER BY fulfillment.created_at DESC, fulfillment.id DESC`,
        [orderIds],
      ),
    ]);

    const itemsByOrder = new Map<string, typeof itemsResult.rows>();
    for (const item of itemsResult.rows) {
      const items = itemsByOrder.get(item.order_id) ?? [];
      items.push(item);
      itemsByOrder.set(item.order_id, items);
    }
    const fulfillmentsByOrder = new Map<
      string,
      typeof fulfillmentsResult.rows
    >();
    for (const fulfillment of fulfillmentsResult.rows) {
      const fulfillments =
        fulfillmentsByOrder.get(fulfillment.order_id) ?? [];
      fulfillments.push(fulfillment);
      fulfillmentsByOrder.set(fulfillment.order_id, fulfillments);
    }

    return result.rows.map((row) => ({
      id: row.id,
      orderNumber: row.order_number,
      status: row.status,
      currency: row.currency,
      subtotalMinor: this.toSafeMinor(BigInt(row.subtotal_minor)),
      deliveryFeeMinor: this.toSafeMinor(BigInt(row.delivery_fee_minor)),
      totalMinor: this.toSafeMinor(BigInt(row.total_minor)),
      createdAt: new Date(row.created_at).toISOString(),
      items: (itemsByOrder.get(row.id) ?? []).map((item) =>
        this.toCustomerOrderItem(item),
      ),
      fulfillments: (fulfillmentsByOrder.get(row.id) ?? []).map(
        (fulfillment) => ({
          sellerId: fulfillment.seller_id,
          status: fulfillment.status,
          trackingReference: fulfillment.tracking_reference,
          providerName: fulfillment.provider_name,
          deliveryFeeMinor:
            fulfillment.delivery_fee_minor === null
              ? null
              : this.toSafeMinor(BigInt(fulfillment.delivery_fee_minor)),
          currency: fulfillment.delivery_currency,
        }),
      ),
      payment: row.payment_id
        ? {
            id: row.payment_id,
            reference: row.payment_reference,
            state: row.payment_state,
            providerStatus: row.payment_provider_status,
            providerName: row.payment_provider_name,
            providerReference: row.payment_provider_reference,
          }
        : null,
    }));
  }

  async confirmCustomerFulfillmentReceipt(
    userId: string,
    orderId: string,
    fulfillmentId: string,
  ) {
    return this.database.withTransaction(async (client) => {
      const orderResult = await client.query<{ id: string }>(
        `SELECT id
         FROM marketplace_orders
         WHERE id = $1 AND customer_id = $2
         FOR UPDATE`,
        [orderId, userId],
      );
      if (!orderResult.rows[0]) {
        throw new NotFoundException('Marketplace order not found');
      }

      const fulfillmentResult = await client.query<{
        id: string;
        customer_delivered_at: Date | string | null;
      }>(
        `SELECT id, customer_delivered_at
         FROM marketplace_fulfillments
         WHERE id = $1 AND order_id = $2
         FOR UPDATE`,
        [fulfillmentId, orderId],
      );
      const fulfillment = fulfillmentResult.rows[0];
      if (!fulfillment) {
        throw new NotFoundException('Order fulfillment not found');
      }
      if (!fulfillment.customer_delivered_at) {
        throw new ConflictException(
          'Receipt can only be confirmed after delivery has been recorded',
        );
      }

      await client.query(
        `INSERT INTO marketplace_customer_fulfillment_receipts
           (fulfillment_id, order_id, customer_id)
         VALUES ($1, $2, $3)
         ON CONFLICT (fulfillment_id) DO NOTHING`,
        [fulfillmentId, orderId, userId],
      );

      const receiptResult = await client.query<{
        customer_id: string;
        confirmed_at: Date | string;
      }>(
        `SELECT customer_id, confirmed_at
         FROM marketplace_customer_fulfillment_receipts
         WHERE fulfillment_id = $1 AND order_id = $2`,
        [fulfillmentId, orderId],
      );
      const receipt = receiptResult.rows[0];
      if (!receipt || receipt.customer_id !== userId) {
        throw new ConflictException(
          'Receipt confirmation could not be verified',
        );
      }

      return {
        fulfillmentId,
        confirmedAt: new Date(receipt.confirmed_at).toISOString(),
      };
    });
  }

  async createCustomerFulfillmentCase(
    userId: string,
    orderId: string,
    fulfillmentId: string,
    input: {
      reason: string;
      description: string;
      returnRequested: boolean;
    },
  ) {
    const allowedReasons = [
      'NOT_AS_DESCRIBED',
      'DAMAGED',
      'MISSING_ITEMS',
      'WRONG_ITEM',
      'OTHER',
    ];
    const description =
      typeof input?.description === 'string' ? input.description.trim() : '';

    if (!allowedReasons.includes(input?.reason)) {
      throw new BadRequestException('Select a valid issue reason');
    }
    if (!description || description.length > 2000) {
      throw new BadRequestException(
        'Description must contain between 1 and 2000 characters',
      );
    }
    if (typeof input?.returnRequested !== 'boolean') {
      throw new BadRequestException(
        'Return requested must be true or false',
      );
    }

    return this.database.withTransaction(async (client) => {
      const orderResult = await client.query<{ id: string }>(
        `SELECT id
         FROM marketplace_orders
         WHERE id = $1 AND customer_id = $2
         FOR UPDATE`,
        [orderId, userId],
      );
      if (!orderResult.rows[0]) {
        throw new NotFoundException('Marketplace order not found');
      }

      const fulfillmentResult = await client.query<{
        id: string;
        customer_delivered_at: Date | string | null;
        customer_complaint_deadline_at: Date | string | null;
      }>(
        `SELECT
           id,
           customer_delivered_at,
           customer_complaint_deadline_at
         FROM marketplace_fulfillments
         WHERE id = $1 AND order_id = $2
         FOR UPDATE`,
        [fulfillmentId, orderId],
      );
      const fulfillment = fulfillmentResult.rows[0];
      if (!fulfillment) {
        throw new NotFoundException('Order fulfillment not found');
      }
      if (
        !fulfillment.customer_delivered_at ||
        !fulfillment.customer_complaint_deadline_at
      ) {
        throw new ConflictException(
          'An issue can only be reported after delivery has been recorded',
        );
      }

      const deadlineResult = await client.query<{ within_window: boolean }>(
        `SELECT now() <= $1::timestamptz AS within_window`,
        [fulfillment.customer_complaint_deadline_at],
      );
      if (!deadlineResult.rows[0]?.within_window) {
        throw new ConflictException(
          'The complaint period for this delivery has expired',
        );
      }

      const caseResult = await client.query<{
        id: string;
        reason: string;
        description: string;
        return_requested: boolean;
        status: string;
        submitted_at: Date | string;
      }>(
        `INSERT INTO marketplace_customer_fulfillment_cases (
           fulfillment_id,
           order_id,
           customer_id,
           reason,
           description,
           return_requested
         )
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (fulfillment_id)
           WHERE status IN ('SUBMITTED', 'UNDER_REVIEW', 'RETURN_AUTHORIZED')
         DO NOTHING
         RETURNING id, reason, description, return_requested, status, submitted_at`,
        [
          fulfillmentId,
          orderId,
          userId,
          input.reason,
          description,
          input.returnRequested,
        ],
      );
      const createdCase = caseResult.rows[0];
      if (!createdCase) {
        throw new ConflictException(
          'An open issue or return request already exists for this delivery',
        );
      }

      await client.query(
        `INSERT INTO marketplace_customer_fulfillment_case_history (
           case_id,
           from_status,
           to_status,
           changed_by_user_id,
           note
         )
         VALUES ($1, NULL, 'SUBMITTED', $2, $3)`,
        [
          createdCase.id,
          userId,
          input.returnRequested ? 'Customer requested a return' : 'Customer reported an issue',
        ],
      );

      return {
        id: createdCase.id,
        fulfillmentId,
        reason: createdCase.reason,
        description: createdCase.description,
        returnRequested: createdCase.return_requested,
        status: createdCase.status,
        submittedAt: new Date(createdCase.submitted_at).toISOString(),
      };
    });
  }
  async listMarketplaceCustomerFulfillmentCases(status?: string) {
    const allowedStatuses = [
      'SUBMITTED',
      'UNDER_REVIEW',
      'RETURN_AUTHORIZED',
      'RESOLVED',
      'REJECTED',
      'CLOSED',
    ];

    if (status && !allowedStatuses.includes(status)) {
      throw new BadRequestException('Invalid customer case status filter');
    }

    const result = await this.database.query<{
      id: string;
      fulfillment_id: string;
      order_id: string;
      order_number: string;
      customer_id: string;
      reason: string;
      description: string;
      return_requested: boolean;
      status: string;
      submitted_at: Date | string;
      updated_at: Date | string;
      return_authorized_at: Date | string | null;
      return_dispatch_deadline_at: Date | string | null;
    }>(
      `SELECT
         customer_case.id,
         customer_case.fulfillment_id,
         customer_case.order_id,
         orders.order_number::text AS order_number,
         customer_case.customer_id,
         customer_case.reason,
         customer_case.description,
         customer_case.return_requested,
         customer_case.status,
         customer_case.submitted_at,
         customer_case.updated_at,
         customer_case.return_authorized_at,
         customer_case.return_dispatch_deadline_at
       FROM marketplace_customer_fulfillment_cases customer_case
       INNER JOIN marketplace_orders orders
         ON orders.id = customer_case.order_id
       WHERE ($1::varchar IS NULL OR customer_case.status = $1)
       ORDER BY customer_case.submitted_at DESC
       LIMIT 200`,
      [status ?? null],
    );

    return result.rows.map((item) => ({
      id: item.id,
      fulfillmentId: item.fulfillment_id,
      orderId: item.order_id,
      orderNumber: item.order_number,
      customerId: item.customer_id,
      reason: item.reason,
      description: item.description,
      returnRequested: item.return_requested,
      status: item.status,
      submittedAt: new Date(item.submitted_at).toISOString(),
      updatedAt: new Date(item.updated_at).toISOString(),
      returnAuthorizedAt: item.return_authorized_at
        ? new Date(item.return_authorized_at).toISOString()
        : null,
      returnDispatchDeadlineAt: item.return_dispatch_deadline_at
        ? new Date(item.return_dispatch_deadline_at).toISOString()
        : null,
    }));
  }

  async getMarketplaceCustomerFulfillmentCase(caseId: string) {
    const result = await this.database.query<{
      id: string;
      fulfillment_id: string;
      order_id: string;
      order_number: string;
      customer_id: string;
      reason: string;
      description: string;
      return_requested: boolean;
      status: string;
      submitted_at: Date | string;
      updated_at: Date | string;
      return_authorized_at: Date | string | null;
      return_dispatch_deadline_at: Date | string | null;
    }>(
      `SELECT
         customer_case.id,
         customer_case.fulfillment_id,
         customer_case.order_id,
         orders.order_number::text AS order_number,
         customer_case.customer_id,
         customer_case.reason,
         customer_case.description,
         customer_case.return_requested,
         customer_case.status,
         customer_case.submitted_at,
         customer_case.updated_at,
         customer_case.return_authorized_at,
         customer_case.return_dispatch_deadline_at
       FROM marketplace_customer_fulfillment_cases customer_case
       INNER JOIN marketplace_orders orders
         ON orders.id = customer_case.order_id
       WHERE customer_case.id = $1`,
      [caseId],
    );

    const item = result.rows[0];
    if (!item) {
      throw new NotFoundException('Customer order case not found');
    }

    const historyResult = await this.database.query<{
      id: string;
      from_status: string | null;
      to_status: string;
      changed_by_user_id: string | null;
      note: string | null;
      created_at: Date | string;
    }>(
      `SELECT
         id,
         from_status,
         to_status,
         changed_by_user_id,
         note,
         created_at
       FROM marketplace_customer_fulfillment_case_history
       WHERE case_id = $1
       ORDER BY created_at ASC, id ASC`,
      [caseId],
    );

    return {
      id: item.id,
      fulfillmentId: item.fulfillment_id,
      orderId: item.order_id,
      orderNumber: item.order_number,
      customerId: item.customer_id,
      reason: item.reason,
      description: item.description,
      returnRequested: item.return_requested,
      status: item.status,
      submittedAt: new Date(item.submitted_at).toISOString(),
      updatedAt: new Date(item.updated_at).toISOString(),
      returnAuthorizedAt: item.return_authorized_at
        ? new Date(item.return_authorized_at).toISOString()
        : null,
      returnDispatchDeadlineAt: item.return_dispatch_deadline_at
        ? new Date(item.return_dispatch_deadline_at).toISOString()
        : null,
      history: historyResult.rows.map((entry) => ({
        id: entry.id,
        fromStatus: entry.from_status,
        toStatus: entry.to_status,
        changedByUserId: entry.changed_by_user_id,
        note: entry.note,
        createdAt: new Date(entry.created_at).toISOString(),
      })),
    };
  }

  async updateMarketplaceCustomerFulfillmentCase(
    userId: string,
    caseId: string,
    input: { status?: string; note?: string },
  ) {
    const nextStatus = input?.status;
    const note = typeof input?.note === 'string' ? input.note.trim() : '';

    const allowedStatuses = [
      'UNDER_REVIEW',
      'RETURN_AUTHORIZED',
      'RESOLVED',
      'REJECTED',
      'CLOSED',
    ];

    if (!allowedStatuses.includes(nextStatus ?? '')) {
      throw new BadRequestException('Select a valid customer case action');
    }

    if (note.length > 1000) {
      throw new BadRequestException('Audit note cannot exceed 1000 characters');
    }

    if (
      ['RETURN_AUTHORIZED', 'RESOLVED', 'REJECTED'].includes(nextStatus!) &&
      !note
    ) {
      throw new BadRequestException(
        'An audit note is required for this case decision',
      );
    }

    return this.database.withTransaction(async (client) => {
      const caseResult = await client.query<{
        id: string;
        return_requested: boolean;
        status: string;
      }>(
        `SELECT id, return_requested, status
         FROM marketplace_customer_fulfillment_cases
         WHERE id = $1
         FOR UPDATE`,
        [caseId],
      );

      const currentCase = caseResult.rows[0];
      if (!currentCase) {
        throw new NotFoundException('Customer order case not found');
      }

      const transitions: Record<string, string[]> = {
        SUBMITTED: ['UNDER_REVIEW', 'REJECTED'],
        UNDER_REVIEW: ['RETURN_AUTHORIZED', 'RESOLVED', 'REJECTED'],
        RETURN_AUTHORIZED: ['RESOLVED', 'REJECTED', 'CLOSED'],
      };

      if (!(transitions[currentCase.status] ?? []).includes(nextStatus!)) {
        throw new ConflictException(
          `Case cannot move from ${currentCase.status} to ${nextStatus}`,
        );
      }

      if (
        nextStatus === 'RETURN_AUTHORIZED' &&
        currentCase.return_requested !== true
      ) {
        throw new ConflictException(
          'A return can only be authorized when the customer requested one',
        );
      }

      let updatedCase;

      if (nextStatus === 'RETURN_AUTHORIZED') {
        const updateResult = await client.query<{
          id: string;
          status: string;
          return_authorized_at: Date | string;
          return_dispatch_deadline_at: Date | string;
          updated_at: Date | string;
        }>(
          `WITH policy AS (
             SELECT return_dispatch_working_days AS days
             FROM marketplace_order_policy_settings
             WHERE id = true
           ),
           deadline AS (
             SELECT
               (
                 business_day.day::date::timestamp
                 + (localtimestamp - date_trunc('day', localtimestamp))
               ) AS deadline_at
             FROM policy
             CROSS JOIN LATERAL (
               SELECT candidate.day
               FROM generate_series(
                 current_date + 1,
                 current_date + 120,
                 interval '1 day'
               ) AS candidate(day)
               WHERE EXTRACT(ISODOW FROM candidate.day) BETWEEN 1 AND 5
               ORDER BY candidate.day
               OFFSET (policy.days - 1)
               LIMIT 1
             ) business_day
           )
           UPDATE marketplace_customer_fulfillment_cases customer_case
           SET status = 'RETURN_AUTHORIZED',
               return_authorized_at = now(),
               return_dispatch_deadline_at = deadline.deadline_at,
               updated_at = now()
           FROM deadline
           WHERE customer_case.id = $1
           RETURNING
             customer_case.id,
             customer_case.status,
             customer_case.return_authorized_at,
             customer_case.return_dispatch_deadline_at,
             customer_case.updated_at`,
          [caseId],
        );

        updatedCase = updateResult.rows[0];
        if (!updatedCase) {
          throw new ConflictException(
            'Could not calculate the configured return dispatch deadline',
          );
        }
      } else {
        const updateResult = await client.query<{
          id: string;
          status: string;
          updated_at: Date | string;
        }>(
          `UPDATE marketplace_customer_fulfillment_cases
           SET status = $2, updated_at = now()
           WHERE id = $1
           RETURNING id, status, updated_at`,
          [caseId, nextStatus],
        );

        updatedCase = updateResult.rows[0];
      }

      await client.query(
        `INSERT INTO marketplace_customer_fulfillment_case_history (
           case_id,
           from_status,
           to_status,
           changed_by_user_id,
           note
         )
         VALUES ($1, $2, $3, $4, $5)`,
        [
          caseId,
          currentCase.status,
          nextStatus,
          userId,
          note || null,
        ],
      );

      return {
        id: updatedCase.id,
        status: updatedCase.status,
        updatedAt: new Date(updatedCase.updated_at).toISOString(),
        returnAuthorizedAt:
          'return_authorized_at' in updatedCase
            ? new Date(String(updatedCase.return_authorized_at)).toISOString()
            : null,
        returnDispatchDeadlineAt:
          'return_dispatch_deadline_at' in updatedCase
            ? new Date(String(updatedCase.return_dispatch_deadline_at)).toISOString()
            : null,
      };
    });
  }
  async getCustomerOrderDetails(userId: string, orderId: string) {
    const orderResult = await this.database.query<{
      id: string;
      order_number: string;
      status: string;
      currency: string;
      subtotal_minor: string | number;
      delivery_fee_minor: string | number;
      total_minor: string | number;
      created_at: Date | string;
      updated_at: Date | string;
      delivery_address_snapshot: Record<string, unknown> | null;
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
         o.status,
         o.currency,
         o.subtotal_minor,
         o.delivery_fee_minor,
         o.total_minor,
         o.created_at,
         o.updated_at,
         o.delivery_address_snapshot,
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
    const order = orderResult.rows[0];
    if (!order) {
      throw new NotFoundException('Marketplace order not found');
    }

    const [itemsResult, fulfillmentsResult, historyResult] = await Promise.all([
      this.database.query<{
        product_id: string;
        product_name_snapshot: string;
        seller_name_snapshot: string;
        product_description_snapshot: string;
        variant_description_snapshot: CartVariantAttributeRow[];
        product_attribute_selections_snapshot: CartItemProductAttributeSelection[];
        sku_snapshot: string | null;
        quantity: number;
        unit_price_minor: string | number;
        line_total_minor: string | number;
        currency: string;
        media_id: string | null;
      }>(
        `SELECT
           item.product_id,
           item.product_name_snapshot,
           item.seller_name_snapshot,
           item.product_description_snapshot,
           item.variant_description_snapshot,
           item.product_attribute_selections_snapshot,
           item.sku_snapshot,
           item.quantity,
           item.unit_price_minor,
           item.line_total_minor,
           item.currency,
           media.id AS media_id
         FROM marketplace_order_items item
         LEFT JOIN LATERAL (
           SELECT id
           FROM marketplace_product_media
           WHERE product_id = item.product_id AND media_type = 'IMAGE'
           ORDER BY display_order, created_at, id
           LIMIT 1
         ) media ON true
         WHERE item.order_id = $1
         ORDER BY item.id`,
        [orderId],
      ),
      this.database.query<{
        fulfillment_id: string;
        seller_id: string;
        customer_delivered_at: Date | string | null;
        customer_complaint_deadline_at: Date | string | null;
        receipt_confirmed_at: Date | string | null;
        customer_case_id: string | null;
        customer_case_reason: string | null;
        customer_case_description: string | null;
        customer_case_return_requested: boolean | null;
        customer_case_status: string | null;
        customer_case_submitted_at: Date | string | null;
        customer_case_return_authorized_at: Date | string | null;
        customer_case_return_dispatch_deadline_at: Date | string | null;
        status: string;
        tracking_reference: string | null;
        provider_name: string | null;
        delivery_fee_minor: string | null;
        delivery_currency: string | null;
        event_id: string | null;
        event_status: string | null;
        provider_status: string | null;
        description: string | null;
        location: string | null;
        occurred_at: Date | string | null;
      }>(
        `SELECT
           fulfillment.id AS fulfillment_id,
           fulfillment.seller_id,
           fulfillment.customer_delivered_at,
           fulfillment.customer_complaint_deadline_at,
           receipt.confirmed_at AS receipt_confirmed_at,
           customer_case.id AS customer_case_id,
           customer_case.reason AS customer_case_reason,
           customer_case.description AS customer_case_description,
           customer_case.return_requested AS customer_case_return_requested,
           customer_case.status AS customer_case_status,
           customer_case.submitted_at AS customer_case_submitted_at,
           customer_case.return_authorized_at AS customer_case_return_authorized_at,
           customer_case.return_dispatch_deadline_at AS customer_case_return_dispatch_deadline_at,
           fulfillment.status,
           fulfillment.tracking_reference,
           provider.name AS provider_name,
           fulfillment.delivery_fee_minor::text AS delivery_fee_minor,
           fulfillment.delivery_currency,
           event.id AS event_id,
           event.status AS event_status,
           event.provider_status,
           event.description,
           event.location,
           event.occurred_at
         FROM marketplace_fulfillments fulfillment
         JOIN marketplace_orders customer_order
           ON customer_order.id = fulfillment.order_id
         LEFT JOIN marketplace_customer_fulfillment_receipts receipt
           ON receipt.fulfillment_id = fulfillment.id
          AND receipt.order_id = fulfillment.order_id
          AND receipt.customer_id = customer_order.customer_id
         LEFT JOIN LATERAL (
           SELECT
             customer_case.id,
             customer_case.reason,
             customer_case.description,
             customer_case.return_requested,
             customer_case.status,
             customer_case.submitted_at
           FROM marketplace_customer_fulfillment_cases customer_case
           WHERE customer_case.fulfillment_id = fulfillment.id
             AND customer_case.order_id = fulfillment.order_id
             AND customer_case.customer_id = customer_order.customer_id
           ORDER BY customer_case.submitted_at DESC, customer_case.id DESC
           LIMIT 1
         ) customer_case ON true
         LEFT JOIN provider_configurations configuration
           ON configuration.id = fulfillment.provider_configuration_id
         LEFT JOIN api_providers provider
           ON provider.id = configuration.provider_id
         LEFT JOIN marketplace_fulfillment_tracking_events event
           ON event.fulfillment_id = fulfillment.id
         WHERE fulfillment.order_id = $1
         ORDER BY fulfillment.created_at, event.occurred_at, event.id`,
        [orderId],
      ),
      this.database.query<{
        status: string;
        changed_at: Date | string;
      }>(
        `SELECT after_data->>'status' AS status, created_at AS changed_at
         FROM audit_logs
         WHERE resource_type = 'MARKETPLACE_ORDER'
           AND resource_id = $1
           AND action IN (
             'MARKETPLACE_ORDER_DRAFT_CREATED',
             'MARKETPLACE_ORDER_PENDING_PAYMENT_CREATED',
             'MARKETPLACE_ORDER_STATUS_CHANGED'
           )
           AND after_data->>'status' IS NOT NULL
         ORDER BY created_at, id`,
        [orderId],
      ),
    ]);

    const fulfillments = new Map<
      string,
      {
        id: string;
        sellerId: string;
        status: string;
        deliveredAt: string | null;
        complaintDeadlineAt: string | null;
        receiptConfirmedAt: string | null;
        customerCase: {
          id: string;
          reason: string;
          description: string;
          returnRequested: boolean;
          status: string;
          submittedAt: string;
          returnAuthorizedAt: string | null;
          returnDispatchDeadlineAt: string | null;
        } | null;
        trackingReference: string | null;
        providerName: string | null;
        deliveryFeeMinor: number | null;
        currency: string | null;
        events: Array<{
          status: string;
          providerStatus: string | null;
          description: string | null;
          location: string | null;
          occurredAt: string;
        }>;
      }
    >();
    for (const row of fulfillmentsResult.rows) {
      let fulfillment = fulfillments.get(row.fulfillment_id);
      if (!fulfillment) {
        fulfillment = {
          id: row.fulfillment_id,
          sellerId: row.seller_id,
          status: row.status,
          deliveredAt: row.customer_delivered_at ? new Date(row.customer_delivered_at).toISOString() : null,
          complaintDeadlineAt: row.customer_complaint_deadline_at ? new Date(row.customer_complaint_deadline_at).toISOString() : null,
          receiptConfirmedAt: row.receipt_confirmed_at ? new Date(row.receipt_confirmed_at).toISOString() : null,
          customerCase: row.customer_case_id ? {
            id: row.customer_case_id,
            reason: row.customer_case_reason!,
            description: row.customer_case_description!,
            returnRequested: row.customer_case_return_requested!,
            status: row.customer_case_status!,
            submittedAt: new Date(row.customer_case_submitted_at!).toISOString(),
            returnAuthorizedAt: row.customer_case_return_authorized_at
              ? new Date(row.customer_case_return_authorized_at).toISOString()
              : null,
            returnDispatchDeadlineAt: row.customer_case_return_dispatch_deadline_at
              ? new Date(row.customer_case_return_dispatch_deadline_at).toISOString()
              : null,
          } : null,
          trackingReference: row.tracking_reference,
          providerName: row.provider_name,
          deliveryFeeMinor:
            row.delivery_fee_minor === null
              ? null
              : this.toSafeMinor(BigInt(row.delivery_fee_minor)),
          currency: row.delivery_currency,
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
          occurredAt: new Date(row.occurred_at).toISOString(),
        });
      }
    }

    return {
      id: order.id,
      orderNumber: order.order_number,
      status: order.status,
      currency: order.currency,
      subtotalMinor: this.toSafeMinor(BigInt(order.subtotal_minor)),
      deliveryFeeMinor: this.toSafeMinor(BigInt(order.delivery_fee_minor)),
      totalMinor: this.toSafeMinor(BigInt(order.total_minor)),
      createdAt: new Date(order.created_at).toISOString(),
      updatedAt: new Date(order.updated_at).toISOString(),
      items: itemsResult.rows.map((item) =>
        this.toCustomerOrderItem(item),
      ),
      deliveryAddress: order.delivery_address_snapshot,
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
      fulfillments: Array.from(fulfillments.values()),
      statusHistory: historyResult.rows.map((event) => ({
        status: event.status,
        changedAt: new Date(event.changed_at).toISOString(),
      })),
    };
  }

  private toCustomerOrderItem(item: {
    product_id: string;
    product_name_snapshot: string;
    seller_name_snapshot: string;
    variant_description_snapshot: CartVariantAttributeRow[] | null;
    product_attribute_selections_snapshot: CartItemProductAttributeSelection[] | null;
    quantity: number;
    unit_price_minor: string | number;
    line_total_minor: string | number;
    currency: string;
    media_id: string | null;
  }) {
    return {
      productId: item.product_id,
      productName: item.product_name_snapshot,
      sellerName: item.seller_name_snapshot,
      variantAttributes: (item.variant_description_snapshot ?? []).map(
        (attribute) => ({
          attributeName: attribute.attribute_name,
          value: attribute.value,
        }),
      ),
      productAttributeSelections: item.product_attribute_selections_snapshot ?? [],
      quantity: item.quantity,
      unitPriceMinor: this.toSafeMinor(BigInt(item.unit_price_minor)),
      lineTotalMinor: this.toSafeMinor(BigInt(item.line_total_minor)),
      currency: item.currency,
      imageUrl: item.media_id
        ? `/api/v1/marketplace/products/${item.product_id}/media/${item.media_id}`
        : null,
    };
  }

  async getDeliveryQuotations(userId: string, customerAddressId: string) {
    const checkoutContext = await this.database.withTransaction(
      async (client) => {
        const cartResult = await client.query<{
          id: string;
          pending_order_id: string | null;
        }>(
          `SELECT id, pending_order_id
           FROM marketplace_carts
           WHERE user_id = $1
           FOR SHARE`,
          [userId],
        );
        const cartRow = cartResult.rows[0];
        if (!cartRow) {
          throw new BadRequestException('Cannot quote delivery for an empty cart');
        }

        const addressResult = await client.query<{
          id: string;
          address_line1: string;
          address_line2: string | null;
          city: string;
          state_province: string | null;
          postal_code: string | null;
          country_code: string;
          latitude: number | string | null;
          longitude: number | string | null;
        }>(
          `SELECT id, address_line1, address_line2, city, state_province,
                  postal_code, country_code, latitude, longitude
           FROM marketplace_customer_addresses
           WHERE id = $1 AND customer_id = $2 AND enabled = true
           FOR SHARE`,
          [customerAddressId, userId],
        );
        const address = addressResult.rows[0];
        if (!address) {
          throw new BadRequestException(
            'Select a valid, enabled delivery address belonging to your account',
          );
        }

        const cart = await this.getCartInTransaction(client, userId);
        if (cart.items.length === 0 || cart.items.some((item) => !item.isAvailable)) {
          throw new ConflictException(
            'The cart contains no available items to quote for delivery',
          );
        }
        if (cart.totals.length !== 1) {
          throw new ConflictException(
            'All marketplace items must use one currency before delivery can be quoted',
          );
        }

        const groups = new Map<
          string,
          { sellerName: string; quantity: number }
        >();
        for (const item of cart.items) {
          const current = groups.get(item.sellerId) ?? {
            sellerName: item.sellerName,
            quantity: 0,
          };
          current.quantity += item.quantity;
          if (!Number.isSafeInteger(current.quantity)) {
            throw new ConflictException(
              'The shipment package quantity is outside the supported range',
            );
          }
          groups.set(item.sellerId, current);
        }

        const destination: LogisticsLocation = {
          addressLine1: address.address_line1,
          addressLine2: address.address_line2,
          city: address.city,
          stateProvince: address.state_province,
          postalCode: address.postal_code,
          countryCode: address.country_code.toUpperCase(),
          latitude:
            address.latitude === null ? null : Number(address.latitude),
          longitude:
            address.longitude === null ? null : Number(address.longitude),
        };
        const shipments = [];
        for (const [sellerId, group] of groups) {
          const locationResult = await client.query<{
            id: string;
            location_name: string;
            address_line1: string;
            address_line2: string | null;
            city: string;
            state_province: string | null;
            postal_code: string | null;
            country_code: string;
            latitude: number | string | null;
            longitude: number | string | null;
          }>(
            `SELECT id, location_name, address_line1, address_line2, city,
                    state_province, postal_code, country_code, latitude,
                    longitude
             FROM marketplace_seller_locations
             WHERE seller_id = $1 AND enabled = true AND is_default = true`,
            [sellerId],
          );
          const location = locationResult.rows[0];
          shipments.push({
            sellerId,
            sellerName: group.sellerName,
            quantity: group.quantity,
            currency: cart.totals[0].currency as CurrencyCode,
            destination,
            pickupLocation: location
              ? {
                  id: location.id,
                  name: location.location_name,
                  location: {
                    addressLine1: location.address_line1,
                    addressLine2: location.address_line2,
                    city: location.city,
                    stateProvince: location.state_province,
                    postalCode: location.postal_code,
                    countryCode: location.country_code.toUpperCase(),
                    latitude:
                      location.latitude === null
                        ? null
                        : Number(location.latitude),
                    longitude:
                      location.longitude === null
                        ? null
                        : Number(location.longitude),
                  } satisfies LogisticsLocation,
                }
              : null,
          });
        }
        return shipments;
      },
    );

    const shipments = [];
    for (const shipment of checkoutContext) {
      if (!shipment.pickupLocation) {
        shipments.push({
          sellerId: shipment.sellerId,
          sellerName: shipment.sellerName,
          pickupLocationName: null,
          status: 'NOT_CONFIGURED' as const,
          unavailableProviders: [
            {
              status: 'UNAVAILABLE' as const,
              reason: 'PICKUP_LOCATION_NOT_CONFIGURED',
            },
          ],
          quotations: [],
        });
        continue;
      }

      try {
        const result = await this.logistics.getDeliveryQuotations(
          {
            origin: shipment.pickupLocation.location,
            destination: shipment.destination,
            packages: [{ quantity: shipment.quantity }],
            currency: shipment.currency,
            requirements: {},
          },
          {
            customerId: userId,
            sellerId: shipment.sellerId,
            sellerLocationId: shipment.pickupLocation.id,
          },
        );
        shipments.push({
          sellerId: shipment.sellerId,
          sellerName: shipment.sellerName,
          pickupLocationName: shipment.pickupLocation.name,
          status: result.quotations.length > 0
            ? 'QUOTED' as const
            : 'UNAVAILABLE' as const,
          unavailableProviders: result.unavailableProviders.map((item) => ({
            providerName: item.providerName,
            status: item.status,
            reason: item.reason,
          })),
          quotations: result.quotations.map((quote) => ({
            quotationId: quote.quotationId,
            providerName: quote.providerName,
            deliveryFeeMinor: quote.quotation.deliveryFeeMinor,
            currency: quote.quotation.currency,
            estimatedDeliveryDurationMinutes:
              quote.quotation.estimatedDeliveryDurationMinutes,
            estimatedDeliveryDate: quote.quotation.estimatedDeliveryDate,
            serviceType: quote.quotation.serviceType,
            expiresAt: quote.expiresAt,
            simulated: quote.quotation.simulated,
            metadata: quote.quotation.metadata,
          })),
        });
      } catch (error) {
        if (!(error instanceof ServiceUnavailableException)) {
          throw error;
        }
        shipments.push({
          sellerId: shipment.sellerId,
          sellerName: shipment.sellerName,
          pickupLocationName: shipment.pickupLocation.name,
          status: 'NOT_CONNECTED' as const,
          unavailableProviders: [
            {
              status: 'UNAVAILABLE' as const,
              reason: 'NO_CONNECTED_PROVIDERS',
            },
          ],
          quotations: [],
        });
      }
    }

    return { shipments };
  }

  async checkout(
    userId: string,
    customerAddressId: string,
    quotationSelections?: MarketplaceDeliveryQuoteSelectionDto[],
  ) {
    return this.database.withTransaction(async (client) => {
      const cartResult = await client.query<{
        id: string;
        pending_order_id: string | null;
      }>(
        `SELECT id, pending_order_id
         FROM marketplace_carts
         WHERE user_id = $1
         FOR UPDATE`,
        [userId],
      );
      const cart = cartResult.rows[0];
      if (!cart) {
        throw new BadRequestException('Cannot checkout an empty cart');
      }

      const addressResult = await client.query<{
        id: string;
        recipient_name: string;
        recipient_phone: string;
        address_line1: string;
        address_line2: string | null;
        city: string;
        state_province: string | null;
        postal_code: string | null;
        country_code: string;
        latitude: number | string | null;
        longitude: number | string | null;
      }>(
        `SELECT id, recipient_name, recipient_phone,
                address_line1, address_line2, city,
                state_province, postal_code, country_code, latitude,
                longitude
         FROM marketplace_customer_addresses
         WHERE id = $1 AND customer_id = $2 AND enabled = true
         FOR SHARE`,
        [customerAddressId, userId],
      );

      const address = addressResult.rows[0];
      if (!address) {
        throw new BadRequestException(
          'Select a valid, enabled delivery address belonging to your account',
        );
      }

      const addressSnapshot = {
        recipientName: address.recipient_name,
        recipientPhone: address.recipient_phone,
        addressLine1: address.address_line1,
        addressLine2: address.address_line2,
        city: address.city,
        stateProvince: address.state_province,
        postalCode: address.postal_code,
        countryCode: address.country_code,
        latitude:
          address.latitude === null ? null : Number(address.latitude),
        longitude:
          address.longitude === null ? null : Number(address.longitude),
      };

      const existingPendingOrderId = cart.pending_order_id;

      if (existingPendingOrderId) {
        const orderAddress = await client.query<{
          customer_address_id: string | null;
          status: string;
        }>(
          `SELECT customer_address_id, status
           FROM marketplace_orders
           WHERE id = $1 AND customer_id = $2
           FOR UPDATE`,
          [existingPendingOrderId, userId],
        );

        if (
          !orderAddress.rows[0] ||
          orderAddress.rows[0].status !== 'PENDING_PAYMENT' ||
          orderAddress.rows[0].customer_address_id !== customerAddressId
        ) {
          throw new ConflictException(
            'The existing pending order is no longer eligible for checkout recovery or uses a different delivery address.',
          );
        }


      }

      const itemsResult = await client.query<CheckoutCartItemRow>(
        `SELECT item.id AS "cartItemId",
        item.product_id AS "productId",
        product.seller_id AS "sellerId",
        item.variant_id AS "variantId",
        item.quantity,
        item.selection_signature AS "selectionSignature"
 FROM marketplace_cart_items item
 JOIN marketplace_products product ON product.id = item.product_id
 WHERE item.cart_id = $1
 ORDER BY item.product_id, item.variant_id NULLS FIRST, item.id
 FOR UPDATE OF item`,
        [cart.id],
      );
      if (!itemsResult.rows.length) {
        throw new BadRequestException('Cannot checkout an empty cart');
      }

      const cartItemIds = itemsResult.rows.map((item) => item.cartItemId);
      const selectionRowsResult = await client.query<{
        cart_item_id: string;
        attribute_id: string;
        attribute_value_id: string;
      }>(
        `SELECT cart_item_id, attribute_id, attribute_value_id
         FROM marketplace_cart_item_attribute_selections
         WHERE cart_item_id = ANY($1::uuid[])
         ORDER BY cart_item_id, attribute_id, attribute_value_id`,
        [cartItemIds],
      );

      const selectionsByCartItem = new Map<string, Map<string, string[]>>();

      for (const row of selectionRowsResult.rows) {
        let selections = selectionsByCartItem.get(row.cart_item_id);
        if (!selections) {
          selections = new Map<string, string[]>();
          selectionsByCartItem.set(row.cart_item_id, selections);
        }

        const valueIds = selections.get(row.attribute_id) ?? [];
        valueIds.push(row.attribute_value_id);
        selections.set(row.attribute_id, valueIds);
      }

      const currentCart = await this.getCartInTransaction(client, userId);
      if (
        currentCart.items.some((item) => !item.isAvailable) ||
        currentCart.totals.length !== 1
      ) {
        throw new ConflictException(
          'The cart must contain available items in one currency before checkout',
        );
      }

      const sellerGroups = new Map<string, number>();
      for (const item of itemsResult.rows) {
        const quantity =
          (sellerGroups.get(item.sellerId) ?? 0) + item.quantity;
        if (!Number.isSafeInteger(quantity)) {
          throw new ConflictException(
            'The shipment package quantity is outside the supported range',
          );
        }
        sellerGroups.set(item.sellerId, quantity);
      }
      if (
        (!existingPendingOrderId || (quotationSelections?.length ?? 0) > 0) &&
        (
          !quotationSelections ||
          quotationSelections.length !== sellerGroups.size ||
          new Set(quotationSelections.map((item) => item.sellerId)).size !==
            quotationSelections.length ||
          new Set(quotationSelections.map((item) => item.quotationId)).size !==
            quotationSelections.length ||
          quotationSelections.some(
            (item) =>
              !UUID_PATTERN.test(item.sellerId) ||
              !UUID_PATTERN.test(item.quotationId) ||
              !sellerGroups.has(item.sellerId),
          )
        )
      ) {
        throw new BadRequestException(
          'Select exactly one active delivery quotation for each seller shipment',
        );
      }

      const destination: LogisticsLocation = {
        addressLine1: address.address_line1,
        addressLine2: address.address_line2,
        city: address.city,
        stateProvince: address.state_province,
        postalCode: address.postal_code,
        countryCode: address.country_code.toUpperCase(),
        latitude:
          address.latitude === null ? null : Number(address.latitude),
        longitude:
          address.longitude === null ? null : Number(address.longitude),
      };
      const validatedSelections: Array<
        Awaited<
          ReturnType<LogisticsQuotationLifecycleService['getCheckoutQuotation']>
        >
      > = [];
      let deliveryFee = 0n;
      for (const selection of quotationSelections ?? []) {
        const locationResult = await client.query<{
          id: string;
          address_line1: string;
          address_line2: string | null;
          city: string;
          state_province: string | null;
          postal_code: string | null;
          country_code: string;
          latitude: number | string | null;
          longitude: number | string | null;
        }>(
          `SELECT id, address_line1, address_line2, city, state_province,
                  postal_code, country_code, latitude, longitude
           FROM marketplace_seller_locations
           WHERE seller_id = $1 AND enabled = true AND is_default = true
           FOR SHARE`,
          [selection.sellerId],
        );
        const pickup = locationResult.rows[0];
        if (!pickup) {
          throw new ConflictException(
            'A seller shipment does not have a configured default pickup location',
          );
        }
        const origin: LogisticsLocation = {
          addressLine1: pickup.address_line1,
          addressLine2: pickup.address_line2,
          city: pickup.city,
          stateProvince: pickup.state_province,
          postalCode: pickup.postal_code,
          countryCode: pickup.country_code.toUpperCase(),
          latitude:
            pickup.latitude === null ? null : Number(pickup.latitude),
          longitude:
            pickup.longitude === null ? null : Number(pickup.longitude),
        };
        const quote = await this.quotations.getCheckoutQuotation(client, {
          quotationId: selection.quotationId,
          customerId: userId,
          sellerId: selection.sellerId,
          sellerLocationId: pickup.id,
          origin,
          destination,
          packages: [{ quantity: sellerGroups.get(selection.sellerId)! }],
          currency: currentCart.totals[0].currency as CurrencyCode,
        });
        if (quote.sellerId !== selection.sellerId) {
          throw new ConflictException(
            'A delivery quotation does not match its seller shipment',
          );
        }
        deliveryFee += BigInt(quote.deliveryFeeMinor);
        validatedSelections.push(quote);
      }
      const deliveryFeeMinor = this.toSafeMinor(deliveryFee);

      let order: Awaited<
        ReturnType<MarketplaceOrderService['getPendingPaymentOrder']>
      >;

      if (existingPendingOrderId) {
        const integrity = await client.query<{
          order_item_count: string;
          cart_item_count: string;
          matching_item_count: string;
          reservation_count: string;
          payment_count: string;
          delivery_selection_count: string;
          invalid_reservation_count: string;
          currency_count: string;
          calculated_subtotal: string;
          stored_subtotal: string;
      delivery_selection_seller_count: string;
      matching_delivery_selection_count: string;
      selected_delivery_fee_minor: string;
      stored_delivery_fee_minor: string;
        }>(
          `SELECT
             (SELECT COUNT(*)::text
              FROM marketplace_order_items
              WHERE order_id = $1) AS order_item_count,
             (SELECT COUNT(*)::text
              FROM marketplace_cart_items
              WHERE cart_id = $2) AS cart_item_count,
             (SELECT COUNT(*)::text
              FROM marketplace_order_items oi
              JOIN marketplace_cart_items ci
                ON ci.cart_id = $2
               AND ci.product_id = oi.product_id
               AND ci.variant_id IS NOT DISTINCT FROM oi.variant_id
               AND ci.quantity = oi.quantity
              JOIN marketplace_products p
                ON p.id = ci.product_id
               AND p.seller_id = oi.seller_id
              WHERE oi.order_id = $1) AS matching_item_count,
             (SELECT COUNT(DISTINCT r.order_item_id)::text
              FROM marketplace_order_inventory_reservations r
              JOIN marketplace_order_items oi
                ON oi.id = r.order_item_id
               AND oi.order_id = $1
              WHERE r.order_id = $1
                AND r.status = 'RESERVED'
                AND r.quantity = oi.quantity) AS reservation_count,
             (SELECT COUNT(*)::text
              FROM payments
              WHERE order_id = $1 OR marketplace_order_id = $1)
               AS payment_count,
             (SELECT COUNT(*)::text
              FROM marketplace_order_delivery_selections
              WHERE order_id = $1) AS delivery_selection_count,
               (SELECT COUNT(DISTINCT seller_id)::text
                FROM marketplace_order_delivery_selections
                WHERE order_id = $1) AS delivery_selection_seller_count,
               (SELECT COUNT(*)::text
                FROM marketplace_order_delivery_selections ds
                WHERE ds.order_id = $1
                  AND EXISTS (
                    SELECT 1
                    FROM marketplace_order_items oi
                    WHERE oi.order_id = $1
                      AND oi.seller_id = ds.seller_id
                  )) AS matching_delivery_selection_count,
               (SELECT COALESCE(SUM(delivery_fee_minor), 0)::text
                FROM marketplace_order_delivery_selections
                WHERE order_id = $1) AS selected_delivery_fee_minor,
               (SELECT delivery_fee_minor::text
                FROM marketplace_orders
                WHERE id = $1 AND customer_id = $3)
                AS stored_delivery_fee_minor,

             (SELECT COUNT(*)::text
              FROM marketplace_order_inventory_reservations r
              JOIN marketplace_order_items oi
                ON oi.id = r.order_item_id
              WHERE r.order_id = $1
                AND (r.status <> 'RESERVED' OR r.quantity <> oi.quantity))
               AS invalid_reservation_count,
             (SELECT COUNT(DISTINCT currency)::text
              FROM marketplace_order_items
              WHERE order_id = $1) AS currency_count,
             (SELECT COALESCE(SUM(line_total_minor), 0)::text
              FROM marketplace_order_items
              WHERE order_id = $1) AS calculated_subtotal,
             (SELECT subtotal_minor::text
              FROM marketplace_orders
              WHERE id = $1 AND customer_id = $3)
               AS stored_subtotal`,
          [existingPendingOrderId, cart.id, userId],
        );

        const check = integrity.rows[0];
        if (
          !check ||
          check.order_item_count !== check.cart_item_count ||
          check.order_item_count !== check.matching_item_count ||
          check.order_item_count !== check.reservation_count ||
          check.payment_count !== '0' ||
          (
            check.delivery_selection_count !== '0' &&
            (
              check.delivery_selection_count !== String(sellerGroups.size) ||
              check.delivery_selection_seller_count !== check.delivery_selection_count ||
              check.matching_delivery_selection_count !== check.delivery_selection_count ||
              check.selected_delivery_fee_minor !== check.stored_delivery_fee_minor
            )
          ) ||
          (
            check.delivery_selection_count === '0' &&
            (
              check.selected_delivery_fee_minor !== '0' ||
              check.stored_delivery_fee_minor !== '0'
            )
          ) ||
          check.invalid_reservation_count !== '0' ||
          check.currency_count !== '1' ||
          check.calculated_subtotal !== check.stored_subtotal
        ) {
          throw new ConflictException(
            'The existing pending order failed recovery validation. No new order or inventory reservation was created.',
          );
        }

        if (
          check.delivery_selection_count !== '0' &&
          validatedSelections.length > 0
        ) {
          throw new ConflictException(
            'Delivery selections are already saved for this pending order.',
          );
        }

        if (
          check.delivery_selection_count === '0' &&
          validatedSelections.length > 0
        ) {
          const updatedOrder = await client.query<{ id: string }>(
          `UPDATE marketplace_orders
           SET delivery_fee_minor = $1,
               total_minor = subtotal_minor + $1,
               updated_at = now()
           WHERE id = $2
             AND customer_id = $3
             AND status = 'PENDING_PAYMENT'
             AND customer_address_id = $4
           RETURNING id`,
          [
            deliveryFeeMinor,
            existingPendingOrderId,
            userId,
            customerAddressId,
          ],
        );

if (!updatedOrder.rows[0]) {
          throw new ConflictException(
            'The existing pending order could not be updated safely.',
          );
        }

          order = await this.orders.getPendingPaymentOrder(
            client,
            userId,
            existingPendingOrderId,
          );
        } else {
          order = await this.orders.getPendingPaymentOrder(
            client,
            userId,
            existingPendingOrderId,
          );
        }
      } else {
        order = await this.orders.createPendingPaymentOrder(
          client,
          userId,
          itemsResult.rows.map((item) => ({
            productId: item.productId,
            variantId: item.variantId ?? undefined,
            quantity: item.quantity,
            productAttributeSelections: Array.from(
              (selectionsByCartItem.get(item.cartItemId) ?? new Map()).entries(),
            ).map(([attributeId, valueIds]) => ({
              attributeId,
              valueIds,
            })),
            productAttributeSelectionsSignature: item.selectionSignature,
          })),
          deliveryFeeMinor,
        );
      }
      for (const selection of validatedSelections) {
        const consumed = await this.quotations.consumeQuotationWithinTransaction(
          client,
          {
            quotationId: selection.quotationId,
            customerId: userId,
            orderId: order.id,
          },
        );
        if (
          consumed.sellerId !== selection.sellerId ||
          consumed.sellerLocationId !== selection.sellerLocationId ||
          consumed.providerId !== selection.providerId ||
          consumed.providerConfigurationId !==
            selection.providerConfigurationId ||
          consumed.deliveryFeeMinor !== selection.deliveryFeeMinor ||
          consumed.currency !== selection.currency
        ) {
          throw new ConflictException(
            'A delivery quotation changed while the order was being prepared',
          );
        }
        await client.query(
          `INSERT INTO marketplace_order_delivery_selections (
             order_id,
             seller_id,
             quotation_id,
             seller_location_id,
             provider_configuration_id,
             delivery_fee_minor,
             currency
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7::currency_code)`,
          [
            order.id,
            selection.sellerId,
            selection.quotationId,
            selection.sellerLocationId,
            selection.providerConfigurationId,
            selection.deliveryFeeMinor,
            selection.currency,
          ],
        );
      }
      if (!existingPendingOrderId) {
        const savedAddress = await client.query<{ id: string }>(
          `UPDATE marketplace_orders
           SET customer_address_id = $1,
               delivery_address_snapshot = $2::jsonb,
               updated_at = now()
           WHERE id = $3
             AND customer_id = $4
             AND status = 'PENDING_PAYMENT'
             AND customer_address_id IS NULL
           RETURNING id`,
          [
            customerAddressId,
            JSON.stringify(addressSnapshot),
            order.id,
            userId,
          ],
        );

        if (!savedAddress.rows[0]) {
          throw new ConflictException(
            'Could not attach the selected delivery address to the pending order',
          );
        }

        const linked = await client.query<{ id: string }>(
          `UPDATE marketplace_carts
           SET pending_order_id = $1, updated_at = now()
           WHERE id = $2 AND user_id = $3 AND pending_order_id IS NULL
           RETURNING id`,
          [order.id, cart.id, userId],
        );
        if (!linked.rows[0]) {
          throw new ConflictException(
            'The cart already has a pending marketplace order',
          );
        }
      }
      return {
        ...order,
        payment: { status: 'NOT_INITIATED' as const },
      };
    });
  }

  private assertCartEditable(cart: { pending_order_id?: string | null }): void {
    if (cart.pending_order_id) {
      throw new ConflictException(
        'The cart cannot be changed while an order is awaiting payment',
      );
    }
  }

  private async getCartInTransaction(
    client: PoolClient,
    userId: string,
  ): Promise<MarketplaceCartResponse> {
    const cartResult = await client.query<CartRow>(
      `SELECT id, pending_order_id, created_at, updated_at
       FROM marketplace_carts
       WHERE user_id = $1`,
      [userId],
    );
    const cart = cartResult.rows[0];
    if (!cart) {
      return { id: null, items: [], totals: [] };
    }

    const itemsResult = await client.query<CartItemRow>(
      `SELECT item.id, item.product_id, product.seller_id,
              product.name AS product_name,
              COALESCE(
                NULLIF(seller.store_name, ''),
                NULLIF(seller.business_name, ''),
                'Marketplace seller'
              ) AS store_name,
              NULLIF(product.image_url, '') AS product_image_url,
              item.variant_id, item.quantity, item.created_at, item.updated_at,
              (
                product.status = 'LIVE'
                AND product.enabled = true
                AND category.enabled = true
                AND seller.onboarding_status = 'APPROVED'
                AND seller.kyc_status = 'VERIFIED'
                AND seller.risk_status IN ('NORMAL', 'WATCH')
              ) AS product_available,
              EXISTS (
                SELECT 1
                FROM marketplace_product_variants candidate
                WHERE candidate.product_id = product.id
              ) AS has_variants,
              (variant.id IS NOT NULL) AS variant_exists,
              variant.enabled AS variant_enabled,
              CASE WHEN item.variant_id IS NULL
                THEN product.price_minor IS NOT NULL AND product.currency IS NOT NULL
                ELSE variant.price_minor IS NOT NULL AND variant.currency IS NOT NULL
              END AS price_configured,
              GREATEST(
                COALESCE(inventory.on_hand_quantity, 0)
                  - COALESCE(inventory.reserved_quantity, 0),
                0
              ) AS available_quantity,
              COALESCE(
                (
                  SELECT variant_media.id
                  FROM marketplace_product_media variant_media
                  WHERE variant_media.id = variant.image_media_id
                    AND variant_media.product_id = product.id
                    AND variant_media.media_type = 'IMAGE'
                  LIMIT 1
                ),
                (
                  SELECT media.id
                  FROM marketplace_product_media media
                  WHERE media.product_id = product.id
                    AND media.media_type = 'IMAGE'
                  ORDER BY media.display_order, media.created_at, media.id
                  LIMIT 1
                )
              ) AS media_id
       FROM marketplace_cart_items item
       JOIN marketplace_products product ON product.id = item.product_id
       JOIN marketplace_sellers seller ON seller.id = product.seller_id
       JOIN marketplace_product_categories category
         ON category.id = product.category_id
       LEFT JOIN marketplace_product_variants variant
         ON variant.id = item.variant_id
        AND variant.product_id = item.product_id
       LEFT JOIN marketplace_product_inventory inventory
         ON inventory.product_id = item.product_id
        AND inventory.variant_id IS NOT DISTINCT FROM item.variant_id
       WHERE item.cart_id = $1
       ORDER BY item.created_at, item.id`,
      [cart.id],
    );
    const productAttributeSelectionsByItem = new Map<
      string,
      CartItemProductAttributeSelection[]
    >();

    if (itemsResult.rows.length > 0) {
      const selectionsResult =
        await client.query<CartItemProductAttributeSelectionRow>(
          `SELECT
             selected.cart_item_id,
             selected.attribute_id,
             attribute.code AS attribute_code,
             attribute.name AS attribute_name,
             attribute_value.id AS value_id,
             attribute_value.code AS value_code,
             attribute_value.value
           FROM marketplace_cart_item_attribute_selections selected
           JOIN marketplace_product_attributes attribute
             ON attribute.id = selected.attribute_id
           JOIN marketplace_product_attribute_values attribute_value
             ON attribute_value.id = selected.attribute_value_id
            AND attribute_value.attribute_id = selected.attribute_id
           WHERE selected.cart_item_id = ANY($1::uuid[])
           ORDER BY attribute.sort_order, attribute.id,
                    attribute_value.sort_order, attribute_value.id`,
          [itemsResult.rows.map((item) => item.id)],
        );

      for (const row of selectionsResult.rows) {
        let selections = productAttributeSelectionsByItem.get(
          row.cart_item_id,
        );

        if (!selections) {
          selections = [];
          productAttributeSelectionsByItem.set(
            row.cart_item_id,
            selections,
          );
        }

        let attributeSelection = selections.find(
          (selection) => selection.attributeId === row.attribute_id,
        );

        if (!attributeSelection) {
          attributeSelection = {
            attributeId: row.attribute_id,
            attributeCode: row.attribute_code,
            attributeName: row.attribute_name,
            values: [],
          };
          selections.push(attributeSelection);
        }

        attributeSelection.values.push({
          valueId: row.value_id,
          valueCode: row.value_code,
          value: row.value,
        });
      }
    }

    const items: CartItemResult[] = [];
    for (const item of itemsResult.rows) {
      let unavailableReason: string | null = null;
      if (!item.product_available) {
        unavailableReason = 'This product or seller is no longer available.';
      } else if (item.has_variants && !item.variant_id) {
        unavailableReason = 'Choose a product option before checkout.';
      } else if (item.variant_id && (!item.variant_exists || !item.variant_enabled)) {
        unavailableReason = 'This product option is no longer available.';
      } else if (!item.has_variants && item.variant_id) {
        unavailableReason = 'This product option is no longer available.';
      } else if (!item.price_configured) {
        unavailableReason = 'The current product price is unavailable.';
      }

      const price = unavailableReason
        ? null
        : await this.resolvePrice(
            client,
            item.product_id,
            item.seller_id,
            item.variant_id ?? undefined,
          );
      const availableQuantity = Number(
        price && 'availableQuantity' in price
          ? price.availableQuantity
          : item.available_quantity,
      );
      if (!unavailableReason && item.quantity > availableQuantity) {
        unavailableReason = `Only ${availableQuantity} available at the moment.`;
      }
      const attributes = item.variant_id
        ? await this.getVariantAttributes(client, item.product_id, item.variant_id)
        : [];
      items.push({
        ...item,
        price,
        attributes,
        productAttributeSelections:
          productAttributeSelectionsByItem.get(item.id) ?? [],
        unavailableReason,
      });
    }

    const totalsByCurrency = new Map<string, bigint>();
    for (const item of items) {
      if (!item.price) continue;
      const subtotal =
        totalsByCurrency.get(item.price.currency) ?? 0n;
      totalsByCurrency.set(
        item.price.currency,
        subtotal + BigInt(item.price.priceMinor) * BigInt(item.quantity),
      );
    }

    let pendingOrder: MarketplaceCartResponse['pendingOrder'] = null;
    if (cart.pending_order_id) {
      const pendingOrderResult = await client.query<{
        id: string;
        order_number: string;
        status: string;
        currency: string;
        delivery_fee_minor: string | number;
        total_minor: string | number;
        payment_status: string | null;
      }>(
        `SELECT
           order_row.id,
           order_row.order_number::text AS order_number,
           order_row.status,
           order_row.currency,
           order_row.delivery_fee_minor::text AS delivery_fee_minor,
           order_row.total_minor::text AS total_minor,
           payment.state AS payment_status
         FROM marketplace_orders order_row
         LEFT JOIN LATERAL (
           SELECT state
           FROM payments
           WHERE marketplace_order_id = order_row.id
             AND purpose = 'MARKETPLACE_ORDER'
             AND user_id = $2
           ORDER BY created_at DESC, id DESC
           LIMIT 1
         ) payment ON true
         WHERE order_row.id = $1
           AND order_row.customer_id = $2
         LIMIT 1`,
        [cart.pending_order_id, userId],
      );
      const row = pendingOrderResult.rows[0];
      if (row) {
        pendingOrder = {
          id: row.id,
          orderNumber: row.order_number,
          status: row.status,
          currency: row.currency,
          deliveryFeeMinor: this.toSafeMinor(BigInt(row.delivery_fee_minor)),
          totalMinor: this.toSafeMinor(BigInt(row.total_minor)),
          paymentStatus: row.payment_status,
        };
      }
    }

    return {
      id: cart.id,
      pendingOrderId: cart.pending_order_id ?? null,
      pendingOrder,
      createdAt: cart.created_at,
      updatedAt: cart.updated_at,
      items: items.map((item) => ({
        id: item.id,
        productId: item.product_id,
        sellerId: item.seller_id,
        productName: item.product_name,
        sellerName: item.store_name,
        variantId: item.variant_id,
        sku: item.price && 'sku' in item.price ? item.price.sku : null,
        variantAttributes: item.attributes.map((attribute) => ({
          attributeId: attribute.attribute_id,
          attributeCode: attribute.attribute_code,
          attributeName: attribute.attribute_name,
          valueId: attribute.value_id,
          valueCode: attribute.value_code,
          value: attribute.value,
        })),
        productAttributeSelections: item.productAttributeSelections,
        quantity: item.quantity,
        availableQuantity: item.price
          ? 'availableQuantity' in item.price
            ? item.price.availableQuantity
            : Number(item.available_quantity)
          : Number(item.available_quantity),
        unitPriceMinor: item.price?.priceMinor ?? null,
        lineTotalMinor: item.price
          ? this.toSafeMinor(
              BigInt(item.price.priceMinor) * BigInt(item.quantity),
            )
          : null,
        currency: item.price?.currency ?? null,
        imageUrl: item.media_id
          ? `/api/v1/marketplace/products/${item.product_id}/media/${item.media_id}`
          : item.product_image_url,
        isAvailable: item.unavailableReason === null,
        unavailableReason: item.unavailableReason,
        createdAt: item.created_at,
        updatedAt: item.updated_at,
      })),
      totals: Array.from(totalsByCurrency, ([currency, subtotal]) => ({
        currency,
        subtotalMinor: this.toSafeMinor(subtotal),
        totalMinor: this.toSafeMinor(subtotal),
      })),
    };
  }

  private async getProductSeller(
    client: PoolClient,
    productId: string,
  ): Promise<string> {
    const result = await client.query<{ seller_id: string }>(
      `SELECT seller_id
       FROM marketplace_products
       WHERE id = $1
       FOR SHARE`,
      [productId],
    );
    const product = result.rows[0];
    if (!product) {
      throw new NotFoundException('Marketplace product not found');
    }
    return product.seller_id;
  }

  private resolvePrice(
    client: PoolClient,
    productId: string,
    sellerId: string,
    variantId?: string,
  ) {
    return variantId
      ? this.prices.resolveVariantProduct(
          client,
          productId,
          variantId,
          sellerId,
        )
      : this.prices.resolveSimpleProduct(client, productId, sellerId);
  }

  private async getVariantAttributes(
    client: PoolClient,
    productId: string,
    variantId: string,
  ): Promise<CartVariantAttributeRow[]> {
    const result = await client.query<CartVariantAttributeRow>(
      `SELECT selected.attribute_id,
              attribute.code AS attribute_code,
              attribute.name AS attribute_name,
              selected.attribute_value_id AS value_id,
              attribute_value.code AS value_code,
              attribute_value.value
       FROM marketplace_product_variant_attribute_values selected
       JOIN marketplace_product_attributes attribute
         ON attribute.id = selected.attribute_id
       JOIN marketplace_product_attribute_values attribute_value
         ON attribute_value.id = selected.attribute_value_id
        AND attribute_value.attribute_id = selected.attribute_id
       WHERE selected.product_id = $1 AND selected.variant_id = $2
       ORDER BY attribute.sort_order, attribute.id`,
      [productId, variantId],
    );
    return result.rows;
  }

  private async getOwnedItem(
    client: PoolClient,
    userId: string,
    itemId: string,
    lock = false,
  ): Promise<CartItemRow> {
    const result = await client.query<CartItemRow>(
      `SELECT item.id, item.product_id, product.seller_id,
              product.name AS product_name, item.variant_id,
              item.quantity, item.created_at, item.updated_at
       FROM marketplace_cart_items item
       JOIN marketplace_carts cart ON cart.id = item.cart_id
       JOIN marketplace_products product ON product.id = item.product_id
       WHERE cart.user_id = $1 AND item.id = $2
       ${lock ? 'FOR UPDATE OF item' : ''}`,
      [userId, itemId],
    );
    const item = result.rows[0];
    if (!item) {
      throw new NotFoundException('Marketplace cart item not found');
    }
    return item;
  }

  private validateQuantity(quantity: number): void {
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 2147483647) {
      throw new BadRequestException(
        'Cart quantity must be a positive PostgreSQL integer',
      );
    }
  }

  private async validateAvailableStock(
    client: PoolClient,
    productId: string,
    price: MarketplaceResolvedPrice | MarketplaceResolvedVariantPrice,
    quantity: number,
  ): Promise<void> {
    if ('availableQuantity' in price) {
      if (quantity <= price.availableQuantity) return;
      throw new ConflictException(
        'Requested quantity exceeds available stock for this variant',
      );
    }

    const inventoryResult = await client.query<{
      available_quantity: number | string;
    }>(
      `SELECT GREATEST(
                COALESCE(inventory.on_hand_quantity, 0)
                  - COALESCE(inventory.reserved_quantity, 0),
                0
              ) AS available_quantity
       FROM marketplace_products product
       LEFT JOIN marketplace_product_inventory inventory
         ON inventory.product_id = product.id
        AND inventory.variant_id IS NULL
       WHERE product.id = $1
       FOR SHARE OF product`,
      [productId],
    );
    const availableQuantity = Number(
      inventoryResult.rows[0]?.available_quantity ?? 0,
    );
    if (quantity > availableQuantity) {
      throw new ConflictException(
        `Requested quantity exceeds available stock for this product (available: ${availableQuantity})`,
      );
    }
  }

  private toSafeMinor(value: bigint): number {
    if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) {
      throw new BadRequestException(
        'Cart line total is outside the supported integer range',
      );
    }
    return Number(value);
  }
}