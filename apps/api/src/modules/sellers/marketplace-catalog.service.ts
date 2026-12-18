import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { CurrencyCode } from '@nigeria-vtu-platform/shared';
import { DatabaseService } from '../../infrastructure/database/database.service';
import { MarketplaceProductAttributeService } from './marketplace-product-attribute.service';

interface MarketplaceCatalogProductRow {
  id: string;
  category_id: string;
  category_name: string;
  seller_name: string;
  name: string;
  description: string;
  image_url: string | null;
  price_minor: string | number | null;
  currency: CurrencyCode | null;
  has_variants: boolean;
}

interface MarketplaceCatalogVariantRow {
  id: string;
  sku: string;
  price_minor: string | number;
  currency: CurrencyCode;
  available_quantity: string | number;
  image_media_id: string | null;
  attribute_id: string | null;
  attribute_code: string | null;
  attribute_name: string | null;
  value_id: string | null;
  value_code: string | null;
  value: string | null;
}

export interface MarketplaceCatalogProduct {
  id: string;
  categoryId: string;
  categoryName: string;
  sellerName: string;
  name: string;
  description: string;
  imageUrl: string | null;
  hasVariants: boolean;
  priceMinor: number | null;
  currency: CurrencyCode | null;
}

export interface MarketplaceCatalogVariant {
  id: string;
  sku: string;
  priceMinor: number;
  currency: CurrencyCode;
  availableQuantity: number;
  imageUrl: string | null;
  attributeValues: Array<{
    attributeId: string;
    attributeCode: string;
    attributeName: string;
    valueId: string;
    valueCode: string;
    value: string;
  }>;
}

@Injectable()
export class MarketplaceCatalogService {
  constructor(
    private readonly database: DatabaseService,
    private readonly productAttributes: MarketplaceProductAttributeService,
  ) {}

  async listProducts(categoryId?: string): Promise<MarketplaceCatalogProduct[]> {
    const categoryIds =
      categoryId === undefined
        ? undefined
        : await this.getEnabledCategoryScope(categoryId);
    const categoryFilter =
      categoryIds === undefined
        ? ''
        : 'AND product.category_id = ANY($1::uuid[])';
    const result = await this.database.query<MarketplaceCatalogProductRow>(
      `SELECT product.id, product.category_id, category.name AS category_name,
              seller.store_name AS seller_name, product.name,
              product.description, COALESCE(
                 NULLIF(product.image_url, ''),
                 (
                   SELECT '/api/v1/marketplace/products/' || product.id::text ||
                          '/media/' || media.id::text
                   FROM marketplace_product_media media
                   WHERE media.product_id = product.id
                     AND media.media_type = 'IMAGE'
                   ORDER BY media.display_order ASC, media.created_at ASC, media.id ASC
                   LIMIT 1
                 )
               ) AS image_url, product.price_minor::text AS price_minor,
              product.currency,
              EXISTS (
                SELECT 1
                FROM marketplace_product_variants variant
                WHERE variant.product_id = product.id
              ) AS has_variants
       FROM marketplace_products product
       JOIN marketplace_product_categories category
         ON category.id = product.category_id
       JOIN marketplace_sellers seller ON seller.id = product.seller_id
       WHERE product.status = 'LIVE'
         AND product.enabled = true
         AND category.enabled = true
         AND seller.onboarding_status = 'APPROVED'
         AND seller.kyc_status = 'VERIFIED'
         AND seller.risk_status IN ('NORMAL', 'WATCH')
         ${categoryFilter}
       ORDER BY product.created_at DESC, product.id`,
      categoryIds === undefined ? [] : [categoryIds],
    );

    return result.rows.map((row) => this.mapProduct(row));
  }

