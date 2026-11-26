export const MAX_PRODUCT_VARIANTS = 500;

interface VariantDefiningAttribute {
  id: string;
  variant_defining: boolean;
}

export interface ProductVariantCombination {
  key: string;
  attributeValues: Array<{ attributeId: string; valueId: string }>;
}

export function variantCombinationKey(
  attributeValues: Array<{ attributeId: string; valueId: string }>,
): string {
  return [...attributeValues]
    .sort((left, right) => left.attributeId.localeCompare(right.attributeId))
    .map(({ attributeId, valueId }) => `${attributeId}:${valueId}`)
    .join('|');
}

export function generateProductVariantCombinations(
  attributes: VariantDefiningAttribute[],
  selections: Record<string, string[]>,
): { combinations: ProductVariantCombination[]; exceedsLimit: boolean } {
  const dimensions = attributes
    .filter((attribute) => attribute.variant_defining)
    .map((attribute) => ({
      attributeId: attribute.id,
      valueIds: [...new Set(selections[attribute.id] ?? [])],
    }))
    .filter((dimension) => dimension.valueIds.length > 0);

  if (!dimensions.length) {
    return { combinations: [], exceedsLimit: false };
  }

  let combinations: Array<Array<{ attributeId: string; valueId: string }>> = [[]];
  for (const dimension of dimensions) {
    if (
      combinations.length * dimension.valueIds.length >
      MAX_PRODUCT_VARIANTS
    ) {
      return { combinations: [], exceedsLimit: true };
    }
    combinations = combinations.flatMap((combination) =>
      dimension.valueIds.map((valueId) => [
        ...combination,
        { attributeId: dimension.attributeId, valueId },
      ]),
    );
  }

  return {
    combinations: combinations.map((attributeValues) => ({
      key: variantCombinationKey(attributeValues),
      attributeValues,
    })),
    exceedsLimit: false,
  };
}
