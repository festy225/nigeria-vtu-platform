"use client";

import { useEffect, useMemo, useState } from "react";
import { ProtectedRoute } from "@/components/protected-route";
import { api, type AdminMarketplaceProduct, type MarketplaceProductCategory, type SellerProductMedia } from "@/lib/api";

const pageSize = 20;
const filters = [
  { value: "ALL", label: "All products" },
  { value: "PENDING", label: "Pending verification" },
  { value: "VERIFIED", label: "Verified" },
  { value: "SUBMITTED", label: "Submitted" },
  { value: "UNDER_REVIEW", label: "Under review" },
  { value: "APPROVED", label: "Approved, not published" },
  { value: "LIVE", label: "Published" },
  { value: "REJECTED", label: "Rejected" },
  { value: "SUSPENDED", label: "Suspended" },
  { value: "DRAFT", label: "Drafts" },
] as const;

function ProductManagementPage() {
  const [products, setProducts] = useState<AdminMarketplaceProduct[]>([]);
  const [categories, setCategories] = useState<MarketplaceProductCategory[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [status, setStatus] = useState<(typeof filters)[number]["value"]>("PENDING");
  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [media, setMedia] = useState<Array<SellerProductMedia & { previewUrl: string }>>([]);
  const [rejectionReason, setRejectionReason] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [mediaError, setMediaError] = useState("");

  const selectedProduct = useMemo(
    () => products.find((product) => product.id === selectedId) ?? null,
    [products, selectedId],
  );
  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    api.getAdminMarketplaceProducts({
      page,
      limit: pageSize,
      status,
      search,
      categoryId,
    }).then((result) => {
      if (!active) return;
      setProducts(result.items);
      setTotal(result.total);
      setSelectedId((current) =>
        result.items.some((item) => item.id === current) ? current : "",
      );
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Unable to load products.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [page, status, search, categoryId, refresh]);

  useEffect(() => {
    api.marketplaceCategories().then(setCategories).catch((reason: unknown) => {
      setError(reason instanceof Error ? reason.message : "Unable to load product categories.");
    });
  }, []);

  useEffect(() => {
    let active = true;
    const previews: string[] = [];
    setMedia([]);
    setMediaError("");
    if (!selectedProduct) return () => { active = false; };

    api.getAdminMarketplaceProductMedia(selectedProduct.id).then(async (items) => {
      const loaded = await Promise.all(items.map(async (item) => {
        const blob = await api.getAdminMarketplaceProductMediaBlob(selectedProduct.id, item.id);
        const previewUrl = URL.createObjectURL(blob);
        previews.push(previewUrl);
        return { ...item, previewUrl };
      }));
      if (active) setMedia(loaded);
    }).catch((reason: unknown) => {
      if (active) setMediaError(reason instanceof Error ? reason.message : "Unable to load product images.");
    });
    return () => {
      active = false;
      previews.forEach(URL.revokeObjectURL);
    };
  }, [selectedProduct]);

  async function submitDecision(decision: "APPROVE" | "REJECT" | "PUBLISH") {
    if (!selectedProduct) return;
    setBusy(true);
    setError("");
    try {
      await api.moderateMarketplaceProduct(selectedProduct.id, {
        decision,
        ...(decision === "REJECT" ? { reviewNote: rejectionReason.trim() } : {}),
      });
      setSelectedId("");
      setRejectionReason("");
      setRejecting(false);
      setRefresh((value) => value + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to update product verification.");
    } finally {
      setBusy(false);
    }
  }

  const categoryLabel = (product: AdminMarketplaceProduct) =>
    product.parent_category_name
      ? `${product.parent_category_name} / ${product.category_name}`
      : product.category_name;

  return (
    <div className="space-y-6">
      <header className="rounded-3xl bg-[#08205B] p-6 text-white sm:p-8">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#00D4A3]">Marketplace controls</p>
        <h1 className="mt-2 text-3xl font-bold">Product Management</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-blue-100">
          Review seller submissions before publication. Products only become public after verification and all seller, category, risk, and publishing checks pass.
        </p>
      </header>

      <section className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 md:grid-cols-[minmax(12rem,1fr)_12rem_14rem]">
        <label className="text-xs font-semibold text-slate-600">
          Search products or sellers
          <input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-normal text-slate-900" placeholder="Product, business, or store" type="search" />
        </label>
        <label className="text-xs font-semibold text-slate-600">
          Product status
          <select value={status} onChange={(event) => { setStatus(event.target.value as typeof status); setPage(1); }} className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900">
            {filters.map((filter) => <option key={filter.value} value={filter.value}>{filter.label}</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-600">
          Category
          <select value={categoryId} onChange={(event) => { setCategoryId(event.target.value); setPage(1); }} className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900">
            <option value="">All categories</option>
            {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
        </label>
      </section>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div>}
      {loading ? (
        <div role="status" className="animate-pulse rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">Loading products…</div>
      ) : products.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
          <h2 className="text-lg font-semibold text-[#08205B]">No products found</h2>
          <p className="mt-2 text-sm text-slate-600">There are no products matching these filters.</p>
        </div>
      ) : (
        <>
          <p className="text-xs text-slate-500" aria-live="polite">
            Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total} products
          </p>
          <div className="grid gap-5 xl:grid-cols-[minmax(18rem,0.8fr)_minmax(0,1.2fr)]">
            <div className="space-y-3">
              {products.map((product) => (
                <button key={product.id} type="button" onClick={() => { setSelectedId(product.id); setRejecting(false); }} className={`flex w-full gap-4 rounded-2xl border bg-white p-4 text-left shadow-sm transition hover:border-blue-300 ${selectedId === product.id ? "border-blue-500 ring-2 ring-blue-100" : "border-slate-200"}`}>
                  {product.image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={product.image_url} alt="" className="h-20 w-20 shrink-0 rounded-xl bg-slate-100 object-cover" />
                  ) : <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-xs text-slate-500">No image</div>}
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center justify-between gap-2">
                      <span className="truncate font-semibold text-[#08205B]">{product.name}</span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700">{product.status.replaceAll("_", " ")}</span>
                    </span>
                    <span className="mt-1 block truncate text-xs text-slate-500">{product.seller_store_name} · {categoryLabel(product)}</span>
                    <span className="mt-2 block text-sm font-semibold text-slate-800">{formatPrice(product.price_minor, product.currency)}</span>
                  </span>
                </button>
              ))}
              <div className="flex items-center justify-between rounded-xl bg-white px-3 py-2 text-sm">
                <button type="button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)} className="rounded-lg px-3 py-2 font-semibold text-blue-700 disabled:text-slate-300">Previous</button>
                <span className="text-slate-600">Page {page} of {pageCount}</span>
                <button type="button" disabled={page >= pageCount} onClick={() => setPage((value) => value + 1)} className="rounded-lg px-3 py-2 font-semibold text-blue-700 disabled:text-slate-300">Next</button>
              </div>
            </div>

            {selectedProduct ? (
              <article className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Product review</p>
                    <h2 className="mt-1 text-2xl font-bold text-[#08205B]">{selectedProduct.name}</h2>
                  </div>
                  <span className="rounded-full bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-800">{selectedProduct.status.replaceAll("_", " ")}</span>
                </div>
                <div className="flex flex-wrap gap-3">
                  {selectedProduct.image_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={selectedProduct.image_url} alt={`${selectedProduct.name} main image`} className="h-32 w-32 rounded-xl bg-slate-100 object-cover" />
                  )}
                  {media.map((item) => item.mediaType === "IMAGE" ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={item.id} src={item.previewUrl} alt={item.altText ?? selectedProduct.name} className="h-32 w-32 rounded-xl bg-slate-100 object-cover" />
                  ) : <video key={item.id} src={item.previewUrl} controls className="h-32 w-48 rounded-xl bg-black" />)}
                  {mediaError && <p role="alert" className="w-full text-sm text-red-700">{mediaError}</p>}
                </div>
                <dl className="grid gap-x-6 gap-y-4 rounded-xl bg-slate-50 p-4 sm:grid-cols-2">
                  <Detail label="Seller / store" value={`${selectedProduct.seller_business_name} · ${selectedProduct.seller_store_name}`} />
                  <Detail label="Seller eligibility" value={`${selectedProduct.seller_onboarding_status} · KYC ${selectedProduct.seller_kyc_status} · Risk ${selectedProduct.seller_risk_status}`} />
                  <Detail label="Category / subcategory" value={categoryLabel(selectedProduct)} />
                  <Detail label="Selling price" value={formatPrice(selectedProduct.price_minor, selectedProduct.currency)} />
                  <Detail label="Submitted" value={selectedProduct.submitted_at ? new Date(selectedProduct.submitted_at).toLocaleString() : "Unavailable"} />
                  <Detail label="Inventory" value={selectedProduct.on_hand_quantity == null ? "Not configured" : `${selectedProduct.on_hand_quantity} on hand · ${Math.max(0, Number(selectedProduct.on_hand_quantity) - Number(selectedProduct.reserved_quantity ?? 0))} available`} />
                  <Detail label="Variants" value={selectedProduct.variants.length ? selectedProduct.variants.map((variant) => {
                    const attributes = variant.attributeValues.map((item) => `${item.attributeName}: ${item.value}`).join(", ");
                    return `${variant.sku}${attributes ? ` (${attributes})` : ""}: ${formatPrice(variant.priceMinor, variant.currency)} · ${variant.onHandQuantity} on hand${variant.enabled ? "" : " · disabled"}`;
                  }).join(" · ") : "No variants"} />
                  <Detail label="Attributes" value={selectedProduct.attributes.length ? selectedProduct.attributes.map((attribute) => `${attribute.name}: ${attribute.values.join(", ")}`).join(" · ") : "None"} />
                </dl>
                <section>
                  <h3 className="text-sm font-bold text-slate-900">Description</h3>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">{selectedProduct.description}</p>
                </section>
                {selectedProduct.review_note && (
                  <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"><strong>Previous rejection reason:</strong> {selectedProduct.review_note}</p>
                )}
                <div className="border-t border-slate-200 pt-4">
                  {rejecting ? (
                    <div className="space-y-3">
                      <label className="block text-sm font-semibold text-slate-800">
                        Rejection reason (required)
                        <textarea value={rejectionReason} onChange={(event) => setRejectionReason(event.target.value)} rows={4} maxLength={1000} className="mt-1 block w-full rounded-lg border border-slate-300 p-3 text-sm font-normal" />
                      </label>
                      <div className="flex flex-wrap gap-3">
                        <button type="button" disabled={busy || !rejectionReason.trim()} onClick={() => void submitDecision("REJECT")} className="rounded-lg bg-rose-700 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{busy ? "Saving…" : "Confirm rejection"}</button>
                        <button type="button" onClick={() => setRejecting(false)} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700">Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-3">
                      {["SUBMITTED", "UNDER_REVIEW"].includes(selectedProduct.status) && (
                        <>
                          <button type="button" disabled={busy} onClick={() => void submitDecision("APPROVE")} className="rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{busy ? "Saving…" : "Approve product"}</button>
                          <button type="button" disabled={busy} onClick={() => { setRejecting(true); setRejectionReason(""); }} className="rounded-lg border border-rose-300 px-4 py-2.5 text-sm font-bold text-rose-700 disabled:opacity-50">Reject</button>
                        </>
                      )}
                      {selectedProduct.status === "APPROVED" && (
                        <button type="button" disabled={busy} onClick={() => void submitDecision("PUBLISH")} className="rounded-lg bg-[#08205B] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{busy ? "Publishing…" : "Publish after eligibility checks"}</button>
                      )}
                      {selectedProduct.status === "LIVE" && <p className="text-sm font-semibold text-emerald-700">Verified and published</p>}
                    </div>
                  )}
                </div>
              </article>
            ) : (
              <div className="flex min-h-72 items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
                Select a product to inspect its complete submission and images.
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return <div className="min-w-0"><dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</dt><dd className="mt-1 break-words text-sm text-slate-800">{value}</dd></div>;
}

function formatPrice(value: string | number | null, currency: string | null) {
  if (value === null || currency === null) return "Not configured";
  return `${currency} ${(Number(value) / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function AdminProductsPage() {
  return <ProtectedRoute roles={["SUPER_ADMIN"]}><ProductManagementPage /></ProtectedRoute>;
}
