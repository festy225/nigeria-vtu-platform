export const MARKETPLACE_PRODUCT_ATTRIBUTE_TYPES = [
  'SELECT',
  'MULTI_SELECT',
  'TEXT',
  'NUMBER',
  'BOOLEAN',
] as const;

export type MarketplaceProductAttributeType =
  (typeof MARKETPLACE_PRODUCT_ATTRIBUTE_TYPES)[number];
