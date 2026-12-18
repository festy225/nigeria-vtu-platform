'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/components/providers/auth-provider';
import {
  API_BASE_URL,
  ApiError,
  api,
  type MarketplaceCart,
  type MarketplaceCartItem,
  type MarketplaceCustomerAddress,
  type MarketplaceDeliveryQuotationResponse,
  type MarketplaceProduct,
  type MarketplaceProductDetail,
} from '@/lib/api';

const pageClass =
  'min-h-screen bg-white text-[#334155] [font-family:var(--font-sora),Arial,sans-serif]';
const panelClass = 'rounded-xl border border-[#E8EEF6] bg-white p-5 text-[#334155] shadow-sm';
const actionClass =
  'inline-flex min-h-11 items-center justify-center rounded-xl bg-[#00D4A3] px-5 py-2.5 text-sm font-bold text-[#08205B] transition hover:bg-[#63f0cf] disabled:cursor-not-allowed disabled:opacity-50';

function resolveMarketplaceImageUrl(imageUrl: string | null | undefined): string | undefined {
  if (!imageUrl) return undefined;

  try {
    const apiUrl = new URL(API_BASE_URL);
    const resolvedUrl = new URL(imageUrl, apiUrl);
    const apiPath = apiUrl.pathname.replace(/\/+$/, '');

    if (
      resolvedUrl.origin === apiUrl.origin &&
      (resolvedUrl.pathname === apiPath || resolvedUrl.pathname.startsWith(`${apiPath}/`))
    ) {
      return `${resolvedUrl.pathname}${resolvedUrl.search}${resolvedUrl.hash}`;
    }

    return resolvedUrl.toString();
  } catch {
    return undefined;
  }
}

function MarketplaceProductImage({
  imageUrl,
  alt,
  className,
  loading = 'eager',
}: {
  imageUrl: string | null | undefined;
  alt: string;
  className: string;
  loading?: 'eager' | 'lazy';
}) {
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
  const resolvedImageUrl = resolveMarketplaceImageUrl(imageUrl);
  const imageUnavailable = !resolvedImageUrl || failedImageUrl === resolvedImageUrl;

  return imageUnavailable ? (
    <div
      role="img"
      aria-label={`${alt} image unavailable`}
      className="absolute inset-0 grid place-items-center bg-[#F5F7FB] px-4 text-center text-sm text-[#64748B]"
    >
      Image unavailable
    </div>
  ) : (
    <img
      src={resolvedImageUrl}
      alt={alt}
      loading={loading}
      className={className}
      onError={() => setFailedImageUrl(resolvedImageUrl)}
    />
  );
}
const mutedActionClass =
  'inline-flex min-h-10 items-center justify-center rounded-lg border border-[#CBD5E1] px-4 py-2 text-sm font-semibold text-[#08205B] transition hover:border-[#00D4A3] hover:text-[#08205B] disabled:cursor-not-allowed disabled:opacity-50';

function formatMoney(minor: number, currency: string): string {
  const formatter = new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency,
  });
  const digits = formatter.resolvedOptions().maximumFractionDigits;
  if (digits === undefined) {
    throw new Error('Currency precision could not be determined.');
  }
  const amount = BigInt(minor);
  const scale = 10n ** BigInt(digits);
  const wholeParts = formatter.formatToParts(amount / scale);
  const fraction = (amount % scale).toString().padStart(digits, '0');
  return wholeParts
    .map((part) => (part.type === 'fraction' ? fraction : part.value))
    .join('');
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 503) {
    return 'The marketplace is currently unavailable.';
  }
  if (error instanceof ApiError) return error.message;
  return 'Something went wrong. Please try again.';
}

function PageFrame({ children }: { children: React.ReactNode }) {
  return (
    <main className={pageClass}>
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#08205B] text-white shadow-md">
        <div className="mx-auto flex min-h-[62px] max-w-[1500px] items-center gap-5 px-4 sm:px-6 lg:px-8">
          <Link
            href="/marketplace"
            className="flex shrink-0 items-center gap-2"
            aria-label="CHIMZO marketplace home"
          >
            <span className="grid h-8 w-8 place-items-center rounded-full bg-[#00D4A3] text-lg font-black text-[#08205B]">
              C
            </span>
            <span className="text-lg font-extrabold tracking-tight text-white">CHIMZO</span>
          </Link>

          <nav className="hidden items-center gap-4 text-xs font-semibold text-white/90 lg:flex" aria-label="Main navigation">
            <Link href="/marketplace" className="transition hover:text-[#00D4A3]">Marketplace</Link>
            <Link href="/marketplace" className="transition hover:text-[#00D4A3]">Services</Link>
            <Link href="/marketplace" className="transition hover:text-[#00D4A3]">VTU</Link>
            <Link href="/marketplace#categories" className="transition hover:text-[#00D4A3]">Categories</Link>
          </nav>

          <form action="/marketplace" method="get" className="ml-auto hidden min-w-0 max-w-xl flex-1 sm:flex">
            <label htmlFor="chimzo-marketplace-search" className="sr-only">Search products</label>
            <input
              id="chimzo-marketplace-search"
              name="q"
              type="search"
              placeholder="Search for products, brands and more..."
              className="min-h-9 w-full rounded-l-md border-0 bg-white px-3 text-xs text-[#08205B] outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-[#00D4A3]"
            />
            <button type="submit" aria-label="Search" className="rounded-r-md bg-white px-3 text-[#08205B] hover:bg-slate-100">
              Search
            </button>
          </form>

          <div className="ml-auto flex shrink-0 items-center gap-3 text-xs font-semibold sm:ml-0 sm:gap-4">
            <Link href="/marketplace/cart" aria-label="Shopping cart" className="text-base transition hover:text-[#00D4A3]">
              Cart
            </Link>
            <Link href="/login" className="whitespace-nowrap transition hover:text-[#00D4A3]">
              Login / Register
            </Link>
          </div>
        </div>

        <div className="px-4 pb-3 sm:hidden">
          <form action="/marketplace" method="get" className="flex">
            <label htmlFor="chimzo-marketplace-search-mobile" className="sr-only">Search products</label>
            <input
              id="chimzo-marketplace-search-mobile"
              name="q"
              type="search"
              placeholder="Search products and brands..."
              className="min-h-9 w-full rounded-l-md bg-white px-3 text-xs text-[#08205B] outline-none placeholder:text-slate-400"
            />
            <button type="submit" className="rounded-r-md bg-white px-3 text-xs font-semibold text-[#08205B]">
              Search
            </button>
          </form>
        </div>
      </header>

      <div className="mx-auto max-w-[1500px] px-4 py-7 sm:px-6 sm:py-9 lg:px-8">
        {children}
      </div>
    </main>
  );
}
function ErrorPanel({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div role="alert" className={`${panelClass} border-amber-300/30`}>
      <p className="text-lg font-bold text-[#08205B]">{message}</p>
      {retry && <button type="button" onClick={retry} className={`${mutedActionClass} mt-5`}>Try again</button>}
    </div>
  );
}