  private async getEnabledCategoryScope(categoryId: string): Promise<string[]> {
    const result = await this.database.query<{ id: string }>(
      `WITH RECURSIVE category_path(id, parent_id, enabled) AS (
         SELECT id, parent_id, enabled
         FROM marketplace_product_categories
         WHERE id = $1

         UNION

         SELECT parent.id, parent.parent_id, parent.enabled
         FROM marketplace_product_categories parent
         JOIN category_path child ON parent.id = child.parent_id
       ),
       path_status AS (
         SELECT COALESCE(bool_and(enabled), false) AS all_enabled
         FROM category_path
       ),
       category_scope(id, parent_id, enabled) AS (
         SELECT category.id, category.parent_id, category.enabled
         FROM marketplace_product_categories category
         CROSS JOIN path_status
         WHERE category.id = $1 AND path_status.all_enabled

         UNION

         SELECT child.id, child.parent_id, child.enabled
         FROM marketplace_product_categories child
         JOIN category_scope parent ON child.parent_id = parent.id
         WHERE child.enabled = true
       )
       SELECT id FROM category_scope ORDER BY id`,
      [categoryId],
    );

    if (!result.rows.length) {
      throw new NotFoundException('Marketplace category not found');
    }

    return result.rows.map((row) => row.id);
  }

  async getStorefront(slug: string) {
    const sellerResult = await this.database.query<{
      id: string;
      business_name: string;
      store_name: string;
      store_slug: string;
    }>(
      `SELECT id, business_name, store_name, store_slug
       FROM marketplace_sellers
       WHERE store_slug = $1
         AND onboarding_status = 'APPROVED'
         AND kyc_status = 'VERIFIED'
         AND risk_status IN ('NORMAL', 'WATCH')
       LIMIT 1`,
      [slug.trim().toLowerCase()],
    );

    const seller = sellerResult.rows[0];
    if (!seller) {
      throw new NotFoundException('Store not found');
    }

    const productsResult = await this.database.query<MarketplaceCatalogProductRow>(
      `SELECT product.id, product.category_id, category.name AS category_name,
              seller.store_name AS seller_name, product.name,
              product.description, COALESCE(
                 NULLIF(product.image_url, ''),
                 (
                   SELECT '/api/v1/marketplace/products/' || product.id::text ||
                          '/media/' || media.id::text
                   FROM marketplace_product_media media
                   WHERE media.product_id = product.id
                     AND media.media_type = 'IMAGE'
                   ORDER BY media.display_order ASC, media.created_at ASC, media.id ASC
                   LIMIT 1
                 )
               ) AS image_url,
              product.price_minor::text AS price_minor, product.currency,
              EXISTS (
                SELECT 1
                FROM marketplace_product_variants variant
                WHERE variant.product_id = product.id
                  AND variant.enabled = true
              ) AS has_variants
       FROM marketplace_products product
       JOIN marketplace_product_categories category
         ON category.id = product.category_id
       JOIN marketplace_sellers seller ON seller.id = product.seller_id
       WHERE seller.id = $1
         AND product.status = 'LIVE'
         AND product.enabled = true
         AND category.enabled = true
         AND seller.onboarding_status = 'APPROVED'
         AND seller.kyc_status = 'VERIFIED'
         AND seller.risk_status IN ('NORMAL', 'WATCH')
       ORDER BY product.created_at DESC, product.id`,
      [seller.id],
    );

    return {
      store: {
        id: seller.id,
        businessName: seller.business_name,
        name: seller.store_name,
        slug: seller.store_slug,
      },
      products: productsResult.rows.map((row) => this.mapProduct(row)),
    };
  }

  async getProduct(productId: string) {
    const result = await this.database.query<MarketplaceCatalogProductRow>(
      `SELECT product.id, product.category_id, category.name AS category_name,
              seller.store_name AS seller_name, product.name,
              product.description, COALESCE(
                 NULLIF(product.image_url, ''),
                 (
                   SELECT '/api/v1/marketplace/products/' || product.id::text ||
                          '/media/' || media.id::text
                   FROM marketplace_product_media media
                   WHERE media.product_id = product.id
                     AND media.media_type = 'IMAGE'
                   ORDER BY media.display_order ASC, media.created_at ASC, media.id ASC
                   LIMIT 1
                 )
               ) AS image_url, product.price_minor::text AS price_minor,
              product.currency,
              EXISTS (
                SELECT 1
                FROM marketplace_product_variants variant
                WHERE variant.product_id = product.id
              ) AS has_variants
       FROM marketplace_products product
       JOIN marketplace_product_categories category
         ON category.id = product.category_id
       JOIN marketplace_sellers seller ON seller.id = product.seller_id
       WHERE product.id = $1
         AND product.status = 'LIVE'
         AND product.enabled = true
         AND category.enabled = true
         AND seller.onboarding_status = 'APPROVED'
         AND seller.kyc_status = 'VERIFIED'
         AND seller.risk_status IN ('NORMAL', 'WATCH')`,
      [productId],
    );
    const product = result.rows[0];
    if (!product) {
      throw new NotFoundException('Marketplace product not found');
    }

    const mappedProduct = this.mapProduct(product);
    const variants = product.has_variants
      ? await this.listAvailableVariants(productId)
      : [];
    const attributes =
      await this.productAttributes.getPublicAssignments(productId);

    return { ...mappedProduct, variants, attributes };
  }

