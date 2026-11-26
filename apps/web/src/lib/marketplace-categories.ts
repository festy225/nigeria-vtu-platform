import type { MarketplaceProductCategory } from "@/lib/api";

export type FlattenedMarketplaceCategory = {
  category: MarketplaceProductCategory;
  depth: number;
};

export function flattenMarketplaceCategories(
  categories: MarketplaceProductCategory[],
): FlattenedMarketplaceCategory[] {
  const byParent = new Map<string | null, MarketplaceProductCategory[]>();

  for (const category of categories) {
    const parentId = category.parent_id ?? null;
    const siblings = byParent.get(parentId) ?? [];
    siblings.push(category);
    byParent.set(parentId, siblings);
  }

  const sort = (items: MarketplaceProductCategory[]) =>
    [...items].sort(
      (a, b) =>
        (a.sort_order ?? 0) - (b.sort_order ?? 0) ||
        a.name.localeCompare(b.name),
    );

  const result: FlattenedMarketplaceCategory[] = [];
  const visited = new Set<string>();

  function visit(parentId: string | null, depth: number) {
    for (const category of sort(byParent.get(parentId) ?? [])) {
      if (visited.has(category.id)) continue;
      visited.add(category.id);
      result.push({ category, depth });
      visit(category.id, depth + 1);
    }
  }

  visit(null, 0);

  // Keep orphaned or cyclic records visible to administrators instead of hiding them.
  for (const category of sort(categories)) {
    if (!visited.has(category.id)) {
      visited.add(category.id);
      result.push({ category, depth: 0 });
      visit(category.id, 1);
    }
  }

  return result;
}