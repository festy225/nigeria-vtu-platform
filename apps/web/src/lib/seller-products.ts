import type { SellerProduct } from './api';

export type SellerProductFilters = {
  query: string;
  categoryId: string;
  status: string;
};

export function filterSellerProducts(
  products: SellerProduct[],
  filters: SellerProductFilters,
) {
  const query = filters.query.trim().toLocaleLowerCase();
  return products.filter((product) => {
    const matchesQuery =
      !query ||
      [product.name, product.description, product.category_name ?? '']
        .some((value) => value.toLocaleLowerCase().includes(query));
    const matchesCategory =
      !filters.categoryId || product.category_id === filters.categoryId;
    const matchesStatus =
      !filters.status || product.status === filters.status;
    return matchesQuery && matchesCategory && matchesStatus;
  });
}

export function priceInputToMinorUnits(input: string): number | null {
  if (!input.trim()) return null;
  const amount = Number(input);
  if (!Number.isFinite(amount) || amount < 0) return null;
  const minorUnits = Math.round(amount * 100);
  return Number.isSafeInteger(minorUnits) ? minorUnits : null;
}
