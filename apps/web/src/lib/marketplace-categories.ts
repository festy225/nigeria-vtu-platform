import type { MarketplaceProductCategory } from "@/lib/api";

export type FlattenedMarketplaceCategory = {
  category: MarketplaceProductCategory;
  depth: number;
};

function sortMarketplaceCategories(
  categories: MarketplaceProductCategory[],
): MarketplaceProductCategory[] {
  return [...categories].sort(
    (a, b) =>
      (a.sort_order ?? 0) - (b.sort_order ?? 0) ||
      a.name.localeCompare(b.name),
  );
}

export function getMarketplaceCategoryChildren(
  categories: MarketplaceProductCategory[],
  parentId: string | null,
): MarketplaceProductCategory[] {
  return sortMarketplaceCategories(
    categories.filter((category) => (category.parent_id ?? null) === parentId),
  );
}

export function getMarketplaceCategoryPath(
  categories: MarketplaceProductCategory[],
  categoryId: string,
): MarketplaceProductCategory[] | null {
  const categoriesById = new Map(categories.map((category) => [category.id, category]));
  const path: MarketplaceProductCategory[] = [];
  const visited = new Set<string>();
  let category = categoriesById.get(categoryId);

  while (category) {
    if (visited.has(category.id) || category.enabled === false) return null;
    visited.add(category.id);
    path.push(category);

    if (category.parent_id === null) return path.reverse();
    category = categoriesById.get(category.parent_id);
  }

  return null;
}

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

  const result: FlattenedMarketplaceCategory[] = [];
  const visited = new Set<string>();

  function visit(parentId: string | null, depth: number) {
    for (const category of sortMarketplaceCategories(byParent.get(parentId) ?? [])) {
      if (visited.has(category.id)) continue;
      visited.add(category.id);
      result.push({ category, depth });
      visit(category.id, depth + 1);
    }
  }

  visit(null, 0);

  // Keep orphaned or cyclic records visible to administrators instead of hiding them.
  for (const category of sortMarketplaceCategories(categories)) {
    if (!visited.has(category.id)) {
      visited.add(category.id);
      result.push({ category, depth: 0 });
      visit(category.id, 1);
    }
  }

  return result;
}