export function MarketplaceCatalog() {
  const [products, setProducts] = useState<MarketplaceProduct[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setProducts(await api.marketplaceProducts());
    } catch (loadError) {
      setError(errorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  return (
    <PageFrame>
      <section className="relative mb-8 overflow-hidden rounded-2xl bg-[#08205B] px-6 py-10 text-white sm:px-10 sm:py-14 lg:px-14">
        <div className="pointer-events-none absolute -right-12 -top-16 h-56 w-56 rounded-full bg-[#00D4A3]/20 blur-3xl" />
        <div className="relative max-w-2xl">
          <p className="mb-3 text-xs font-bold uppercase tracking-[0.2em] text-[#00D4A3]">Welcome to CHIMZO</p>
          <h1 className="text-3xl font-extrabold leading-tight sm:text-4xl lg:text-5xl">Discover products made for you.</h1>
          <p className="mt-4 max-w-xl text-sm leading-6 text-white/80 sm:text-base">Explore marketplace listings, compare available options and find products from sellers in one convenient place.</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <a href="#products" className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[#00D4A3] px-5 py-3 text-sm font-bold text-[#08205B] transition hover:bg-white">Shop products <span className="ml-2" aria-hidden="true">→</span></a>
            <a href="/dashboard/business/seller" className="inline-flex min-h-11 items-center justify-center rounded-lg border border-white/50 px-5 py-3 text-sm font-bold text-white transition hover:bg-white/10">Sell on CHIMZO</a>
          </div>
        </div>
      </section>
      <section aria-labelledby="categories-heading" className="mb-10">
        <div className="mb-4 flex items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#087F70]">Browse the store</p>
            <h2 id="categories-heading" className="mt-1 text-xl font-extrabold text-[#08205B] sm:text-2xl">Shop by category</h2>
          </div>
          <a href="#products" className="text-sm font-bold text-[#087F70] hover:text-[#08205B]">View products →</a>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <a href="#products" className="group rounded-xl border border-[#E8EEF6] bg-white p-4 transition hover:border-[#00D4A3] hover:shadow-sm sm:p-5">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#E8F8F4] text-xl" aria-hidden="true">E</span>
            <span className="mt-3 block text-sm font-bold text-[#08205B]">Electronics</span>
            <span className="mt-1 block text-xs text-[#64748B]">Explore listings</span>
          </a>
          <a href="#products" className="group rounded-xl border border-[#E8EEF6] bg-white p-4 transition hover:border-[#00D4A3] hover:shadow-sm sm:p-5">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#EAF1FF] text-xl" aria-hidden="true">F</span>
            <span className="mt-3 block text-sm font-bold text-[#08205B]">Fashion</span>
            <span className="mt-1 block text-xs text-[#64748B]">Explore listings</span>
          </a>
          <a href="#products" className="group rounded-xl border border-[#E8EEF6] bg-white p-4 transition hover:border-[#00D4A3] hover:shadow-sm sm:p-5">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#FFF3E8] text-xl" aria-hidden="true">H</span>
            <span className="mt-3 block text-sm font-bold text-[#08205B]">Home & living</span>
            <span className="mt-1 block text-xs text-[#64748B]">Explore listings</span>
          </a>
          <a href="#products" className="group rounded-xl border border-[#E8EEF6] bg-white p-4 transition hover:border-[#00D4A3] hover:shadow-sm sm:p-5">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#F3EDFF] text-xl" aria-hidden="true">+</span>
            <span className="mt-3 block text-sm font-bold text-[#08205B]">More to explore</span>
            <span className="mt-1 block text-xs text-[#64748B]">Browse all listings</span>
          </a>
        </div>
      </section>

      <section aria-label="CHIMZO marketplace promotion" className="mb-10 flex flex-col justify-between gap-5 rounded-2xl border border-[#D8F3EC] bg-[#F0FBF8] p-6 sm:flex-row sm:items-center sm:p-8">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#087F70]">Your marketplace, all in one place</p>
          <h2 className="mt-2 text-xl font-extrabold text-[#08205B] sm:text-2xl">Find something you’ll love.</h2>
          <p className="mt-2 text-sm leading-6 text-[#475569]">Browse available listings and open a product to see its details, pricing and options.</p>
        </div>
        <a href="#products" className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg bg-[#08205B] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#12377E]">Explore listings →</a>
      </section>

      <section aria-labelledby="featured-products-heading" className="mb-5">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#087F70]">Handpicked for browsing</p>
        <h2 id="featured-products-heading" className="mt-1 text-xl font-extrabold text-[#08205B] sm:text-2xl">Explore products</h2>
        <p className="mt-2 text-sm text-[#64748B]">Browse available listings and view each product for more information.</p>
      </section>

      {loading ? (
        <p className="text-sm text-[#475569]" role="status">Loading products…</p>
      ) : error ? (
        <ErrorPanel message={error} retry={() => void loadProducts()} />
      ) : products.length === 0 ? (
        <div className={panelClass}><h2 className="text-xl font-bold text-[#08205B]">No products available yet</h2><p className="mt-2 text-sm text-[#475569]">Please check back later.</p></div>
      ) : (
        <section id="products" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" aria-label="Marketplace products">
          {products.map((product) => (
            <article key={product.id} className="overflow-hidden rounded-xl border border-[#E8EEF6] bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
              <div className="relative flex h-48 items-end overflow-hidden bg-[#F5F7FB] p-4">
                <MarketplaceProductImage imageUrl={product.imageUrl} alt={product.name} loading="lazy" className="pointer-events-none absolute inset-0 h-full w-full object-contain p-4" />
                <span className="relative z-10 rounded-full border border-[#E8EEF6] bg-white px-3 py-1 text-xs font-semibold text-[#334155]">{product.categoryName}</span>
              </div>
              <div className="p-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#087F70]">{product.sellerName}</p>
                <h2 className="mt-2 line-clamp-2 text-base font-bold text-[#08205B]">{product.name}</h2>
                <p className="mt-2 line-clamp-2 min-h-10 text-sm leading-5 text-[#64748B]">{product.description}</p>
                <div className="mt-5 flex min-h-11 items-center justify-between gap-3">
                  <p className="font-bold text-[#08205B]">
                    {product.hasVariants
                      ? 'Options available'
                      : product.priceMinor !== null && product.currency
                        ? formatMoney(product.priceMinor, product.currency)
                        : 'Price unavailable'}
                  </p>
                  <Link href={`/marketplace/products/${encodeURIComponent(product.id)}`} className="text-sm font-bold text-[#087F70] hover:text-[#08205B]">View details</Link>
                </div>
              </div>
            </article>
          ))}
        </section>
      )}
      <footer className="mt-14 border-t border-[#E8EEF6] pt-7 pb-3">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <a href="/marketplace" className="text-lg font-extrabold tracking-tight text-[#08205B]">CHIMZO<span className="text-[#00A98A]">.</span></a>
            <p className="mt-1 max-w-sm text-sm leading-6 text-[#64748B]">Discover products and explore marketplace listings in one place.</p>
          </div>
          <nav aria-label="Marketplace footer" className="flex flex-wrap gap-x-5 gap-y-3 text-sm font-semibold text-[#475569]">
            <a href="/marketplace" className="hover:text-[#087F70]">Marketplace</a>
            <a href="#categories-heading" className="hover:text-[#087F70]">Categories</a>
            <a href="#products" className="hover:text-[#087F70]">Products</a>
          </nav>
        </div>
        <p className="mt-6 border-t border-[#E8EEF6] pt-4 text-xs text-[#64748B]">Product availability and pricing are shown on individual listings.</p>
      </footer>
    </PageFrame>
  );
}

export function MarketplaceProductDetail({ productId }: { productId: string }) {
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const [product, setProduct] = useState<MarketplaceProductDetail | null>(null);
  const [selectedVariantSelections, setSelectedVariantSelections] = useState<Record<string, string>>({});
  const [selectedProductAttributeSelections, setSelectedProductAttributeSelections] = useState<Record<string, string[]>>({});
  const [quantity, setQuantity] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);

  const loadProduct = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setProduct(await api.marketplaceProduct(productId));
    } catch (loadError) {
      setError(errorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }, [productId]);

  useEffect(() => {
    void loadProduct();
  }, [loadProduct]);

  const variantAttributeGroups = product?.variants.reduce((groups, variant) => {
    variant.attributeValues.forEach((attribute) => {
      let group = groups.find((item) => item.attributeId === attribute.attributeId);
      if (!group) {
        group = {
          attributeId: attribute.attributeId,
          attributeName: attribute.attributeName,
          values: [],
        };
        groups.push(group);
      }
      if (!group.values.some((value) => value.valueId === attribute.valueId)) {
        group.values.push({ valueId: attribute.valueId, value: attribute.value });
      }
    });
    return groups;
  }, [] as Array<{
    attributeId: string;
    attributeName: string;
    values: Array<{ valueId: string; value: string }>;
  }>) ?? [];

  const selectedVariant = product?.variants.find((variant) =>
    variantAttributeGroups.length > 0 &&
    variantAttributeGroups.every((group) => {
      const selectedValueId = selectedVariantSelections[group.attributeId];
      return Boolean(selectedValueId) && variant.attributeValues.some(
        (attribute) =>
          attribute.attributeId === group.attributeId &&
          attribute.valueId === selectedValueId,
      );
    }),
  );
  const priceMinor = product?.hasVariants ? selectedVariant?.priceMinor : product?.priceMinor;
  const currency = product?.hasVariants ? selectedVariant?.currency : product?.currency;
  const pricingAvailable = priceMinor !== null && priceMinor !== undefined && currency !== null && currency !== undefined;
  const displayImageUrl = selectedVariant?.imageUrl ?? product?.imageUrl;
  const variantStockAvailable =
    !product?.hasVariants ||
    (selectedVariant !== undefined &&
      selectedVariant.availableQuantity >= quantity &&
      selectedVariant.availableQuantity > 0);

  async function addToCart() {
    if (!product || !pricingAvailable || !variantStockAvailable) return;

    const selectableAttributes = (product.attributes ?? []).filter(
      (attribute) =>
        !attribute.variantDefining &&
        attribute.customerSelectable === true &&
        ['SELECT', 'MULTI_SELECT'].includes(attribute.attributeType),
    );

    const missingRequiredAttribute = selectableAttributes.find(
      (attribute) =>
        attribute.customerSelectionRequired === true &&
        !(selectedProductAttributeSelections[attribute.attributeId]?.length),
    );

    if (missingRequiredAttribute) {
      setError(`Please select ${missingRequiredAttribute.name}.`);
      setNotice(null);
      return;
    }

    setAdding(true);
    setError(null);
    setNotice(null);
    try {
      await api.addMarketplaceCartItem({
        productId: product.id,
        ...(selectedVariant ? { variantId: selectedVariant.id } : {}),
        quantity,
        productAttributeSelections: selectableAttributes
          .map((attribute) => ({
            attributeId: attribute.attributeId,
            valueIds: selectedProductAttributeSelections[attribute.attributeId] ?? [],
          }))
          .filter((selection) => selection.valueIds.length > 0),
      });
      setNotice('Added to your cart.');
    } catch (addError) {
      setError(errorMessage(addError));
    } finally {
      setAdding(false);
    }
  }

  return (
    <PageFrame>
      <p className="mb-6 text-sm text-[#64748B]"><Link href="/marketplace" className="hover:text-[#00D4A3]">Discover</Link><span className="px-2">/</span>Product details</p>
      {loading ? (
        <p className="text-sm text-[#E8EEF6]/70" role="status">Loading product…</p>
      ) : error && !product ? (
        <ErrorPanel message={error} retry={() => void loadProduct()} />
      ) : product ? (
        <div className="grid gap-8 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="relative flex min-h-72 items-end overflow-hidden rounded-xl border border-[#E8EEF6] bg-[#F5F7FB] p-7">
            <MarketplaceProductImage imageUrl={displayImageUrl} alt={product.name} className="pointer-events-none absolute inset-0 h-full w-full object-cover" />
            <span className="relative z-10 rounded-full border border-[#E8EEF6] bg-white px-4 py-2 text-sm font-semibold text-[#334155]">{product.categoryName}</span>
          </div>
          <section className={panelClass}>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#00D4A3]">{product.sellerName}</p>
            <h1 className="mt-3 text-3xl font-extrabold text-white">{product.name}</h1>
            <p className="mt-4 whitespace-pre-wrap text-sm leading-7 text-[#475569]">{product.description}</p>

            {product.attributes?.some((attribute) =>
              !attribute.variantDefining &&
              !variantAttributeGroups.some((group) => group.attributeId === attribute.attributeId) &&
              (
                attribute.values.length > 0 ||
                Boolean(attribute.textValue?.trim()) ||
                (attribute.customerSelectable === true && ['SELECT', 'MULTI_SELECT'].includes(attribute.attributeType))
              )
            ) && (
              <section className="mt-6 rounded-xl border border-[#E8EEF6] bg-[#F5F7FB] p-4">
                <h2 className="text-sm font-bold text-[#08205B]">Product specifications</h2>
                <p className="mt-1 text-xs text-[#64748B]">
                  Select the specifications you want for this product.
                </p>

                <div className="mt-3 divide-y divide-[#E2E8F0]">
                  {product.attributes
                    .filter((attribute) =>
                      !attribute.variantDefining &&
                      !variantAttributeGroups.some((group) => group.attributeId === attribute.attributeId) &&
                      (
                        attribute.values.length > 0 ||
                        Boolean(attribute.textValue?.trim()) ||
                        (attribute.customerSelectable === true && ['SELECT', 'MULTI_SELECT'].includes(attribute.attributeType))
                      )
                    )
                    .map((attribute) => {
                      const isSingleChoice = attribute.attributeType === 'SELECT';
                      const isMultipleChoice = attribute.attributeType === 'MULTI_SELECT';
                      const isCustomerSelectable = attribute.customerSelectable === true && (isSingleChoice || isMultipleChoice);
                      const selectedIds =
                        selectedProductAttributeSelections[attribute.attributeId] ?? [];

                      if (isCustomerSelectable) {
                        return (
                          <fieldset key={attribute.attributeId} className="py-4">
                            <legend className="text-sm font-semibold text-[#08205B]">
                              {attribute.name}
                              {attribute.customerSelectionRequired === true && (
                                <span className="ml-1 text-red-600">*</span>
                              )}
                              <span className="ml-2 text-xs font-normal text-[#64748B]">
                                {isSingleChoice ? '(Choose one)' : '(Choose one or more)'}
                              </span>
                            </legend>

                            {attribute.values.length > 0 ? (
                              <div className="mt-3 flex flex-wrap gap-2">
                                {attribute.values.map((value) => {
                                  const isSelected = selectedIds.includes(value.id);

                                  return (
                                    <button
                                      key={value.id}
                                      type="button"
                                      aria-pressed={isSelected}
                                      onClick={() => {
                                        setSelectedProductAttributeSelections((current) => {
                                          const existing = current[attribute.attributeId] ?? [];

                                          const nextValues = isSingleChoice
                                            ? (isSelected ? [] : [value.id])
                                            : isSelected
                                              ? existing.filter((id) => id !== value.id)
                                              : [...existing, value.id];

                                          return {
                                            ...current,
                                            [attribute.attributeId]: nextValues,
                                          };
                                        });

                                        setNotice(null);
                                        setError(null);
                                      }}
                                      className={`min-h-10 rounded-lg border px-3 py-2 text-sm font-semibold transition ${
                                        isSelected
                                          ? 'border-[#00D4A3] bg-[#00D4A3]/15 text-[#08205B] ring-2 ring-[#00D4A3]/30'
                                          : 'border-[#CBD5E1] bg-white text-[#334155] hover:border-[#00D4A3]'
                                      }`}
                                    >
                                      {isMultipleChoice && (
                                        <span className="mr-2" aria-hidden="true">
                                          {isSelected ? '☑' : '□'}
                                        </span>
                                      )}
                                      {value.value}
                                    </button>
                                  );
                                })}
                              </div>
                            ) : (
                              <p className="mt-2 text-sm text-amber-700">
                                No selectable values are currently available for this specification.
                              </p>
                            )}

                            {attribute.customerSelectionRequired === true && selectedIds.length === 0 && (
                              <p className="mt-2 text-xs text-[#64748B]">
                                This specification is required.
                              </p>
                            )}
                          </fieldset>
                        );
                      }

                      return (
                        <div
                          key={attribute.attributeId}
                          className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-4 py-3 text-sm"
                        >
                          <dt className="font-medium text-[#64748B]">{attribute.name}</dt>
                          <dd className="break-words text-right font-semibold text-[#08205B]">
                            {attribute.values.length > 0
                              ? attribute.values.map((value) => value.value).join(', ')
                              : attribute.textValue}
                          </dd>
                        </div>
                      );
                    })}
                </div>
              </section>
            )}
            <p className="mt-6 text-2xl font-extrabold text-[#08205B]">
              {pricingAvailable ? formatMoney(priceMinor, currency) : 'Price unavailable'}
            </p>

            {product.hasVariants && (
              <div className="mt-7 space-y-6">
                <p className="text-sm font-bold text-[#08205B]">Choose your options</p>
                {variantAttributeGroups.length ? (
                  variantAttributeGroups.map((group) => (
                    <fieldset key={group.attributeId}>
                      <legend className="mb-3 text-sm font-semibold text-[#08205B]">
                        {group.attributeName}
                        {selectedVariantSelections[group.attributeId] && (
                          <span className="ml-2 font-normal text-[#64748B]">
                            {group.values.find((value) => value.valueId === selectedVariantSelections[group.attributeId])?.value}
                          </span>
                        )}
                      </legend>
                      <div className="flex flex-wrap gap-2">
                        {group.values.map((value) => {
                          const isSelected = selectedVariantSelections[group.attributeId] === value.valueId;
                          const isAvailable = product.variants.some((variant) =>
                            variant.availableQuantity > 0 &&
                            variantAttributeGroups.every((otherGroup) => {
                              const expectedValueId =
                                otherGroup.attributeId === group.attributeId
                                  ? value.valueId
                                  : selectedVariantSelections[otherGroup.attributeId];

                              return !expectedValueId || variant.attributeValues.some(
                                (attribute) =>
                                  attribute.attributeId === otherGroup.attributeId &&
                                  attribute.valueId === expectedValueId,
                              );
                            }),
                          );

                          return (
                            <button
                              key={value.valueId}
                              type="button"
                              disabled={!isAvailable}
                              aria-pressed={isSelected}
                              onClick={() => {
                                setSelectedVariantSelections((current) => {
                                  const next = {
                                    ...current,
                                    [group.attributeId]: value.valueId,
                                  };

                                  for (const otherGroup of variantAttributeGroups) {
                                    if (otherGroup.attributeId === group.attributeId) continue;

                                    const selectedValueId = next[otherGroup.attributeId];
                                    if (!selectedValueId) continue;

                                    const stillAvailable = product.variants.some((candidate) =>
                                      candidate.availableQuantity > 0 &&
                                      variantAttributeGroups.every((checkGroup) => {
                                        const expectedValueId = next[checkGroup.attributeId];
                                        return !expectedValueId || candidate.attributeValues.some(
                                          (attribute) =>
                                            attribute.attributeId === checkGroup.attributeId &&
                                            attribute.valueId === expectedValueId,
                                        );
                                      }),
                                    );

                                    if (!stillAvailable) {
                                      delete next[otherGroup.attributeId];
                                    }
                                  }

                                  return next;
                                });
                                setNotice(null);
                                setError(null);
                              }}
                              className={`min-h-11 rounded-xl border px-4 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-35 ${isSelected ? 'border-[#00D4A3] bg-[#00D4A3]/15 text-[#08205B] ring-2 ring-[#00D4A3]/30' : 'border-[#CBD5E1] bg-white text-[#334155] hover:border-[#00D4A3]'}`}
                            >
                              {value.value}
                            </button>
                          );
                        })}
                      </div>
                    </fieldset>
                  ))
                ) : (
                  <p className="rounded-xl border border-amber-300/40 bg-amber-50 p-4 text-sm text-amber-800">
                    This product has variants, but no selectable variant attributes are available.
                  </p>
                )}
                {selectedVariant && (
                  <div className="rounded-xl border border-[#E8EEF6] bg-[#F5F7FB] p-4">
                    <p className="text-sm font-semibold text-[#08205B]">Selected option</p>
                    <p className="mt-1 text-xs text-[#64748B]">
                      SKU {selectedVariant.sku} · {selectedVariant.availableQuantity} available
                    </p>
                  </div>
                )}
                {!selectedVariant && variantAttributeGroups.length > 0 && (
                  <p className="text-xs text-[#64748B]">
                    Select an option in each group to see the matching price and availability.
                  </p>
                )}
              </div>
            )}

            <label htmlFor="product-quantity" className="mt-6 block text-sm font-semibold text-white">Quantity</label>
            <input id="product-quantity" type="number" min={1} max={2147483647} step={1} value={quantity} onChange={(event) => setQuantity(Number(event.target.value))} className="mt-2 min-h-11 w-28 rounded-lg border border-[#CBD5E1] bg-white px-3 text-[#08205B] outline-none focus:border-[#00D4A3]" />
            {product.hasVariants && selectedVariant && quantity > selectedVariant.availableQuantity && (
              <p className="mt-2 text-sm text-amber-700">Only {selectedVariant.availableQuantity} of this combination are available.</p>
            )}
            {error && <p role="alert" className="mt-4 text-sm text-rose-200">{error}</p>}
            {notice && <p role="status" className="mt-4 text-sm font-semibold text-[#00D4A3]">{notice} <Link href="/marketplace/cart" className="underline">View cart</Link></p>}
            <div className="mt-6">
              {authLoading ? (
                <p className="text-sm text-[#E8EEF6]/65">Checking your session…</p>
              ) : isAuthenticated ? (
                <button type="button" onClick={() => void addToCart()} disabled={adding || !pricingAvailable || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 2147483647 || !variantStockAvailable || (product.hasVariants && product.variants.length === 0)} className={actionClass}>
                  {adding ? 'Adding…' : 'Add to cart'}
                </button>
              ) : (
                <Link href="/login" className={actionClass}>Sign in to add to cart</Link>
              )}
            </div>
          </section>
        </div>
      ) : null}
    </PageFrame>
  );
}

export function MarketplaceCartPage() {
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const [cart, setCart] = useState<MarketplaceCart | null>(null);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  const [checkingOut, setCheckingOut] = useState(false);
  const [continuingPayment, setContinuingPayment] = useState(false);
  const [deliveryAddresses, setDeliveryAddresses] = useState<MarketplaceCustomerAddress[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [addressesLoading, setAddressesLoading] = useState(false);
  const [addressError, setAddressError] = useState<string | null>(null);
  const [deliveryQuotations, setDeliveryQuotations] =
    useState<MarketplaceDeliveryQuotationResponse | null>(null);
  const [quotationsLoading, setQuotationsLoading] = useState(false);
  const [quotationError, setQuotationError] = useState<string | null>(null);
  const [selectedQuotationIds, setSelectedQuotationIds] =
    useState<Record<string, string>>({});
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [savingAddress, setSavingAddress] = useState(false);
  const [addressForm, setAddressForm] = useState({
    label: '',
    recipientName: '',
    recipientPhone: '',
    addressLine1: '',
    addressLine2: '',
    city: '',
    stateProvince: '',
    postalCode: '',
    countryCode: 'NG',
    isDefault: false,
  });
  const cartItems = Array.isArray(cart?.items) ? cart.items : [];
  const cartTotals = Array.isArray(cart?.totals) ? cart.totals : [];
  const quotationShipments = deliveryQuotations?.shipments ?? [];
  const selectedQuotationRows = quotationShipments
    .map((shipment) =>
      shipment.quotations.find(
        (quotation) =>
          quotation.quotationId === selectedQuotationIds[shipment.sellerId],
      ),
    )
    .filter((quotation) => quotation !== undefined);
  const deliveryFeeEstimate = selectedQuotationRows.reduce(
    (total, quotation) => total + quotation.deliveryFeeMinor,
    0,
  );
  const allShipmentsQuoted =
    quotationShipments.length > 0 &&
    selectedQuotationRows.length === quotationShipments.length;

  const loadCart = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setCart(await api.marketplaceCart());
    } catch (loadError) {
      setError(errorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadAddresses = useCallback(async () => {
    setAddressesLoading(true);
    setAddressError(null);
    try {
      const addresses = await api.getMarketplaceCustomerAddresses();
      setDeliveryAddresses(addresses);
      setSelectedAddressId((current) => {
        if (current && addresses.some((address) => address.id === current)) {
          return current;
        }
        return addresses.find((address) => address.isDefault)?.id
          ?? addresses[0]?.id
          ?? '';
      });
    } catch (loadError) {
      setAddressError(errorMessage(loadError));
    } finally {
      setAddressesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authLoading && isAuthenticated) void loadCart();
    else if (!authLoading) setLoading(false);
  }, [authLoading, isAuthenticated, loadCart]);

  useEffect(() => {
    if (authLoading) return;

    if (!isAuthenticated) {
      setDeliveryAddresses([]);
      setSelectedAddressId('');
      setAddressError(null);
      setAddressesLoading(false);
      return;
    }
    void loadAddresses();
  }, [authLoading, isAuthenticated, loadAddresses]);

  async function updateQuantity(item: MarketplaceCartItem) {
    const quantity = Number(quantities[item.id] ?? item.quantity);
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 2147483647) {
      setError('Quantity must be a positive whole number.');
      return;
    }
    if (item.availableQuantity !== null && quantity > item.availableQuantity) {
      setError(`Only ${item.availableQuantity} of this item are currently available.`);
      return;
    }
    setBusyItemId(item.id);
    setError(null);
    resetDeliveryQuotations();
    try {
      setCart(await api.updateMarketplaceCartItem(item.id, quantity));
      setQuantities((current) => {
        const next = { ...current };
        delete next[item.id];
        return next;
      });
    } catch (updateError) {
      setError(errorMessage(updateError));
      await loadCart();
    } finally {
      setBusyItemId(null);
    }
  }

  async function removeItem(itemId: string) {
    if (!window.confirm('Remove this product from your cart?')) return;
    setBusyItemId(itemId);
    setError(null);
    resetDeliveryQuotations();
    try {
      await api.removeMarketplaceCartItem(itemId);
      await loadCart();
    } catch (removeError) {
      setError(errorMessage(removeError));
    } finally {
      setBusyItemId(null);
    }
  }

  async function clearCart() {
    if (!window.confirm('Remove all products from your cart?')) return;
    setClearing(true);
    setError(null);
    resetDeliveryQuotations();
    try {
      await api.clearMarketplaceCart();
      setCart({ id: cart?.id ?? null, items: [], totals: [] });
      setQuantities({});
    } catch (clearError) {
      setError(errorMessage(clearError));
    } finally {
      setClearing(false);
    }
  }

  async function loadDeliveryQuotations() {
    if (!selectedAddressId || !cartItems.length || cart?.pendingOrderId) return;
    setQuotationsLoading(true);
    setQuotationError(null);
    setDeliveryQuotations(null);
    setSelectedQuotationIds({});
    try {
      setDeliveryQuotations(
        await api.getMarketplaceDeliveryQuotations(selectedAddressId),
      );
    } catch (requestError) {
      setQuotationError(errorMessage(requestError));
    } finally {
      setQuotationsLoading(false);
    }
  }

  function resetDeliveryQuotations() {
    setDeliveryQuotations(null);
    setSelectedQuotationIds({});
    setQuotationError(null);
  }

  async function saveAddress() {
    if (
      !addressForm.recipientName.trim() ||
      !addressForm.recipientPhone.trim() ||
      !addressForm.addressLine1.trim() ||
      !addressForm.city.trim() ||
      !/^[A-Za-z]{2}$/.test(addressForm.countryCode)
    ) {
      setAddressError('Recipient name, phone, address line, city and country code are required.');
      return;
    }

    setSavingAddress(true);
    setAddressError(null);
    try {
      const created = await api.createMarketplaceCustomerAddress({
        label: addressForm.label.trim() || undefined,
        recipientName: addressForm.recipientName.trim(),
        recipientPhone: addressForm.recipientPhone.trim(),
        addressLine1: addressForm.addressLine1.trim(),
        addressLine2: addressForm.addressLine2.trim() || undefined,
        city: addressForm.city.trim(),
        stateProvince: addressForm.stateProvince.trim() || undefined,
        postalCode: addressForm.postalCode.trim() || undefined,
        countryCode: addressForm.countryCode.trim().toUpperCase(),
        isDefault: addressForm.isDefault,
      });
      setShowAddressForm(false);
      setSelectedAddressId(created.id);
      resetDeliveryQuotations();
      setAddressForm({
        label: '',
        recipientName: '',
        recipientPhone: '',
        addressLine1: '',
        addressLine2: '',
        city: '',
        stateProvince: '',
        postalCode: '',
        countryCode: 'NG',
        isDefault: false,
      });
      await loadAddresses();
    } catch (saveError) {
      setAddressError(errorMessage(saveError));
    } finally {
      setSavingAddress(false);
    }
  }

  async function continuePayment(orderId: string) {
    if (continuingPayment) return;
    setContinuingPayment(true);
    setError(null);

    try {
      const intent = await api.createMarketplacePaymentIntent(orderId);
      const checkoutUrl = intent.checkout?.url;
      if (!checkoutUrl) {
        throw new Error(
          'The payment provider did not return a checkout link. Your pending order is unchanged.',
        );
      }

      let parsedUrl: URL;
      try {
        parsedUrl = new URL(checkoutUrl);
      } catch {
        throw new Error('The payment provider returned an invalid checkout link.');
      }
      if (parsedUrl.protocol !== 'https:') {
        throw new Error('The payment provider returned an unsupported checkout link. Secure HTTPS is required.');
      }

      window.location.assign(parsedUrl.toString());
    } catch (continueError) {
      setError(errorMessage(continueError));
      setContinuingPayment(false);
      await loadCart();
    }
  }

  async function checkout() {
    if (checkingOut || !cart?.items.length) return;

    if (!selectedAddressId) {
      setError('Select a delivery address before continuing to payment.');
      return;
    }
    const shipments = deliveryQuotations?.shipments ?? [];
    if (
      shipments.length === 0 ||
      shipments.some((shipment) => !selectedQuotationIds[shipment.sellerId])
    ) {
      setError('Select one delivery quotation for each seller shipment.');
      return;
    }

    setCheckingOut(true);
    setError(null);

    try {
      // The server creates or reuses the pending order and calculates its prices.
      const order = await api.checkoutMarketplaceCart({
        customerAddressId: selectedAddressId,
        quotationSelections: shipments.map((shipment) => ({
          sellerId: shipment.sellerId,
          quotationId: selectedQuotationIds[shipment.sellerId],
        })),
      });
      const intent = await api.createMarketplacePaymentIntent(order.id);
      const checkoutUrl = intent.checkout?.url;

      if (!checkoutUrl) {
        throw new Error(
          'The payment provider did not return a checkout link. Your order may still be pending; please try again.',
        );
      }

      let parsedUrl: URL;
      try {
        parsedUrl = new URL(checkoutUrl);
      } catch {
        throw new Error('The payment provider returned an invalid checkout link.');
      }

      if (parsedUrl.protocol !== 'https:') {
        throw new Error(
          'The payment provider returned an unsupported checkout link. Secure HTTPS is required.',
        );
      }

      window.location.assign(parsedUrl.toString());
    } catch (checkoutError) {
      setError(errorMessage(checkoutError));
      setCheckingOut(false);
    }
  }

  return (
    <PageFrame>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-[#087F70]">Your selections</p>
          <h1 className="text-3xl font-extrabold text-[#08205B] sm:text-4xl">Shopping cart</h1>
          <p className="mt-2 text-sm text-[#64748B]">Review current prices and stock before checkout.</p>
        </div>
        {isAuthenticated && cartItems.length > 0 ? (
          <button type="button" onClick={() => void clearCart()} disabled={clearing || Boolean(busyItemId) || Boolean(cart?.pendingOrderId)} className={mutedActionClass}>
            {clearing ? 'Clearing…' : 'Clear cart'}
          </button>
        ) : null}
      </div>
      {authLoading || loading ? (
        <div className="space-y-4" role="status" aria-label="Loading cart">
          {[0, 1].map((item) => <div key={item} className={`${panelClass} animate-pulse`}><div className="h-5 w-48 rounded bg-slate-200" /><div className="mt-4 h-20 rounded bg-slate-100" /></div>)}
        </div>
      ) : !isAuthenticated ? (
        <div className={panelClass}>
          <h2 className="text-xl font-bold text-[#08205B]">Sign in to view your cart</h2>
          <p className="mt-2 text-sm text-[#64748B]">Your saved cart is available when you are signed in.</p>
          <Link href="/login" className={`${actionClass} mt-5`}>Sign in</Link>
        </div>
      ) : error && !cart ? (
        <ErrorPanel message={error} retry={() => void loadCart()} />
      ) : (
        <>
          {error && <p role="alert" className="mb-5 text-sm text-rose-700">{error}</p>}
          {cartItems.length > 0 ? (
            <>
              {cart?.pendingOrderId && (
                <section className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900" role="status">
                  <p className="text-sm font-semibold">
                    This cart is linked to an order awaiting payment. Cart changes and a new checkout are unavailable until that order is resolved.
                  </p>
                  {cart.pendingOrder && (
                    <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
                      <div>
                        <dt className="text-xs uppercase tracking-wide text-amber-800">Order reference</dt>
                        <dd className="mt-1 font-bold">{cart.pendingOrder.orderNumber}</dd>
                      </div>
                      <div>
                        <dt className="text-xs uppercase tracking-wide text-amber-800">Order total</dt>
                        <dd className="mt-1 font-bold">{formatMoney(cart.pendingOrder.totalMinor, cart.pendingOrder.currency)}</dd>
                      </div>
                      <div>
                        <dt className="text-xs uppercase tracking-wide text-amber-800">Payment status</dt>
                        <dd className="mt-1 font-bold">{cart.pendingOrder.paymentStatus ?? cart.pendingOrder.status}</dd>
                      </div>
                    </dl>
                  )}
                  {cart.pendingOrder?.status === 'PENDING_PAYMENT' && (
                    <button
                      type="button"
                      onClick={() => void continuePayment(cart.pendingOrder!.id)}
                      disabled={continuingPayment}
                      className={`${actionClass} mt-4`}
                    >
                      {continuingPayment ? 'Opening payment…' : 'Continue Payment'}
                    </button>
                  )}
                </section>
              )}
              <div className="space-y-4">
                {cartItems.map((item) => (
                  <CartLine
                    key={item.id}
                    item={item}
                    quantity={quantities[item.id] ?? String(item.quantity)}
                    busy={busyItemId === item.id || clearing || Boolean(cart?.pendingOrderId)}
                    onQuantityChange={(value) => setQuantities((current) => ({ ...current, [item.id]: value }))}
                    onDecrease={() => setQuantities((current) => ({ ...current, [item.id]: String(Math.max(1, Number(current[item.id] ?? item.quantity) - 1)) }))}
                    onIncrease={() => setQuantities((current) => ({ ...current, [item.id]: String(Math.min(item.availableQuantity ?? 2147483647, Number(current[item.id] ?? item.quantity) + 1)) }))}
                    onUpdate={() => void updateQuantity(item)}
                    onRemove={() => void removeItem(item.id)}
                  />
                ))}
              </div>
              <section className={`${panelClass} mt-6`} aria-labelledby="cart-summary-heading">
                <h2 id="cart-summary-heading" className="text-lg font-bold text-[#08205B]">Order summary</h2>
                <p className="mt-1 text-sm text-[#64748B]">
                  Cart prices and line totals are refreshed from current seller listings. Final checkout totals are calculated by CHIMZO.
                </p>
                <dl className="mt-4 space-y-3">
                  {cartTotals.map((total) => (
                    <div key={total.currency} className="flex justify-between gap-4 text-sm">
                      <dt className="text-[#475569]">Subtotal ({total.currency})</dt>
                      <dd className="font-bold text-[#08205B]">{formatMoney(total.subtotalMinor, total.currency)}</dd>
                    </div>
                  ))}
                  {cartTotals.length === 0 && (
                    <p className="text-sm text-amber-700">Cart totals were not provided by the server. Refresh the cart before checkout.</p>
                  )}
                  {cartTotals.map((total) => (
                    <div key={`total-${total.currency}`} className="flex justify-between gap-4 border-t border-[#E8EEF6] pt-3 text-base">
                      <dt className="font-bold text-[#08205B]">Total ({total.currency})</dt>
                      <dd className="font-extrabold text-[#08205B]">{formatMoney(total.totalMinor, total.currency)}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-3 text-xs text-[#64748B]">
                  Delivery is calculated separately for each seller shipment and added to the order at checkout.
                </p>
              </section>
              <section className={`${panelClass} mt-6`} aria-labelledby="delivery-address-heading">
                <h2 id="delivery-address-heading" className="text-lg font-bold text-[#08205B]">Delivery address</h2>
                <p className="mt-1 text-sm text-[#64748B]">Choose where your order should be delivered.</p>

                {addressesLoading ? (
                  <p className="mt-4 text-sm text-[#64748B]" role="status">Loading saved addresses…</p>
                ) : addressError ? (
                  <p className="mt-4 text-sm text-rose-700" role="alert">{addressError}</p>
                ) : deliveryAddresses.length === 0 ? (
                  <p className="mt-4 text-sm text-amber-700">
                    No saved delivery addresses were found. Add an enabled address to your customer account before checkout.
                  </p>
                ) : (
                  <label className="mt-4 block text-sm font-semibold text-[#334155]">
                    Select address
                    <select
                      value={selectedAddressId}
                      onChange={(event) => {
                        setSelectedAddressId(event.target.value);
                        resetDeliveryQuotations();
                        setAddressError(null);
                        setError(null);
                      }}
                      className="mt-2 block min-h-12 w-full rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 text-sm text-[#08205B] outline-none focus:border-[#00D4A3]"
                    >
                      <option value="">Choose a delivery address</option>
                      {deliveryAddresses.map((address) => (
                        <option key={address.id} value={address.id}>
                          {address.label?.trim()
                            ? `${address.label} — ${address.addressLine1}, ${address.city}, ${address.countryCode}`
                            : `${address.recipientName} — ${address.addressLine1}, ${address.city}, ${address.countryCode}`}
                          {address.isDefault ? ' (Default)' : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setAddressError(null);
                    setShowAddressForm((current) => !current);
                  }}
                  className={`${mutedActionClass} mt-4`}
                >
                  {showAddressForm ? 'Cancel' : 'Add delivery address'}
                </button>

                {showAddressForm && (
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    {[
                      ['label', 'Address label (optional)', 'text'],
                      ['recipientName', 'Recipient name', 'text'],
                      ['recipientPhone', 'Recipient phone', 'tel'],
                      ['addressLine1', 'Address line 1', 'text'],
                      ['addressLine2', 'Address line 2 (optional)', 'text'],
                      ['city', 'City', 'text'],
                      ['stateProvince', 'State / Province', 'text'],
                      ['postalCode', 'Postal code (optional)', 'text'],
                      ['countryCode', 'Country code', 'text'],
                    ].map(([field, label, type]) => (
                      <label key={field} className="text-sm font-semibold text-[#334155]">
                        {label}
                        <input
                          type={type}
                          value={addressForm[field as keyof typeof addressForm] as string}
                          maxLength={field === 'countryCode' ? 2 : 240}
                          onChange={(event) => setAddressForm((current) => ({
                            ...current,
                            [field]: event.target.value,
                          }))}
                          className="mt-1 block min-h-11 w-full rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 font-normal text-[#08205B] outline-none focus:border-[#00D4A3]"
                        />
                      </label>
                    ))}
                    <label className="flex items-center gap-2 text-sm font-semibold text-[#334155] sm:col-span-2">
                      <input
                        type="checkbox"
                        checked={addressForm.isDefault}
                        onChange={(event) => setAddressForm((current) => ({
                          ...current,
                          isDefault: event.target.checked,
                        }))}
                        className="h-4 w-4 accent-[#00D4A3]"
                      />
                      Set as default address
                    </label>
                    <button
                      type="button"
                      onClick={() => void saveAddress()}
                      disabled={savingAddress}
                      className={`${actionClass} sm:col-span-2 sm:justify-self-start`}
                    >
                      {savingAddress ? 'Saving address…' : 'Save address'}
                    </button>
                  </div>
                )}
              </section>
              <section className={`${panelClass} mt-6`} aria-labelledby="delivery-options-heading">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 id="delivery-options-heading" className="text-lg font-bold text-[#08205B]">
                      Delivery options
                    </h2>
                    <p className="mt-1 text-sm text-[#64748B]">
                      Compare available quotations for each seller shipment. Prices are confirmed when the order is created.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadDeliveryQuotations()}
                    disabled={
                      quotationsLoading || !selectedAddressId ||
                      !cartItems.length || Boolean(cart?.pendingOrderId)
                    }
                    className={mutedActionClass}
                  >
                    {quotationsLoading ? 'Getting options…' : 'Get delivery options'}
                  </button>
                </div>
                {quotationError && (
                  <p className="mt-4 text-sm text-rose-700" role="alert">
                    {quotationError}
                  </p>
                )}
                {deliveryQuotations && quotationShipments.length === 0 && (
                  <p className="mt-4 text-sm text-amber-700">
                    No seller shipments are available for this cart.
                  </p>
                )}
                {quotationShipments.length > 0 && (
                  <div className="mt-5 space-y-4">
                    {quotationShipments.map((shipment) => (
                      <fieldset
                        key={shipment.sellerId}
                        className="rounded-xl border border-[#E8EEF6] p-4"
                      >
                        <legend className="px-1 font-semibold text-[#08205B]">
                          {shipment.sellerName}
                        </legend>
                        <p className="mb-3 text-xs text-[#64748B]">
                          Pickup: {shipment.pickupLocationName ?? 'Not configured'}
                        </p>
                        {shipment.quotations.length === 0 ? (
                          <p className="text-sm text-amber-700">
                            {shipment.status === 'NOT_CONNECTED'
                              ? 'No connected logistics provider is available for this shipment.'
                              : shipment.status === 'NOT_CONFIGURED'
                                ? 'The seller has not configured a pickup location.'
                                : 'No service is available for this shipment.'}
                          </p>
                        ) : (
                          <div className="space-y-3">
                            {shipment.quotations.map((quotation) => (
                              <label
                                key={quotation.quotationId}
                                className="flex cursor-pointer gap-3 rounded-lg border border-[#E8EEF6] p-3 hover:border-[#00A985]"
                              >
                                <input
                                  type="radio"
                                  name={`delivery-${shipment.sellerId}`}
                                  value={quotation.quotationId}
                                  checked={
                                    selectedQuotationIds[shipment.sellerId] ===
                                    quotation.quotationId
                                  }
                                  onChange={() =>
                                    setSelectedQuotationIds((current) => ({
                                      ...current,
                                      [shipment.sellerId]: quotation.quotationId,
                                    }))
                                  }
                                  className="mt-1 accent-[#00A985]"
                                />
                                <span className="min-w-0 flex-1">
                                  <span className="flex flex-wrap justify-between gap-2">
                                    <span className="font-semibold text-[#08205B]">
                                      {quotation.providerName} · {quotation.serviceType}
                                    </span>
                                    <span className="font-bold text-[#08205B]">
                                      {formatMoney(
                                        quotation.deliveryFeeMinor,
                                        quotation.currency,
                                      )}
                                    </span>
                                  </span>
                                  <span className="mt-1 block text-xs text-[#64748B]">
                                    {quotation.estimatedDeliveryDurationMinutes
                                      ? `Estimated ${quotation.estimatedDeliveryDurationMinutes} minutes`
                                      : quotation.estimatedDeliveryDate
                                        ? `Estimated ${new Date(quotation.estimatedDeliveryDate).toLocaleDateString()}`
                                        : 'Delivery estimate not provided'}
                                    {' · '}Quote expires {new Date(quotation.expiresAt).toLocaleString()}
                                  </span>
                                  {quotation.simulated && (
                                    <span className="mt-2 block text-xs font-semibold text-amber-700">
                                      Simulated estimate — not a carrier quote or actual market price.
                                    </span>
                                  )}
                                </span>
                              </label>
                            ))}
                          </div>
                        )}
                      </fieldset>
                    ))}
                    <div className="space-y-2 border-t border-[#E8EEF6] pt-3 text-sm">
                      {allShipmentsQuoted ? (
                        <>
                          <div className="flex justify-between gap-4">
                            <span className="text-[#475569]">Selected delivery fees</span>
                            <span className="font-semibold text-[#08205B]">
                              {formatMoney(deliveryFeeEstimate, cartTotals[0]?.currency ?? 'NGN')}
                            </span>
                          </div>
                          {cartTotals.length === 1 && (
                            <div className="flex justify-between gap-4 text-base">
                              <span className="font-bold text-[#08205B]">Estimated total</span>
                              <span className="font-extrabold text-[#08205B]">
                                {formatMoney(
                                  cartTotals[0].subtotalMinor + deliveryFeeEstimate,
                                  cartTotals[0].currency,
                                )}
                              </span>
                            </div>
                          )}
                        </>
                      ) : (
                        <p className="text-sm text-amber-700">
                          Select one quotation per seller shipment to continue.
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </section>
              <div className={`${panelClass} mt-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between`}>
                <div>
                  <h2 className="text-lg font-bold text-[#08205B]">Ready to place your order?</h2>
                  <p className="mt-1 text-sm text-[#64748B]">
                    Review your order and continue to secure payment.
                    Final prices are confirmed by CHIMZO at checkout.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void checkout()}
                  disabled={
                    checkingOut || clearing || Boolean(busyItemId) ||
                    addressesLoading || deliveryAddresses.length === 0 ||
                    !selectedAddressId || Boolean(cart?.pendingOrderId) ||
                    cartItems.some((item) => !item.isAvailable) ||
                    cartTotals.length !== 1 || !allShipmentsQuoted
                  }
                  className={actionClass}
                >
                  {checkingOut ? 'Preparing checkout…' : 'Proceed to Checkout'}
                </button>
              </div>
            </>
          ) : (
            <section className={`${panelClass} py-12 text-center`}>
              <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-[#E8F8F4] text-[#087F70]" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" className="h-8 w-8" stroke="currentColor" strokeWidth="1.8">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 4h2l2.2 11.1a2 2 0 0 0 2 1.6h8.5a2 2 0 0 0 1.9-1.4L21 8H6" />
                  <circle cx="10" cy="20" r="1" /><circle cx="18" cy="20" r="1" />
                </svg>
              </div>
              <h2 className="mt-5 text-xl font-bold text-[#08205B]">Your cart is empty</h2>
              <p className="mt-2 text-sm text-[#64748B]">Discover products and add your favourites to your cart.</p>
              <Link href="/marketplace" className={`${actionClass} mt-5`}>Continue Shopping</Link>
            </section>
          )}
        </>
      )}
    </PageFrame>
  );
}

function CartLine({
  item,
  quantity,
  busy,
  onQuantityChange,
  onDecrease,
  onIncrease,
  onUpdate,
  onRemove,
}: {
  item: MarketplaceCartItem;
  quantity: string;
  busy: boolean;
  onQuantityChange: (value: string) => void;
  onDecrease: () => void;
  onIncrease: () => void;
  onUpdate: () => void;
  onRemove: () => void;
}) {
  return (
    <article className={`${panelClass} flex flex-col gap-5 sm:flex-row sm:items-center`}>
      <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-[#F4F7FB]">
        <MarketplaceProductImage
          imageUrl={item.imageUrl}
          alt={item.productName}
          loading="lazy"
          className="absolute inset-0 h-full w-full object-contain p-2"
        />
      </div>
      <div className="min-w-0 flex-1">
        <Link href={`/marketplace/products/${encodeURIComponent(item.productId)}`} className="text-lg font-bold text-[#08205B] hover:text-[#087F70]">{item.productName}</Link>
        <p className="mt-1 text-sm text-[#64748B]">Sold by {item.sellerName}</p>
        {item.variantAttributes.length > 0 && <p className="mt-2 text-sm text-[#475569]">{item.variantAttributes.map((attribute) => `${attribute.attributeName}: ${attribute.value}`).join(' · ')}</p>}
        {item.productAttributeSelections?.length > 0 && (
          <div className="mt-2 space-y-1">
            <p className="text-xs font-semibold text-[#475569]">Selected specifications</p>
            {item.productAttributeSelections.map((selection) => (
              <p key={selection.attributeId} className="text-xs text-[#64748B]">
                <span className="font-semibold">{selection.attributeName}:</span>{' '}
                {selection.values.map((value) => value.value).join(', ')}
              </p>
            ))}
          </div>
        )}
        {item.sku && <p className="mt-1 text-xs text-[#64748B]">SKU {item.sku}</p>}
        {item.unitPriceMinor !== null && item.currency ? (
          <p className="mt-3 text-sm font-semibold text-[#334155]">{formatMoney(item.unitPriceMinor, item.currency)} each</p>
        ) : (
          <p className="mt-3 text-sm font-semibold text-amber-700">Current price unavailable</p>
        )}
        {item.availableQuantity !== null && (
          <p className={`mt-2 text-xs font-semibold ${item.availableQuantity > 0 ? 'text-[#087A61]' : 'text-rose-700'}`}>
            {item.availableQuantity > 0 ? `${item.availableQuantity} available` : 'Out of stock'}
          </p>
        )}
        {!item.isAvailable && (
          <p className="mt-2 text-sm font-semibold text-rose-700" role="status">{item.unavailableReason ?? 'This item cannot currently be checked out.'}</p>
        )}
      </div>
      <div className="flex flex-wrap items-end gap-2 sm:justify-end">
        <div>
          <label htmlFor={`cart-quantity-${item.id}`} className="text-xs font-semibold text-[#475569]">Quantity</label>
          <div className="mt-1 flex items-center gap-1">
            <button type="button" onClick={onDecrease} disabled={busy || Number(quantity) <= 1} aria-label={`Decrease ${item.productName} quantity`} className="grid h-10 w-10 place-items-center rounded-lg border border-[#CBD5E1] text-lg font-bold text-[#08205B] hover:border-[#2F80ED] disabled:opacity-50">−</button>
            <input id={`cart-quantity-${item.id}`} type="number" min={1} max={item.availableQuantity && item.availableQuantity > 0 ? item.availableQuantity : 2147483647} step={1} value={quantity} onChange={(event) => onQuantityChange(event.target.value)} className="min-h-10 w-20 rounded-lg border border-[#CBD5E1] bg-white px-2 text-center text-sm text-[#08205B] outline-none focus:border-[#2F80ED]" />
            <button type="button" onClick={onIncrease} disabled={busy || (item.availableQuantity !== null && Number(quantity) >= item.availableQuantity)} aria-label={`Increase ${item.productName} quantity`} className="grid h-10 w-10 place-items-center rounded-lg border border-[#CBD5E1] text-lg font-bold text-[#08205B] hover:border-[#2F80ED] disabled:opacity-50">+</button>
          </div>
        </div>
        <button type="button" onClick={onUpdate} disabled={busy || Number(quantity) === item.quantity} className={mutedActionClass}>{busy ? 'Updating…' : 'Update'}</button>
        <button type="button" onClick={onRemove} disabled={busy} className="min-h-10 rounded-xl px-3 text-sm font-semibold text-rose-700 hover:bg-rose-50">Remove</button>
        <p className="min-w-28 text-right text-base font-extrabold text-[#08205B]">
          {item.lineTotalMinor !== null && item.currency
            ? formatMoney(item.lineTotalMinor, item.currency)
            : '—'}
        </p>
      </div>
    </article>
  );
}
