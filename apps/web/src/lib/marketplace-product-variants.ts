export const VARIANT_COMBINATIONS_PAGE_SIZE = 50;

interface VariantDefiningAttribute {
  id: string;
  variant_defining: boolean;
}

export interface ProductVariantCombination {
  key: string;
  attributeValues: Array<{ attributeId: string; valueId: string }>;
}

interface VariantDimension {
  attributeId: string;
  valueIds: string[];
}

export function variantCombinationKey(
  attributeValues: Array<{ attributeId: string; valueId: string }>,
): string {
  return [...attributeValues]
    .sort((left, right) => left.attributeId.localeCompare(right.attributeId))
    .map(({ attributeId, valueId }) => `${attributeId}:${valueId}`)
    .join('|');
}

function getVariantDimensions(
  attributes: VariantDefiningAttribute[],
  selections: Record<string, string[]>,
): VariantDimension[] {
  return attributes
    .filter((attribute) => attribute.variant_defining)
    .map((attribute) => ({
      attributeId: attribute.id,
      valueIds: [...new Set(selections[attribute.id] ?? [])],
    }))
    .filter((dimension) => dimension.valueIds.length > 0);
}

function countCombinations(dimensions: VariantDimension[]): bigint {
  if (!dimensions.length) return 0n;

  return dimensions.reduce(
    (total, dimension) => total * BigInt(dimension.valueIds.length),
    1n,
  );
}

export function* iterateProductVariantCombinations(
  attributes: VariantDefiningAttribute[],
  selections: Record<string, string[]>,
): Generator<ProductVariantCombination> {
  const dimensions = getVariantDimensions(attributes, selections);
  if (!dimensions.length) return;

  function* walk(
    dimensionIndex: number,
    selected: Array<{ attributeId: string; valueId: string }>,
  ): Generator<ProductVariantCombination> {
    if (dimensionIndex === dimensions.length) {
      const attributeValues = [...selected];
      yield {
        key: variantCombinationKey(attributeValues),
        attributeValues,
      };
      return;
    }

    const dimension = dimensions[dimensionIndex];
    for (const valueId of dimension.valueIds) {
      yield* walk(dimensionIndex + 1, [
        ...selected,
        { attributeId: dimension.attributeId, valueId },
      ]);
    }
  }

  yield* walk(0, []);
}

export function generateProductVariantCombinations(
  attributes: VariantDefiningAttribute[],
  selections: Record<string, string[]>,
  pageIndex = 0,
  pageSize = VARIANT_COMBINATIONS_PAGE_SIZE,
): {
  combinations: ProductVariantCombination[];
  totalCount: bigint;
  pageCount: bigint;
  pageIndex: number;
  pageSize: number;
  startIndex: bigint;
} {
  if (!Number.isSafeInteger(pageIndex) || pageIndex < 0) {
    throw new Error('Variant page index must be a non-negative safe integer.');
  }
  if (!Number.isSafeInteger(pageSize) || pageSize < 1) {
    throw new Error('Variant page size must be a positive safe integer.');
  }

  const dimensions = getVariantDimensions(attributes, selections);
  const totalCount = countCombinations(dimensions);
  const size = BigInt(pageSize);
  const pageCount = totalCount === 0n
    ? 0n
    : (totalCount + size - 1n) / size;
  const startIndex = BigInt(pageIndex) * size;
  const combinations: ProductVariantCombination[] = [];

  if (startIndex < totalCount) {
    let currentIndex = 0n;
    for (const combination of iterateProductVariantCombinations(attributes, selections)) {
      if (currentIndex >= startIndex && combinations.length < pageSize) {
        combinations.push(combination);
      }
      currentIndex += 1n;
      if (combinations.length >= pageSize) break;
    }
  }

  return {
    combinations,
    totalCount,
    pageCount,
    pageIndex,
    pageSize,
    startIndex,
  };
}