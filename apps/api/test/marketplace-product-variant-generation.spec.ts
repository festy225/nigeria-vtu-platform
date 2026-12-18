import { generateProductVariantCombinations } from '../../web/src/lib/marketplace-product-variants';

describe('generateProductVariantCombinations', () => {
  it('combines only variant-defining values and removes duplicates', () => {
    const result = generateProductVariantCombinations(
      [
        { id: 'size', variant_defining: true },
        { id: 'colour', variant_defining: true },
        { id: 'material', variant_defining: false },
        { id: 'brand', variant_defining: false },
      ],
      {
        size: ['size-8', 'size-9', 'size-8'],
        colour: ['navy', 'cream'],
        material: ['cotton'],
        brand: ['seller-entered'],
      },
    );

    expect(result.totalCount).toBe(4n);
    expect(result.pageCount).toBe(1n);
    expect(result.pageIndex).toBe(0);
    expect(result.pageSize).toBe(50);
    expect(result.startIndex).toBe(0n);
    expect(result.combinations).toHaveLength(4);
    expect(new Set(result.combinations.map(({ key }) => key)).size).toBe(4);
    expect(result.combinations.map(({ attributeValues }) => attributeValues)).toEqual([
      [
        { attributeId: 'size', valueId: 'size-8' },
        { attributeId: 'colour', valueId: 'navy' },
      ],
      [
        { attributeId: 'size', valueId: 'size-8' },
        { attributeId: 'colour', valueId: 'cream' },
      ],
      [
        { attributeId: 'size', valueId: 'size-9' },
        { attributeId: 'colour', valueId: 'navy' },
      ],
      [
        { attributeId: 'size', valueId: 'size-9' },
        { attributeId: 'colour', valueId: 'cream' },
      ],
    ]);
  });
});