  private async listAvailableVariants(
    productId: string,
  ): Promise<MarketplaceCatalogVariant[]> {
    const result = await this.database.query<MarketplaceCatalogVariantRow>(
      `SELECT variant.id, variant.sku,
              variant.price_minor::text AS price_minor, variant.currency,
              COALESCE(inventory.on_hand_quantity, 0)
                - COALESCE(inventory.reserved_quantity, 0) AS available_quantity,
              media.id AS image_media_id,
              attribute.id AS attribute_id, attribute.code AS attribute_code,
              attribute.name AS attribute_name,
              attribute_value.id AS value_id,
              attribute_value.code AS value_code,
              attribute_value.value
       FROM marketplace_product_variants variant
       LEFT JOIN marketplace_product_variant_attribute_values selected
         ON selected.variant_id = variant.id
        AND selected.product_id = variant.product_id
       LEFT JOIN marketplace_product_attributes attribute
         ON attribute.id = selected.attribute_id
       LEFT JOIN marketplace_product_inventory inventory
         ON inventory.product_id = variant.product_id
        AND inventory.variant_id = variant.id
       LEFT JOIN marketplace_product_media media
         ON media.id = variant.image_media_id
        AND media.product_id = variant.product_id
        AND media.media_type = 'IMAGE'
       LEFT JOIN marketplace_product_attribute_values attribute_value
         ON attribute_value.id = selected.attribute_value_id
        AND attribute_value.attribute_id = selected.attribute_id
       WHERE variant.product_id = $1 AND variant.enabled = true
       ORDER BY variant.created_at, variant.id,
                attribute.sort_order NULLS LAST, attribute.id`,
      [productId],
    );

    const variants = new Map<string, MarketplaceCatalogVariant>();
    for (const row of result.rows) {
      let variant = variants.get(row.id);
      if (!variant) {
        variant = {
          id: row.id,
          sku: row.sku,
          priceMinor: this.toSafeMinor(row.price_minor),
          currency: row.currency,
          availableQuantity: this.toSafeQuantity(row.available_quantity),
          imageUrl: row.image_media_id
            ? `/api/v1/marketplace/products/${productId}/media/${row.image_media_id}`
            : null,
          attributeValues: [],
        };
        variants.set(row.id, variant);
      }
      if (
        row.attribute_id &&
        row.attribute_code &&
        row.attribute_name &&
        row.value_id &&
        row.value_code &&
        row.value
      ) {
        variant.attributeValues.push({
          attributeId: row.attribute_id,
          attributeCode: row.attribute_code,
          attributeName: row.attribute_name,
          valueId: row.value_id,
          valueCode: row.value_code,
          value: row.value,
        });
      }
    }
    return [...variants.values()];
  }

  private mapProduct(
    row: MarketplaceCatalogProductRow,
  ): MarketplaceCatalogProduct {
    return {
      id: row.id,
      categoryId: row.category_id,
      categoryName: row.category_name,
      sellerName: row.seller_name,
      name: row.name,
      description: row.description,
      imageUrl: row.image_url,
      hasVariants: row.has_variants,
      priceMinor:
        row.price_minor === null ? null : this.toSafeMinor(row.price_minor),
      currency: row.currency,
    };
  }

  private toSafeMinor(value: string | number): number {
    const amount = typeof value === 'number' ? value : Number(value);
    if (!Number.isSafeInteger(amount) || amount < 0) {
      throw new ConflictException(
        'Marketplace product pricing is not available',
      );
    }
    return amount;
  }

  private toSafeQuantity(value: string | number): number {
    const quantity = typeof value === 'number' ? value : Number(value);
    if (!Number.isSafeInteger(quantity) || quantity < 0) {
      throw new ConflictException(
        'Marketplace variant inventory is not available',
      );
    }
    return quantity;
  }
}
