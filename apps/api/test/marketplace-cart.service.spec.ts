import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { ExecutionContext } from "@nestjs/common";
import { validate } from "class-validator";
import { JwtAuthGuard } from "../src/common/auth/jwt-auth.guard";
import { AddMarketplaceCartItemDto } from "../src/modules/marketplace-cart/dto/add-marketplace-cart-item.dto";
import { UpdateMarketplaceCartItemDto } from "../src/modules/marketplace-cart/dto/update-marketplace-cart-item.dto";
import { MarketplaceCartController } from "../src/modules/marketplace-cart/marketplace-cart.controller";
import { MarketplaceCartService } from "../src/modules/marketplace-cart/marketplace-cart.service";
import type { LogisticsProviderRouterService } from "../src/modules/providers/routing/logistics-provider-router.service";
import { FeatureGuard } from "../src/common/features/feature.guard";
import { FEATURE_KEY } from "../src/common/features/feature.decorator";

type QueryFunction = (
  query: string,
  values?: unknown[],
) => Promise<{
  rows: Array<Record<string, unknown>>;
  rowCount?: number | null;
}>;

describe("MarketplaceCartService", () => {
  const client = {
    query: jest.fn<ReturnType<QueryFunction>, Parameters<QueryFunction>>(),
  };
  const database = {
    query: jest.fn<ReturnType<QueryFunction>, Parameters<QueryFunction>>(),
    withTransaction: jest.fn((work: (value: typeof client) => unknown) =>
      work(client),
    ),
  };
  const prices = {
    resolveSimpleProduct: jest.fn(),
    resolveVariantProduct: jest.fn(),
  };
  const orders = {
    createPendingPaymentOrder: jest.fn(),
    getPendingPaymentOrder: jest.fn(),
  };
  const logistics = {
    getDeliveryQuotations: jest.fn<
      ReturnType<LogisticsProviderRouterService["getDeliveryQuotations"]>,
      Parameters<LogisticsProviderRouterService["getDeliveryQuotations"]>
    >(),
  };
  const quotations = {
    getCheckoutQuotation: jest.fn(),
    consumeQuotationWithinTransaction: jest.fn(),
  };
  const service = new MarketplaceCartService(
    database as never,
    prices as never,
    orders as never,
    logistics as never,
    quotations as never,
  );
  const cart = {
    id: "cart-id",
    created_at: new Date("2026-10-03T00:00:00Z"),
    updated_at: new Date("2026-10-03T00:00:00Z"),
  };
  const product = {
    id: "product-id",
    product_id: "product-id",
    seller_id: "seller-id",
    product_name: "Product",
    variant_id: null,
    quantity: 2,
    created_at: cart.created_at,
    updated_at: cart.updated_at,
  };
  const simplePrice = { priceMinor: 1250, currency: "USD" };
  const variantPrice = {
    id: "variant-id",
    priceMinor: 2000,
    currency: "USD",
    sku: "SKU-01",
    availableQuantity: 3,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    client.query.mockReset();
    database.query.mockReset();
    database.withTransaction.mockImplementation(
      (work: (value: typeof client) => unknown) => work(client),
    );
    client.query.mockResolvedValue({ rows: [], rowCount: 0 });
    prices.resolveSimpleProduct.mockResolvedValue(simplePrice);
    prices.resolveVariantProduct.mockResolvedValue(variantPrice);
    orders.createPendingPaymentOrder.mockResolvedValue({
      id: "pending-order-id",
      status: "PENDING_PAYMENT",
      totalMinor: 2500,
      currency: "USD",
      items: [],
    });
    orders.getPendingPaymentOrder.mockResolvedValue({
      id: "pending-order-id",
      status: "PENDING_PAYMENT",
      totalMinor: 2500,
      currency: "USD",
      items: [],
    });
  });

  const checkoutSellerId = "00000000-0000-4000-8000-000000000001";
  const checkoutQuoteId = "00000000-0000-4000-8000-000000000002";
  const checkoutLocationId = "00000000-0000-4000-8000-000000000003";

  function configureCheckoutMocks(): void {
    client.query.mockImplementation((sql: string) => {
      if (
        sql.includes("FROM marketplace_carts") &&
        sql.includes("FOR UPDATE")
      ) {
        return Promise.resolve({
          rows: [{ id: "owned-cart-id", pending_order_id: null }],
        });
      }
      if (sql.includes("FROM marketplace_carts")) {
        return Promise.resolve({ rows: [cart] });
      }
      if (sql.includes("FROM marketplace_customer_addresses")) {
        return Promise.resolve({
          rows: [
            {
              id: "address-id",
              recipient_name: "Test Customer",
              recipient_phone: "+2348000000000",
              address_line1: "1 Test Street",
              address_line2: "Flat 4",
              city: "Lagos",
              state_province: "Lagos",
              postal_code: "100001",
              country_code: "NG",
              latitude: null,
              longitude: null,
            },
          ],
        });
      }
      if (sql.includes('item.product_id AS "productId"')) {
        return Promise.resolve({
          rows: [
            {
              productId: "product-id",
              sellerId: checkoutSellerId,
              variantId: null,
              quantity: 2,
            },
          ],
        });
      }
      if (sql.includes("FROM marketplace_cart_items item")) {
        return Promise.resolve({
          rows: [
            {
              id: "cart-line-id",
              product_id: "product-id",
              seller_id: checkoutSellerId,
              product_name: "Product",
              store_name: "Seller",
              product_image_url: null,
              variant_id: null,
              quantity: 2,
              created_at: cart.created_at,
              updated_at: cart.updated_at,
              product_available: true,
              has_variants: false,
              variant_exists: false,
              variant_enabled: null,
              price_configured: true,
              available_quantity: 10,
              media_id: null,
            },
          ],
        });
      }
      if (sql.includes("FROM marketplace_seller_locations")) {
        return Promise.resolve({
          rows: [
            {
              id: checkoutLocationId,
              address_line1: "1 Seller Street",
              address_line2: null,
              city: "Lagos",
              state_province: "Lagos",
              postal_code: "100001",
              country_code: "NG",
              latitude: null,
              longitude: null,
            },
          ],
        });
      }
      if (
        sql.includes("UPDATE marketplace_orders") ||
        sql.includes("UPDATE marketplace_carts")
      ) {
        return Promise.resolve({ rows: [{ id: "pending-order-id" }] });
      }
      return Promise.resolve({ rows: [] });
    });
    orders.createPendingPaymentOrder.mockResolvedValue({
      id: "pending-order-id",
      orderNumber: "1000001",
      status: "PENDING_PAYMENT",
      subtotalMinor: 2500,
      deliveryFeeMinor: 500,
      totalMinor: 3000,
      currency: "USD",
      items: [],
    });
    quotations.getCheckoutQuotation.mockResolvedValue({
      quotationId: checkoutQuoteId,
      sellerId: checkoutSellerId,
      sellerLocationId: checkoutLocationId,
      providerId: "provider-id",
      providerConfigurationId: "provider-configuration-id",
      deliveryFeeMinor: 500,
      currency: "USD",
    });
    quotations.consumeQuotationWithinTransaction.mockResolvedValue({
      quotationId: checkoutQuoteId,
      sellerId: checkoutSellerId,
      sellerLocationId: checkoutLocationId,
      providerId: "provider-id",
      providerConfigurationId: "provider-configuration-id",
      deliveryFeeMinor: 500,
      currency: "USD",
    });
  }

  it("returns the correct seller ID for each fulfillment in a multi-seller customer order", async () => {
    database.query
      .mockResolvedValueOnce({
        rows: [
          {
            id: "multi-seller-order-id",
            order_number: "CHM-ORDER-001",
            status: "PROCESSING",
            currency: "NGN",
            subtotal_minor: "1000000",
            delivery_fee_minor: "4000",
            total_minor: "1004000",
            created_at: new Date("2026-12-11T08:00:00Z"),
            payment_id: null,
            payment_reference: null,
            payment_state: null,
            payment_provider_status: null,
            payment_provider_name: null,
            payment_provider_reference: null,
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [
          {
            order_id: "multi-seller-order-id",
            seller_id: "seller-one-id",
            status: "IN_TRANSIT",
            tracking_reference: "TRACK-SELLER-ONE",
            provider_name: "Provider One",
            delivery_fee_minor: "1500",
            delivery_currency: "NGN",
          },
          {
            order_id: "multi-seller-order-id",
            seller_id: "seller-two-id",
            status: "PROCESSING",
            tracking_reference: "TRACK-SELLER-TWO",
            provider_name: "Provider Two",
            delivery_fee_minor: "2500",
            delivery_currency: "NGN",
          },
        ],
      });

    const result = await service.getCustomerOrders("customer-id");

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe("multi-seller-order-id");
    expect(result[0].fulfillments).toEqual([
      {
        sellerId: "seller-one-id",
        status: "IN_TRANSIT",
        trackingReference: "TRACK-SELLER-ONE",
        providerName: "Provider One",
        deliveryFeeMinor: 1500,
        currency: "NGN",
      },
      {
        sellerId: "seller-two-id",
        status: "PROCESSING",
        trackingReference: "TRACK-SELLER-TWO",
        providerName: "Provider Two",
        deliveryFeeMinor: 2500,
        currency: "NGN",
      },
    ]);

    expect(database.query).toHaveBeenCalledTimes(3);
    expect(database.query.mock.calls[2][0]).toContain(
      "fulfillment.seller_id",
    );
  });
  it("only returns order details when the requesting customer owns the order", async () => {
    database.query.mockResolvedValueOnce({ rows: [] });

    await expect(
      service.getCustomerOrderDetails("another-customer-id", "order-id"),
    ).rejects.toThrow(NotFoundException);

    expect(database.query).toHaveBeenCalledTimes(1);
    expect(database.query.mock.calls[0]?.[0]).toContain(
      "o.id = $1 AND o.customer_id = $2",
    );
    expect(database.query.mock.calls[0]?.[1]).toEqual([
      "order-id",
      "another-customer-id",
    ]);
  });

  it("returns the owned order items, address, payment, tracking, and status history", async () => {
    const placedAt = new Date("2026-10-03T00:00:00Z");
    const shippedAt = new Date("2026-10-04T00:00:00Z");
    database.query
      .mockResolvedValueOnce({
        rows: [
          {
            id: "order-id",
            order_number: "1000123",
            status: "PROCESSING",
            currency: "NGN",
            subtotal_minor: "1200",
            delivery_fee_minor: "0",
            total_minor: "1200",
            created_at: placedAt,
            updated_at: shippedAt,
            delivery_address_snapshot: { city: "Lagos" },
            payment_id: "payment-id",
            payment_reference: "payment-reference",
            payment_state: "SUCCESSFUL",
            payment_provider_status: "success",
            payment_provider_name: "provider",
            payment_provider_reference: "provider-reference",
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            product_id: "product-id",
            product_name_snapshot: "Native Wear",
            seller_name_snapshot: "Store",
            product_description_snapshot: "Description",
            variant_description_snapshot: [],
            sku_snapshot: null,
            quantity: 1,
            unit_price_minor: "1200",
            line_total_minor: "1200",
            currency: "NGN",
            media_id: "media-id",
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            fulfillment_id: "fulfillment-id",
            seller_id: "seller-id",
            status: "IN_TRANSIT",
            tracking_reference: "TRACK-01",
            provider_name: null,
            delivery_fee_minor: "0",
            delivery_currency: null,
            event_id: "event-id",
            event_status: "IN_TRANSIT",
            provider_status: null,
            description: "Parcel moving",
            location: "Lagos",
            occurred_at: shippedAt,
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [{ status: "PROCESSING", changed_at: shippedAt }],
      });

    const result = await service.getCustomerOrderDetails(
      "customer-id",
      "order-id",
    );

    expect(result.items).toEqual([
      {
        productId: "product-id",
        productName: "Native Wear",
        sellerName: "Store",
        variantAttributes: [],
        productAttributeSelections: [],
        quantity: 1,
        unitPriceMinor: 1200,
        lineTotalMinor: 1200,
        currency: "NGN",
        imageUrl: "/api/v1/marketplace/products/product-id/media/media-id",
      },
    ]);
    expect(result.deliveryAddress).toEqual({ city: "Lagos" });
    expect(result.payment?.state).toBe("SUCCESSFUL");
    expect(result.fulfillments[0]).toMatchObject({
      sellerId: "seller-id",
      status: "IN_TRANSIT",
      trackingReference: "TRACK-01",
      events: [{ description: "Parcel moving", location: "Lagos" }],
    });
    expect(result.statusHistory).toEqual([
      { status: "PROCESSING", changedAt: shippedAt.toISOString() },
    ]);
  });

  it("deletes items and clears the matching pending order from the owned cart", async () => {
    client.query
      .mockResolvedValueOnce({
        rows: [
          {
            id: "owned-cart-id",
            pending_order_id: "settled-order-id",
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ id: "owned-cart-id" }] });

    await service.finalizePendingOrderCart(
      client as never,
      "authenticated-user-id",
      "settled-order-id",
    );

    expect(client.query).toHaveBeenCalledTimes(3);
    expect(client.query.mock.calls[0]?.[0]).toContain("WHERE user_id = $1");
    expect(client.query.mock.calls[0]?.[0]).toContain("FOR UPDATE");
    expect(client.query.mock.calls[0]?.[1]).toEqual(["authenticated-user-id"]);
    expect(client.query.mock.calls[1]?.[0]).toContain(
      "DELETE FROM marketplace_cart_items",
    );
    expect(client.query.mock.calls[1]?.[1]).toEqual(["owned-cart-id"]);
    expect(client.query.mock.calls[2]?.[0]).toContain(
      "SET pending_order_id = NULL",
    );
    expect(client.query.mock.calls[2]?.[0]).toContain("pending_order_id = $3");
    expect(client.query.mock.calls[2]?.[1]).toEqual([
      "owned-cart-id",
      "authenticated-user-id",
      "settled-order-id",
    ]);
  });

  it("unlocks the cart after failed payment without deleting cart items", async () => {
    client.query
      .mockResolvedValueOnce({
        rows: [
          {
            id: "owned-cart-id",
            pending_order_id: "failed-order-id",
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [{ id: "owned-cart-id" }],
      });

    await service.releasePendingOrderCart(
      client as never,
      "authenticated-user-id",
      "failed-order-id",
    );

    expect(client.query).toHaveBeenCalledTimes(2);
    expect(client.query.mock.calls[0]?.[0]).toContain("WHERE user_id = $1");
    expect(client.query.mock.calls[0]?.[0]).toContain("FOR UPDATE");
    expect(client.query.mock.calls[0]?.[1]).toEqual(["authenticated-user-id"]);
    expect(client.query.mock.calls[1]?.[0]).toContain(
      "SET pending_order_id = NULL",
    );
    expect(client.query.mock.calls[1]?.[0]).toContain("WHERE id = $1");
    expect(client.query.mock.calls[1]?.[0]).toContain("AND user_id = $2");
    expect(client.query.mock.calls[1]?.[0]).toContain(
      "AND pending_order_id = $3",
    );
    expect(client.query.mock.calls[1]?.[1]).toEqual([
      "owned-cart-id",
      "authenticated-user-id",
      "failed-order-id",
    ]);
    expect(
      client.query.mock.calls.some(([query]) =>
        String(query).includes("DELETE FROM marketplace_cart_items"),
      ),
    ).toBe(false);
  });

  it("rejects a cart linked to a different order without changing it", async () => {
    client.query.mockResolvedValueOnce({
      rows: [
        {
          id: "owned-cart-id",
          pending_order_id: "different-order-id",
        },
      ],
    });

    await expect(
      service.finalizePendingOrderCart(
        client as never,
        "authenticated-user-id",
        "settled-order-id",
      ),
    ).rejects.toThrow(ConflictException);
    expect(client.query).toHaveBeenCalledTimes(1);
  });

  it("rejects finalization when the owned cart has no pending order", async () => {
    client.query.mockResolvedValueOnce({
      rows: [{ id: "owned-cart-id", pending_order_id: null }],
    });

    await expect(
      service.finalizePendingOrderCart(
        client as never,
        "authenticated-user-id",
        "settled-order-id",
      ),
    ).rejects.toThrow(ConflictException);

    expect(client.query).toHaveBeenCalledTimes(1);
  });

  it("rejects finalization when the authenticated customer has no cart", async () => {
    client.query.mockResolvedValueOnce({ rows: [] });

    await expect(
      service.finalizePendingOrderCart(
        client as never,
        "authenticated-user-id",
        "settled-order-id",
      ),
    ).rejects.toThrow(ConflictException);

    expect(client.query.mock.calls[0]?.[1]).toEqual(["authenticated-user-id"]);
    expect(client.query).toHaveBeenCalledTimes(1);
  });

  it("propagates item deletion failure without clearing the pending order link", async () => {
    client.query
      .mockResolvedValueOnce({
        rows: [
          {
            id: "owned-cart-id",
            pending_order_id: "settled-order-id",
          },
        ],
      })
      .mockRejectedValueOnce(new Error("cart item deletion failed"));

    await expect(
      service.finalizePendingOrderCart(
        client as never,
        "authenticated-user-id",
        "settled-order-id",
      ),
    ).rejects.toThrow("cart item deletion failed");
    expect(client.query).toHaveBeenCalledTimes(2);
  });

  it("propagates cart-link clearing failure so the caller transaction can roll back deletion", async () => {
    client.query
      .mockResolvedValueOnce({
        rows: [
          {
            id: "owned-cart-id",
            pending_order_id: "settled-order-id",
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [] })
      .mockRejectedValueOnce(new Error("cart link update failed"));

    await expect(
      service.finalizePendingOrderCart(
        client as never,
        "authenticated-user-id",
        "settled-order-id",
      ),
    ).rejects.toThrow("cart link update failed");
    expect(client.query).toHaveBeenCalledTimes(3);
  });

  const mockSimpleAdd = (
    existingItems: Array<Record<string, unknown>> = [],
  ) => {
    client.query
      .mockResolvedValueOnce({ rows: [cart] })
      .mockResolvedValueOnce({ rows: [{ seller_id: "seller-id" }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: existingItems })
      .mockResolvedValueOnce({ rows: [{ available_quantity: 100 }] })
      .mockResolvedValueOnce({
        rows: existingItems.length ? [] : [{ id: "new-line-id" }],
      })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [cart] })
      .mockResolvedValueOnce({
        rows: [
          {
            ...product,
            store_name: "Store",
            product_available: true,
            has_variants: false,
            variant_exists: false,
            variant_enabled: null,
            price_configured: true,
            available_quantity: 100,
            media_id: null,
            quantity: existingItems.length
              ? Number(existingItems[0]?.quantity) + 3
              : 2,
          },
        ],
      });
  };

  it("adds a simple product for the authenticated account and resolves its price server-side", async () => {
    mockSimpleAdd();

    const result = await service.addItem("authenticated-user-id", {
      productId: product.id,
      quantity: 2,
    });

    expect(result.items).toMatchObject([
      {
        productId: product.id,
        productName: "Product",
        variantId: null,
        quantity: 2,
        unitPriceMinor: 1250,
        lineTotalMinor: 2500,
        currency: "USD",
      },
    ]);
    expect(client.query.mock.calls[0]?.[1]).toEqual(["authenticated-user-id"]);
    expect(prices.resolveSimpleProduct).toHaveBeenCalledWith(
      client,
      product.id,
      "seller-id",
    );
    expect(client.query.mock.calls[4]?.[0]).toContain(
      "marketplace_product_inventory",
    );
    expect(client.query.mock.calls[5]?.[1]).toEqual([
      "cart-id",
      product.id,
      null,
      2,
      "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
    ]);
  });

  it("requires a selected matching variant for variant products", async () => {
    client.query
      .mockResolvedValueOnce({ rows: [cart] })
      .mockResolvedValueOnce({ rows: [{ seller_id: "seller-id" }] });
    prices.resolveSimpleProduct.mockRejectedValueOnce(
      new BadRequestException("A variant must be selected"),
    );

    await expect(
      service.addItem("user-id", {
        productId: product.id,
        quantity: 1,
      }),
    ).rejects.toThrow(BadRequestException);
    expect(client.query).toHaveBeenCalledTimes(2);

    client.query
      .mockReset()
      .mockResolvedValueOnce({ rows: [cart] })
      .mockResolvedValueOnce({ rows: [{ seller_id: "seller-id" }] });
    prices.resolveVariantProduct.mockRejectedValueOnce(
      new NotFoundException("Marketplace product variant not found"),
    );
    await expect(
      service.addItem("user-id", {
        productId: product.id,
        variantId: "variant-from-another-product",
        quantity: 1,
      }),
    ).rejects.toThrow(NotFoundException);
    expect(prices.resolveVariantProduct).toHaveBeenLastCalledWith(
      client,
      product.id,
      "variant-from-another-product",
      "seller-id",
    );
  });

  it("rejects inactive products and disabled variants through the price resolver", async () => {
    client.query
      .mockResolvedValueOnce({ rows: [cart] })
      .mockResolvedValueOnce({ rows: [{ seller_id: "seller-id" }] });
    prices.resolveSimpleProduct.mockRejectedValueOnce(
      new ConflictException("Marketplace product is not available"),
    );
    await expect(
      service.addItem("user-id", { productId: product.id, quantity: 1 }),
    ).rejects.toThrow(ConflictException);
    expect(client.query).toHaveBeenCalledTimes(2);

    client.query
      .mockReset()
      .mockResolvedValueOnce({ rows: [cart] })
      .mockResolvedValueOnce({ rows: [{ seller_id: "seller-id" }] });
    prices.resolveVariantProduct.mockRejectedValueOnce(
      new ConflictException("Marketplace product variant is disabled"),
    );
    await expect(
      service.addItem("user-id", {
        productId: product.id,
        variantId: "variant-id",
        quantity: 1,
      }),
    ).rejects.toThrow(ConflictException);
    expect(client.query).toHaveBeenCalledTimes(2);
  });

  it("merges duplicate simple cart lines by increasing quantity", async () => {
    mockSimpleAdd([{ id: "line-id", quantity: 4 }]);

    const result = await service.addItem("user-id", {
      productId: product.id,
      quantity: 3,
    });

    expect(client.query.mock.calls[5]?.[0]).toContain(
      "UPDATE marketplace_cart_items",
    );
    expect(client.query.mock.calls[5]?.[1]).toEqual([7, "line-id", "cart-id"]);
    expect(result.items[0]?.quantity).toBe(7);
  });

  it("keeps selected variant lines distinct and resolves the current variant price", async () => {
    client.query
      .mockResolvedValueOnce({ rows: [cart] })
      .mockResolvedValueOnce({ rows: [{ seller_id: "seller-id" }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ id: "new-line-id" }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [cart] })
      .mockResolvedValueOnce({
        rows: [
          {
            ...product,
            store_name: "Store",
            variant_id: "variant-id",
            quantity: 2,
            product_available: true,
            has_variants: true,
            variant_exists: true,
            variant_enabled: true,
            price_configured: true,
            available_quantity: 3,
            media_id: null,
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [
          {
            attribute_id: "configured-attribute",
            attribute_code: "configured-code",
            attribute_name: "Configured attribute",
            value_id: "configured-value",
            value_code: "value-code",
            value: "Configured value",
          },
        ],
      });

    const result = await service.addItem("user-id", {
      productId: product.id,
      variantId: "variant-id",
      quantity: 2,
    });

    expect(prices.resolveVariantProduct).toHaveBeenCalledWith(
      client,
      product.id,
      "variant-id",
      "seller-id",
    );
    expect(client.query.mock.calls[3]?.[1]).toEqual([
      "cart-id",
      product.id,
      "variant-id",
      "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
    ]);
    expect(result.items[0]).toMatchObject({
      variantId: "variant-id",
      sku: "SKU-01",
      quantity: 2,
      unitPriceMinor: 2000,
      lineTotalMinor: 4000,
      variantAttributes: [
        {
          attributeCode: "configured-code",
          valueCode: "value-code",
        },
      ],
    });
  });

  it("rejects adding a variant quantity beyond available stock", async () => {
    client.query
      .mockResolvedValueOnce({ rows: [cart] })
      .mockResolvedValueOnce({ rows: [{ seller_id: "seller-id" }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });

    await expect(
      service.addItem("user-id", {
        productId: product.id,
        variantId: "variant-id",
        quantity: 4,
      }),
    ).rejects.toThrow(
      "Requested quantity exceeds available stock for this variant",
    );
    expect(client.query).toHaveBeenCalledTimes(4);
    expect(
      client.query.mock.calls.some(([query]) =>
        String(query).includes("INSERT INTO marketplace_cart_items"),
      ),
    ).toBe(false);
  });

  it("rejects a simple-product cart quantity beyond current inventory", async () => {
    client.query
      .mockResolvedValueOnce({ rows: [cart] })
      .mockResolvedValueOnce({ rows: [{ seller_id: "seller-id" }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ available_quantity: 1 }] });

    await expect(
      service.addItem("user-id", {
        productId: product.id,
        quantity: 2,
      }),
    ).rejects.toThrow(
      "Requested quantity exceeds available stock for this product (available: 1)",
    );
    expect(client.query).toHaveBeenCalledTimes(5);
    expect(
      client.query.mock.calls.some(([query]) =>
        String(query).includes("INSERT INTO marketplace_cart_items"),
      ),
    ).toBe(false);
  });

  it("rejects invalid quantities and unsafe combined quantity", async () => {
    for (const quantity of [0, -1, 1.5, 2147483648]) {
      await expect(
        service.addItem("user-id", {
          productId: product.id,
          quantity,
        }),
      ).rejects.toThrow(BadRequestException);
    }
    expect(database.withTransaction).not.toHaveBeenCalled();

    client.query
      .mockResolvedValueOnce({ rows: [cart] })
      .mockResolvedValueOnce({ rows: [{ seller_id: "seller-id" }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [{ id: "line-id", quantity: 2147483647 }],
      });
    await expect(
      service.addItem("user-id", {
        productId: product.id,
        quantity: 1,
      }),
    ).rejects.toThrow(BadRequestException);
    expect(
      client.query.mock.calls.some(([query]) =>
        String(query).includes("UPDATE marketplace_cart_items"),
      ),
    ).toBe(false);
  });

  it("uses resolved price instead of client-supplied price and currency fields", async () => {
    mockSimpleAdd();
    const item = {
      productId: product.id,
      quantity: 2,
      priceMinor: 1,
      currency: "GBP",
    } as never;

    const result = await service.addItem("user-id", item);

    expect(result.items[0]).toMatchObject({
      unitPriceMinor: 1250,
      currency: "USD",
      lineTotalMinor: 2500,
    });
    expect(
      client.query.mock.calls.flatMap(([, values]) => values ?? []),
    ).not.toContain(1);
    const dto = Object.assign(new AddMarketplaceCartItemDto(), {
      productId: product.id,
      quantity: 1,
      priceMinor: 1,
      currency: "GBP",
    });
    const errors = await validate(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(["priceMinor", "currency"]),
    );
  });

  it("updates and removes only a cart item belonging to the authenticated account", async () => {
    client.query
      .mockResolvedValueOnce({ rows: [{ id: "cart-id" }] })
      .mockResolvedValueOnce({ rows: [] });
    await expect(
      service.updateItemQuantity("other-user-id", "line-id", 2),
    ).rejects.toThrow(NotFoundException);
    expect(client.query.mock.calls[1]?.[1]).toEqual([
      "other-user-id",
      "line-id",
    ]);

    client.query
      .mockReset()
      .mockResolvedValueOnce({ rows: [{ id: "cart-id" }] })
      .mockResolvedValueOnce({ rows: [] });
    await expect(
      service.removeItem("other-user-id", "line-id"),
    ).rejects.toThrow(NotFoundException);
    expect(client.query.mock.calls[0]?.[1]).toEqual(["other-user-id"]);
    expect(client.query.mock.calls[1]?.[1]).toEqual(["cart-id", "line-id"]);
  });

  it("returns an empty cart without creating one and can clear an owned cart", async () => {
    client.query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [cart] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });

    await expect(service.getCart("user-id")).resolves.toEqual({
      id: null,
      items: [],
      totals: [],
    });
    await expect(service.clearCart("user-id")).resolves.toEqual({
      cleared: true,
    });
    expect(client.query.mock.calls[0]?.[1]).toEqual(["user-id"]);
    expect(client.query.mock.calls[1]?.[1]).toEqual(["user-id"]);
    expect(client.query.mock.calls[2]?.[1]).toEqual(["cart-id"]);
  });

  it("returns an empty totals array when an existing cart has no items", async () => {
    client.query
      .mockResolvedValueOnce({ rows: [cart] })
      .mockResolvedValueOnce({ rows: [] });

    await expect(service.getCart("user-id")).resolves.toMatchObject({
      id: "cart-id",
      items: [],
      totals: [],
    });
  });

  it("includes current seller, image, inventory, and backend-calculated totals in cart reads", async () => {
    client.query.mockResolvedValueOnce({ rows: [cart] }).mockResolvedValueOnce({
      rows: [
        {
          id: "line-id",
          product_id: "product-id",
          seller_id: "seller-id",
          product_name: "Native Wear",
          store_name: "Edith Luxury",
          variant_id: null,
          quantity: 2,
          created_at: cart.created_at,
          updated_at: cart.updated_at,
          product_available: true,
          has_variants: false,
          variant_exists: false,
          variant_enabled: null,
          price_configured: true,
          available_quantity: 5,
          media_id: "media-id",
        },
      ],
    });

    const result = await service.getCart("user-id");

    expect(result.items[0]).toMatchObject({
      sellerName: "Edith Luxury",
      imageUrl: "/api/v1/marketplace/products/product-id/media/media-id",
      availableQuantity: 5,
      isAvailable: true,
      unitPriceMinor: 1250,
      lineTotalMinor: 2500,
    });
    expect(result.totals).toEqual([
      { currency: "USD", subtotalMinor: 2500, totalMinor: 2500 },
    ]);
  });

  it("falls back to the catalog image URL when no media record is selected", async () => {
    client.query.mockResolvedValueOnce({ rows: [cart] }).mockResolvedValueOnce({
      rows: [
        {
          id: "line-id",
          product_id: "product-id",
          seller_id: "seller-id",
          product_name: "Native Wear",
          store_name: "Edith Luxury",
          product_image_url: "https://cdn.example.com/native.jpg",
          variant_id: null,
          quantity: 1,
          created_at: cart.created_at,
          updated_at: cart.updated_at,
          product_available: true,
          has_variants: false,
          variant_exists: false,
          variant_enabled: null,
          price_configured: true,
          available_quantity: 5,
          media_id: null,
        },
      ],
    });

    const result = await service.getCart("user-id");

    expect(result.items[0]?.imageUrl).toBe(
      "https://cdn.example.com/native.jpg",
    );
  });

  it("includes the existing pending order details in a linked cart response", async () => {
    client.query
      .mockResolvedValueOnce({
        rows: [
          {
            id: "cart-id",
            pending_order_id: "pending-order-id",
            created_at: cart.created_at,
            updated_at: cart.updated_at,
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [
          {
            id: "pending-order-id",
            order_number: "1000123",
            status: "PENDING_PAYMENT",
            currency: "NGN",
            delivery_fee_minor: "0",
            total_minor: "4000000",
            payment_status: "PENDING",
          },
        ],
      });

    const result = await service.getCart("user-id");

    expect(result.pendingOrderId).toBe("pending-order-id");
    expect(result.pendingOrder).toEqual({
      id: "pending-order-id",
      orderNumber: "1000123",
      status: "PENDING_PAYMENT",
      currency: "NGN",
      deliveryFeeMinor: 0,
      totalMinor: 4000000,
      paymentStatus: "PENDING",
    });
  });

  it("keeps unavailable cart products visible with a reason so customers can remove them", async () => {
    client.query.mockResolvedValueOnce({ rows: [cart] }).mockResolvedValueOnce({
      rows: [
        {
          id: "line-id",
          product_id: "product-id",
          seller_id: "seller-id",
          product_name: "Native Wear",
          store_name: "Edith Luxury",
          variant_id: null,
          quantity: 2,
          created_at: cart.created_at,
          updated_at: cart.updated_at,
          product_available: false,
          has_variants: false,
          variant_exists: false,
          variant_enabled: null,
          price_configured: true,
          available_quantity: 0,
          media_id: "media-id",
        },
      ],
    });

    const result = await service.getCart("user-id");

    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      isAvailable: false,
      unavailableReason: "This product or seller is no longer available.",
      imageUrl: "/api/v1/marketplace/products/product-id/media/media-id",
    });
    expect(prices.resolveSimpleProduct).not.toHaveBeenCalled();
    expect(result.totals).toEqual([]);
  });

  it("keeps disabled variant cart lines visible with their selected attributes but no price", async () => {
    client.query
      .mockResolvedValueOnce({ rows: [cart] })
      .mockResolvedValueOnce({
        rows: [
          {
            id: "line-id",
            product_id: "product-id",
            seller_id: "seller-id",
            product_name: "Native Wear",
            store_name: "Edith Luxury",
            variant_id: "variant-id",
            quantity: 2,
            created_at: cart.created_at,
            updated_at: cart.updated_at,
            product_available: true,
            has_variants: true,
            variant_exists: true,
            variant_enabled: false,
            price_configured: true,
            available_quantity: 4,
            media_id: "media-id",
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [
          {
            attribute_id: "size-attribute-id",
            attribute_code: "size",
            attribute_name: "Size",
            value_id: "size-value-id",
            value_code: "xl",
            value: "XL",
          },
        ],
      });

    const result = await service.getCart("user-id");

    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      id: "line-id",
      productId: "product-id",
      variantId: "variant-id",
      quantity: 2,
      variantAttributes: [
        {
          attributeId: "size-attribute-id",
          attributeCode: "size",
          attributeName: "Size",
          valueId: "size-value-id",
          valueCode: "xl",
          value: "XL",
        },
      ],
      sku: null,
      unitPriceMinor: null,
      lineTotalMinor: null,
      currency: null,
      isAvailable: false,
      unavailableReason: "This product option is no longer available.",
    });
    expect(result.totals).toEqual([]);
    expect(prices.resolveVariantProduct).not.toHaveBeenCalled();
    expect(prices.resolveSimpleProduct).not.toHaveBeenCalled();
    expect(client.query).toHaveBeenCalledTimes(4);
    expect(client.query.mock.calls[1]?.[0]).toContain(
      "LEFT JOIN marketplace_product_variants variant",
    );
  });
  it("rejects unauthenticated requests through the global JWT guard", async () => {
    const guard = new JwtAuthGuard(
      { getAllAndOverride: jest.fn().mockReturnValue(false) } as never,
      {} as never,
      {} as never,
    );
    const context = {
      getHandler: jest.fn(),
      getClass: jest.fn(),
      switchToHttp: () => ({
        getRequest: () => ({ headers: {} }),
      }),
    } as unknown as ExecutionContext;

    await expect(guard.canActivate(context)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it("uses authenticated user context for cart controller operations", async () => {
    const carts = {
      addItem: jest.fn().mockResolvedValue({ id: "cart-id" }),
      checkout: jest.fn().mockResolvedValue({ id: "order-id" }),
      getCustomerOrderDetails: jest.fn().mockResolvedValue({ id: "order-id" }),
    };
    const controller = new MarketplaceCartController(carts as never);

    await controller.checkout({ id: "authenticated-user-id" } as never, {
      customerAddressId: "address-id",
    });
    await controller.addItem({ id: "authenticated-user-id" } as never, {
      productId: product.id,
      quantity: 1,
    });
    await controller.getCustomerOrderDetails(
      { id: "authenticated-user-id" } as never,
      "order-id",
    );
    expect(carts.checkout).toHaveBeenCalledWith(
      "authenticated-user-id",
      "address-id",
      undefined,
    );
    expect(carts.addItem).toHaveBeenCalledWith("authenticated-user-id", {
      productId: product.id,
      quantity: 1,
    });
    expect(carts.getCustomerOrderDetails).toHaveBeenCalledWith(
      "authenticated-user-id",
      "order-id",
    );
  });

  it("rejects checkout without creating or accessing another account cart", async () => {
    client.query.mockResolvedValueOnce({ rows: [] });

    await expect(
      service.checkout("authenticated-user-id", "address-id"),
    ).rejects.toThrow(BadRequestException);
    expect(client.query.mock.calls[0]?.[1]).toEqual(["authenticated-user-id"]);
    expect(client.query.mock.calls[0]?.[0]).toContain("WHERE user_id = $1");
    expect(client.query.mock.calls[0]?.[0]).toContain("FOR UPDATE");
    expect(orders.createPendingPaymentOrder).not.toHaveBeenCalled();
  });

  it("rejects an empty owned cart", async () => {
    client.query
      .mockResolvedValueOnce({
        rows: [{ id: "owned-cart-id", pending_order_id: null }],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            id: "address-id",
            recipient_name: "Test Customer",
            recipient_phone: "+2348000000000",
            address_line1: "1 Test Street",
            address_line2: null,
            city: "Lagos",
            state_province: "Lagos",
            postal_code: null,
            country_code: "NG",
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [] });

    await expect(
      service.checkout("authenticated-user-id", "address-id"),
    ).rejects.toThrow(BadRequestException);
    expect(client.query.mock.calls[1]?.[1]).toEqual([
      "address-id",
      "authenticated-user-id",
    ]);
    expect(client.query.mock.calls[2]?.[1]).toEqual(["owned-cart-id"]);
    expect(orders.createPendingPaymentOrder).not.toHaveBeenCalled();
  });

  it("rejects a delivery address that is missing, disabled, or belongs to another customer", async () => {
    client.query
      .mockResolvedValueOnce({
        rows: [{ id: "owned-cart-id", pending_order_id: null }],
      })
      .mockResolvedValueOnce({ rows: [] });

    await expect(
      service.checkout("authenticated-user-id", "unavailable-address-id"),
    ).rejects.toThrow(BadRequestException);

    expect(client.query).toHaveBeenCalledTimes(2);
    expect(client.query.mock.calls[1]?.[0]).toContain(
      "customer_id = $2 AND enabled = true",
    );
    expect(client.query.mock.calls[1]?.[1]).toEqual([
      "unavailable-address-id",
      "authenticated-user-id",
    ]);
    expect(orders.createPendingPaymentOrder).not.toHaveBeenCalled();
  });

  it("rejects checkout when an existing pending order uses a different delivery address", async () => {
    client.query
      .mockResolvedValueOnce({
        rows: [
          {
            id: "owned-cart-id",
            pending_order_id: "pending-order-id",
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            id: "new-address-id",
            recipient_name: "Test Customer",
            recipient_phone: "+2348000000000",
            address_line1: "2 New Street",
            address_line2: null,
            city: "Lagos",
            state_province: "Lagos",
            postal_code: null,
            country_code: "NG",
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [{ customer_address_id: "previous-address-id" }],
      });

    await expect(
      service.checkout("authenticated-user-id", "new-address-id"),
    ).rejects.toThrow(ConflictException);

    expect(client.query).toHaveBeenCalledTimes(3);
    expect(client.query.mock.calls[2]?.[0]).toContain(
      "FROM marketplace_orders",
    );
    expect(orders.getPendingPaymentOrder).not.toHaveBeenCalled();
    expect(orders.createPendingPaymentOrder).not.toHaveBeenCalled();
  });

  it("derives one quoted shipment per seller from saved addresses and pickup locations", async () => {
    configureCheckoutMocks();
    logistics.getDeliveryQuotations.mockResolvedValue({
      quotations: [
        {
          quotationId: checkoutQuoteId,
          providerId: "00000000-0000-4000-8000-000000000004",
          providerConfigurationId: "00000000-0000-4000-8000-000000000005",
          providerName: "Configured Provider",
          receivedAt: "2026-10-03T00:00:00.000Z",
          createdAt: "2026-10-03T00:00:00.000Z",
          expiresAt: "2026-10-03T00:05:00.000Z",
          providerExpiryProvided: false,
          quotation: {
            providerIdentifier: "00000000-0000-4000-8000-000000000004",
            deliveryFeeMinor: 500,
            currency: "USD",
            estimatedDeliveryDurationMinutes: null,
            estimatedDeliveryDate: null,
            serviceType: "STANDARD",
            expiry: {
              status: "EXPIRES_AT",
              expiresAt: "2026-10-03T00:05:00.000Z",
            },
            simulated: true,
            metadata: { scenario: "TEST" },
          },
        },
      ],
      unavailableProviders: [],
    });

    const result = await service.getDeliveryQuotations(
      "authenticated-user-id",
      "address-id",
    );

    expect(logistics.getDeliveryQuotations).toHaveBeenCalledTimes(1);
    const [quotationRequest, quotationContext] =
      logistics.getDeliveryQuotations.mock.calls[0];
    expect(quotationRequest).toMatchObject({
      origin: {
        addressLine1: "1 Seller Street",
        city: "Lagos",
        countryCode: "NG",
      },
      destination: {
        addressLine1: "1 Test Street",
        city: "Lagos",
        countryCode: "NG",
      },
      packages: [{ quantity: 2 }],
      currency: "USD",
      requirements: {},
    });
    expect(quotationContext).toEqual({
      customerId: "authenticated-user-id",
      sellerId: checkoutSellerId,
      sellerLocationId: checkoutLocationId,
    });
    expect(result.shipments).toHaveLength(1);
    expect(result.shipments[0]).toMatchObject({
      sellerId: checkoutSellerId,
      status: "QUOTED",
      quotations: [
        {
          quotationId: checkoutQuoteId,
          deliveryFeeMinor: 500,
          currency: "USD",
          simulated: true,
        },
      ],
    });
  });

  it("stores the selected delivery address as an order snapshot", async () => {
    configureCheckoutMocks();
    const result = await service.checkout(
      "authenticated-user-id",
      "address-id",
      [{ sellerId: checkoutSellerId, quotationId: checkoutQuoteId }],
    );

    const updateCall = client.query.mock.calls.find(([sql]) =>
      sql.includes("delivery_address_snapshot"),
    );
    expect(updateCall?.[1]?.[0]).toBe("address-id");
    expect(JSON.parse(String(updateCall?.[1]?.[1]))).toEqual({
      recipientName: "Test Customer",
      recipientPhone: "+2348000000000",
      addressLine1: "1 Test Street",
      addressLine2: "Flat 4",
      city: "Lagos",
      stateProvince: "Lagos",
      postalCode: "100001",
      countryCode: "NG",
      latitude: null,
      longitude: null,
    });
    expect(orders.createPendingPaymentOrder).toHaveBeenCalledWith(
      client,
      "authenticated-user-id",
      [{
        productId: "product-id",
        variantId: undefined,
        quantity: 2,
        productAttributeSelections: [],
        productAttributeSelectionsSignature: undefined,
      }],
      500,
    );
    expect(quotations.consumeQuotationWithinTransaction).toHaveBeenCalledWith(
      client,
      {
        quotationId: checkoutQuoteId,
        customerId: "authenticated-user-id",
        orderId: "pending-order-id",
      },
    );
    expect(result).toMatchObject({
      subtotalMinor: 2500,
      deliveryFeeMinor: 500,
      totalMinor: 3000,
    });
  });

  it("converts only the authenticated user cart to a backend-priced pending order", async () => {
    configureCheckoutMocks();
    const result = await service.checkout(
      "authenticated-user-id",
      "address-id",
      [{ sellerId: checkoutSellerId, quotationId: checkoutQuoteId }],
    );

    expect(orders.createPendingPaymentOrder).toHaveBeenCalledWith(
      client,
      "authenticated-user-id",
      [{
        productId: product.id,
        variantId: undefined,
        quantity: 2,
        productAttributeSelections: [],
        productAttributeSelectionsSignature: undefined,
      }],
      500,
    );
    expect(result).toMatchObject({
      id: "pending-order-id",
      status: "PENDING_PAYMENT",
      subtotalMinor: 2500,
      deliveryFeeMinor: 500,
      totalMinor: 3000,
      currency: "USD",
      payment: { status: "NOT_INITIATED" },
    });
    expect(client.query.mock.calls[0]?.[1]).toEqual(["authenticated-user-id"]);
    expect(quotations.getCheckoutQuotation).toHaveBeenCalledWith(
      client,
      expect.objectContaining({
        customerId: "authenticated-user-id",
        sellerId: checkoutSellerId,
        sellerLocationId: checkoutLocationId,
        packages: [{ quantity: 2 }],
        currency: "USD",
      }),
    );
  });

  it("returns the existing pending order on repeated checkout without reserving again", async () => {
    client.query.mockImplementation((sql: string) => {
      if (
        sql.includes("FROM marketplace_carts") &&
        sql.includes("FOR UPDATE")
      ) {
        return Promise.resolve({
          rows: [
            {
              id: "owned-cart-id",
              pending_order_id: "pending-order-id",
            },
          ],
        });
      }

      if (sql.includes("FROM marketplace_customer_addresses")) {
        return Promise.resolve({
          rows: [
            {
              id: "address-id",
              recipient_name: "Test Customer",
              recipient_phone: "+2348000000000",
              address_line1: "1 Test Street",
              address_line2: null,
              city: "Lagos",
              state_province: "Lagos",
              postal_code: null,
              country_code: "NG",
              latitude: null,
              longitude: null,
            },
          ],
        });
      }

      if (
        sql.includes("FROM marketplace_orders") &&
        sql.includes("customer_address_id")
      ) {
        return Promise.resolve({
          rows: [
            {
              customer_address_id: "address-id",
              status: "PENDING_PAYMENT",
            },
          ],
        });
      }

      if (sql.includes('item.product_id AS "productId"')) {
        return Promise.resolve({
          rows: [
            {
              productId: "product-id",
              sellerId: checkoutSellerId,
              variantId: null,
              quantity: 2,
            },
          ],
        });
      }

      if (
        sql.includes("FROM marketplace_carts") &&
        !sql.includes("FOR UPDATE")
      ) {
        return Promise.resolve({
          rows: [
            {
              ...cart,
              pending_order_id: "pending-order-id",
            },
          ],
        });
      }

      if (sql.includes("FROM marketplace_cart_items item")) {
        return Promise.resolve({
          rows: [
            {
              id: "cart-line-id",
              product_id: "product-id",
              seller_id: checkoutSellerId,
              product_name: "Product",
              store_name: "Seller",
              product_image_url: null,
              variant_id: null,
              quantity: 2,
              created_at: cart.created_at,
              updated_at: cart.updated_at,
              product_available: true,
              has_variants: false,
              variant_exists: false,
              variant_enabled: null,
              price_configured: true,
              available_quantity: 10,
              media_id: null,
            },
          ],
        });
      }

      if (sql.includes("AS order_item_count")) {
        return Promise.resolve({
          rows: [
            {
              order_item_count: "1",
              cart_item_count: "1",
              matching_item_count: "1",
              reservation_count: "1",
              payment_count: "0",
              delivery_selection_count: "0",
              delivery_selection_seller_count: "0",
              matching_delivery_selection_count: "0",
              selected_delivery_fee_minor: "0",
              stored_delivery_fee_minor: "0",
              invalid_reservation_count: "0",
              currency_count: "1",
              calculated_subtotal: "2500",
              stored_subtotal: "2500",
            },
          ],
        });
      }

      if (sql.includes("FROM marketplace_orders order_row")) {
        return Promise.resolve({
          rows: [
            {
              id: "pending-order-id",
              order_number: "1000001",
              status: "PENDING_PAYMENT",
              currency: "USD",
              delivery_fee_minor: "0",
              total_minor: "2500",
              payment_status: null,
            },
          ],
        });
      }

      return Promise.resolve({ rows: [], rowCount: 0 });
    });

    const result = await service.checkout(
      "authenticated-user-id",
      "address-id",
    );

    expect(orders.getPendingPaymentOrder).toHaveBeenCalledWith(
      client,
      "authenticated-user-id",
      "pending-order-id",
    );
    expect(orders.createPendingPaymentOrder).not.toHaveBeenCalled();
    expect(quotations.consumeQuotationWithinTransaction).not.toHaveBeenCalled();
    expect(client.query).toHaveBeenCalled();
    expect(result).toMatchObject({
      id: "pending-order-id",
      payment: { status: "NOT_INITIATED" },
    });
  });

  it("blocks cart edits while its pending order remains unpaid", async () => {
    client.query.mockResolvedValueOnce({
      rows: [
        {
          id: "owned-cart-id",
          pending_order_id: "pending-order-id",
        },
      ],
    });

    await expect(service.clearCart("authenticated-user-id")).rejects.toThrow(
      ConflictException,
    );
    expect(client.query).toHaveBeenCalledTimes(1);
  });

  it("keeps checkout behind the disabled marketplace feature guard", async () => {
    const isEnabled = jest.fn().mockResolvedValue(false);
    const guard = new FeatureGuard(
      { getAllAndOverride: () => "MARKETPLACE_ENABLED" } as never,
      { isEnabled } as never,
    );

    await expect(
      guard.canActivate({
        getHandler: () => undefined,
        getClass: () => MarketplaceCartController,
      } as never),
    ).rejects.toThrow();
    expect(isEnabled).toHaveBeenCalledWith("MARKETPLACE_ENABLED");
    expect(Reflect.getMetadata(FEATURE_KEY, MarketplaceCartController)).toBe(
      "MARKETPLACE_ENABLED",
    );
  });

  it("rejects prices whose integer line total exceeds safe integer range", async () => {
    mockSimpleAdd();
    prices.resolveSimpleProduct.mockResolvedValue({
      priceMinor: Number.MAX_SAFE_INTEGER,
      currency: "USD",
    });

    await expect(
      service.addItem("user-id", {
        productId: product.id,
        quantity: 2,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it("validates cart quantity DTO bounds", async () => {
    for (const quantity of [0, -1, 1.5, 2147483648]) {
      const dto = Object.assign(new UpdateMarketplaceCartItemDto(), {
        quantity,
      });
      expect(await validate(dto)).not.toHaveLength(0);
    }
  });
});
