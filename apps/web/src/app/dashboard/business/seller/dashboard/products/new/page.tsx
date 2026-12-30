'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { api, type MarketplaceProductCategory, type SellerApplication, type SellerProductMedia } from '@/lib/api';
import { flattenMarketplaceCategories } from '@/lib/marketplace-categories';
import {
  SellerProductAttributeFields,
  type SellerProductAttributeOption,
} from '@/components/seller-product-attribute-fields';
import { priceInputToMinorUnits } from '@/lib/seller-products';
import {
  generateProductVariantCombinations,
  iterateProductVariantCombinations,
} from '@/lib/marketplace-product-variants';

export default function NewSellerProductPage() {
  const router = useRouter();
  const [categories, setCategories] = useState<MarketplaceProductCategory[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [categoriesError, setCategoriesError] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [currency, setCurrency] = useState<'NGN' | 'USD'>('NGN');
  const [attributes, setAttributes] = useState<SellerProductAttributeOption[]>([]);
  const [attributesLoading, setAttributesLoading] = useState(false);
  const [attributesError, setAttributesError] = useState('');
  const [attributeSelections, setAttributeSelections] = useState<Record<string, string[]>>({});
  const [attributeTextValues, setAttributeTextValues] = useState<Record<string, string>>({});
  const [includedAttributeIds, setIncludedAttributeIds] = useState<string[]>([]);
  const [requiredStatuses, setRequiredStatuses] = useState<Record<string, boolean>>({});
  const [variantDrafts, setVariantDrafts] = useState<Record<string, {
    sku: string;
    price: string;
    stock: string;
    imageMediaId: string;
    include: boolean;
  }>>({});
  const [bulkVariantPrice, setBulkVariantPrice] = useState('');
  const [bulkVariantStock, setBulkVariantStock] = useState('0');
  const [appliedBulkVariantPrice, setAppliedBulkVariantPrice] = useState<string | null>(null);
  const [appliedBulkVariantStock, setAppliedBulkVariantStock] = useState<string | null>(null);
  const [variantPage, setVariantPage] = useState(0);
  const [sellerApplication, setSellerApplication] = useState<SellerApplication | null>(null);
  const [imageUrl, setImageUrl] = useState('');
  const [images, setImages] = useState<File[]>([]);
  const [media, setMedia] = useState<SellerProductMedia[]>([]);
  const [createdProductId, setCreatedProductId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const variantGeneration = useMemo(
    () => generateProductVariantCombinations(attributes, attributeSelections, variantPage),
    [attributes, attributeSelections, variantPage],
  );

  const canUseBulkVariantControls =
    sellerApplication?.onboarding_status === 'APPROVED' &&
    sellerApplication?.kyc_status === 'VERIFIED';

  useEffect(() => {
    let active = true;

    api.getSellerApplication()
      .then((application) => {
        if (active) setSellerApplication(application);
      })
      .catch(() => {
        if (active) setSellerApplication(null);
      });

    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    let active = true;
    api.marketplaceCategories().then(
      (result) => {
        if (active) setCategories(Array.isArray(result) ? result : []);
      },
      (reason: unknown) => {
        if (active) {
          setCategoriesError(
            reason instanceof Error ? reason.message : 'Unable to load product categories.',
          );
        }
      },
    ).finally(() => {
      if (active) setCategoriesLoading(false);
    });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (!categoryId) {
      setAttributes([]);
      setAttributeSelections({});
      setAttributeTextValues({});
      setIncludedAttributeIds([]);
      setRequiredStatuses({});
      setAttributesLoading(false);
      setAttributesError('');
      return () => { active = false; };
    }

    setAttributesLoading(true);
    setAttributesError('');
    api.marketplaceCategoryAttributes(categoryId)
      .then(async (categoryAttributes) => Promise.all(
        categoryAttributes.map(async (attribute) => ({
          ...attribute,
          values: await api.marketplaceAttributeValues(attribute.id),
        })),
      ))
      .then((loadedAttributes) => {
        if (!active) return;
        setAttributes(loadedAttributes);
        setAttributeSelections({});
        setAttributeTextValues({});
        setIncludedAttributeIds(
          loadedAttributes
            .filter((attribute) => attribute.required_locked)
            .map((attribute) => attribute.id),
        );
        setRequiredStatuses(Object.fromEntries(
          loadedAttributes.map((attribute) => [
            attribute.id,
            attribute.required_locked || attribute.required,
          ]),
        ));
        setVariantDrafts({});
      })
      .catch((reason: unknown) => {
        if (active) {
          setAttributesError(reason instanceof Error ? reason.message : 'Unable to load category attributes.');
          setAttributes([]);
        }
      })
      .finally(() => {
        if (active) setAttributesLoading(false);
      });

    return () => { active = false; };
  }, [categoryId]);

  function toggleAttributeIncluded(attributeId: string, included: boolean) {
    const attribute = attributes.find((item) => item.id === attributeId);
    if (!attribute || attribute.required_locked) return;

    setIncludedAttributeIds((current) => included
      ? Array.from(new Set([...current, attributeId]))
      : current.filter((id) => id !== attributeId));
  }

  function updateAttributeRequired(attributeId: string, required: boolean) {
    const attribute = attributes.find((item) => item.id === attributeId);
    if (!attribute || attribute.required_locked) return;

    setRequiredStatuses((current) => ({
      ...current,
      [attributeId]: required,
    }));
  }

  function updateAttributeSelection(attributeId: string, valueIds: string[], value: string) {
    setVariantPage(0);
    setAttributeSelections((current) => {
      const next = { ...current };
      if (valueIds.length) next[attributeId] = valueIds;
      else delete next[attributeId];
      return next;
    });
    setAttributeTextValues((current) => {
      const next = { ...current };
      if (value) next[attributeId] = value;
      else delete next[attributeId];
      return next;
    });
  }

  function getVariantDraft(key: string, index: bigint) {
    return variantDrafts[key] ?? {
      sku: `variant-${(index + 1n).toString().padStart(3, '0')}`,
      price: appliedBulkVariantPrice ?? price,
      stock: appliedBulkVariantStock ?? '0',
      imageMediaId: '',
      include: true,
    };
  }

  function updateVariantDraft(
    key: string,
    index: bigint,
    update: Partial<ReturnType<typeof getVariantDraft>>,
  ) {
    setVariantDrafts((current) => ({
      ...current,
      [key]: { ...(current[key] ?? getVariantDraft(key, index)), ...update },
    }));
  }

  function applyBulkVariantValues() {
    if (bulkVariantPrice.trim()) {
      setAppliedBulkVariantPrice(bulkVariantPrice);
    }
    setAppliedBulkVariantStock(bulkVariantStock);

    setVariantDrafts((current) =>
      Object.fromEntries(
        Object.entries(current).map(([key, draft]) => [
          key,
          {
            ...draft,
            ...(bulkVariantPrice.trim() ? { price: bulkVariantPrice } : {}),
            stock: bulkVariantStock,
          },
        ]),
      ),
    );
  }


  async function submitProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');

    const priceMinor = priceInputToMinorUnits(price);
    if (!categoryId || priceMinor === null) {
      setError('Choose a category and enter a valid, non-negative price.');
      return;
    }
    if (attributesLoading) {
      setError('Wait for category attributes to finish loading before creating the draft.');
      return;
    }
    if (attributesError) {
      setError('Category attributes could not be loaded. Retry before creating this draft.');
      return;
    }

    // Validate every included combination without retaining the full set in memory.
    const seenSkus = new Set<string>();

    let validationIndex = 0n;
    for (const combination of iterateProductVariantCombinations(attributes, attributeSelections)) {
      const draft = getVariantDraft(combination.key, validationIndex);
      validationIndex += 1n;
      if (!draft.include) continue;

      const normalizedSku = draft.sku.trim().toLowerCase();
      const variantPriceMinor = priceInputToMinorUnits(draft.price);
      const stock = Number(draft.stock);

      if (!normalizedSku || variantPriceMinor === null) {
        setError('Enter a unique SKU and valid price for every included variant.');
        return;
      }
      if (seenSkus.has(normalizedSku)) {
        setError('Each generated variant must have a unique SKU.');
        return;
      }
      seenSkus.add(normalizedSku);

      if (!Number.isSafeInteger(stock) || stock < 0 || stock > 2147483647) {
        setError('Variant stock must be a non-negative whole number within the supported limit.');
        return;
      }
    }

    setSaving(true);
    try {
      const product = await api.createSellerProduct({
        categoryId,
        name: name.trim(),
        description: description.trim(),
        priceMinor,
        currency,
        imageUrl: imageUrl.trim() || null,
      });
      setCreatedProductId(product.id);

      const assignments = attributes
        .filter((attribute) =>
          attribute.required_locked || includedAttributeIds.includes(attribute.id),
        )
        .map((attribute) => ({
          attributeId: attribute.id,
          required: attribute.required_locked ||
            (requiredStatuses[attribute.id] ?? attribute.required),
          valueIds: attributeSelections[attribute.id] ?? [],
          ...(attribute.attribute_type === 'TEXT' ||
          attribute.attribute_type === 'NUMBER' ||
          attribute.attribute_type === 'BOOLEAN'
            ? { value: attributeTextValues[attribute.id] ?? '' }
            : {}),
        }));

      if (assignments.length) {
        try {
          await api.replaceSellerProductAttributes(product.id, assignments);
        } catch (reason) {
          setError(
            `Draft created, but attributes could not be saved: ${
              reason instanceof Error ? reason.message : 'Please continue in product editing.'
            }`,
          );
          return;
        }
      }

      if (images.length) {
        try {
          const uploadedMedia = await api.uploadSellerProductMedia(product.id, images);
          setMedia(uploadedMedia);
        } catch (reason) {
          setError(
            `Draft created, but image upload failed: ${
              reason instanceof Error ? reason.message : 'Please upload the images from product editing.'
            }`,
          );
          return;
        }
      }

      let globalIndex = 0n;
      for (const combination of iterateProductVariantCombinations(attributes, attributeSelections)) {
        const draft = getVariantDraft(combination.key, globalIndex);
        globalIndex += 1n;
        if (!draft.include) continue;

        try {
          const variant = await api.createSellerProductVariant(product.id, {
            sku: draft.sku.trim(),
            priceMinor: priceInputToMinorUnits(draft.price)!,
            currency,
            attributeValues: combination.attributeValues,
            imageMediaId: draft.imageMediaId || null,
          });
          await api.setSellerVariantInventory(product.id, variant.id, Number(draft.stock));
        } catch (reason) {
          setError(
            `Draft saved, but variant ${draft.sku.trim()} could not be fully saved: ${
              reason instanceof Error ? reason.message : 'Continue setup in product editing.'
            }`,
          );
          return;
        }
      }

      router.push(`/dashboard/business/seller/dashboard/products/${encodeURIComponent(product.id)}`);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : 'Unable to create the product.',
      );
    } finally {
      setSaving(false);
    }
  }


  function selectImages(event: React.ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files ?? []);
    event.target.value = '';
    const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
    const invalid = selected.find((file) => !allowedTypes.has(file.type));
    const oversized = selected.find((file) => file.size > 50 * 1024 * 1024);
    if (invalid) {
      setError(`${invalid.name} is not a supported image format.`);
      return;
    }
    if (oversized) {
      setError(`${oversized.name} exceeds the 50 MB file limit.`);
      return;
    }
    if (images.length + selected.length > 10) {
      setError('A product can have at most 10 media files.');
      return;
    }
    setImages((current) => [...current, ...selected]);
    setError('');
  }

  function removeImage(indexToRemove: number) {
    setImages((current) => current.filter((_, index) => index !== indexToRemove));
  }

  return (
    <section className="mx-auto max-w-3xl space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-[#2F80ED]">Seller products</p>
        <h1 className="mt-1 text-2xl font-bold text-[#08205B]">Add New Product</h1>
        <p className="mt-2 text-sm text-slate-600">Create a product listing for your store.</p>
      </div>

      {categoriesError && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {categoriesError}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </p>
      )}
      {createdProductId && (
        <Link
          href={`/dashboard/business/seller/dashboard/products/${encodeURIComponent(createdProductId)}`}
          className="inline-flex text-sm font-semibold text-[#2F80ED] hover:underline"
        >
          Open the saved draft to finish product setup
        </Link>
      )}

      <form onSubmit={submitProduct} className="space-y-5 rounded-lg border border-slate-200 bg-white p-6">
        <label className="block text-sm font-medium text-slate-700">
          Product name
          <input
            required
            maxLength={200}
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2"
          />
        </label>

        <section className="space-y-3 rounded-md border border-slate-200 p-4">
          <div>
            <h2 className="text-sm font-semibold text-[#08205B]">Category attributes</h2>
            <p className="mt-1 text-xs text-slate-500">Configured values are loaded for the selected category. Required fields must be completed before submission for verification.</p>
          </div>
          {attributesLoading ? (
            <p role="status" className="text-sm text-slate-500">Loading category attributes...</p>
          ) : attributesError ? (
            <p role="alert" className="text-sm text-red-700">{attributesError}</p>
          ) : attributes.length ? (
            <SellerProductAttributeFields
              attributes={attributes}
              valueIds={attributeSelections}
              values={attributeTextValues}
              includedAttributeIds={includedAttributeIds}
              requiredStatuses={requiredStatuses}
              onChange={updateAttributeSelection}
              onToggleIncluded={toggleAttributeIncluded}
              onRequiredChange={updateAttributeRequired}
            />
          ) : (
            <p className="text-sm text-slate-500">
              {categoryId ? 'No attributes are configured for this category.' : 'Choose a category to load its attributes.'}
            </p>
          )}
        </section>

        <section className="space-y-4 rounded-md border border-slate-200 p-4">
          <div>
            <h2 className="text-sm font-semibold text-[#08205B]">Variant combinations</h2>
            <p className="mt-1 text-xs text-slate-500">
              Values selected for category attributes marked as variant-defining generate combinations automatically. Remove combinations you do not sell; each included combination gets its own SKU, price, and stock.
            </p>
          </div>
          {variantGeneration.totalCount > 0n ? (
            <>
{canUseBulkVariantControls && (
              <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
                <label className="text-xs font-semibold text-slate-600">
                  Bulk price
                  <input type="number" min="0" step="0.01" value={bulkVariantPrice} onChange={(event) => setBulkVariantPrice(event.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-normal" placeholder="Leave unchanged" />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Bulk stock
                  <input type="number" min="0" step="1" value={bulkVariantStock} onChange={(event) => setBulkVariantStock(event.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-normal" />
                </label>
                <button type="button" onClick={applyBulkVariantValues} className="self-end rounded-md border border-[#08205B] px-3 py-2 text-xs font-semibold text-[#08205B]">Apply to all</button>
              </div>
              )}
              <p className="text-xs text-slate-500">
                Showing { (variantGeneration.startIndex + 1n).toString() }–{ (variantGeneration.startIndex + BigInt(variantGeneration.combinations.length)).toString() }
                {' '}of {variantGeneration.totalCount.toString()} combinations.
              </p>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={variantPage === 0}
                  onClick={() => setVariantPage((current) => Math.max(0, current - 1))}
                  className="rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold disabled:opacity-40"
                >
                  Previous
                </button>
                <span className="text-xs text-slate-600">
                  Page {variantPage + 1} of {variantGeneration.pageCount.toString()}
                </span>
                <button
                  type="button"
                  disabled={BigInt(variantPage + 1) >= variantGeneration.pageCount}
                  onClick={() => setVariantPage((current) => current + 1)}
                  className="rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold disabled:opacity-40"
                >
                  Next
                </button>
              </div>
              <div className="space-y-3">
                {variantGeneration.combinations.map((combination, index) => {
                  const globalIndex = variantGeneration.startIndex + BigInt(index);
                  const draft = getVariantDraft(combination.key, globalIndex);
                  const label = combination.attributeValues.map((selection) => {
                    const attribute = attributes.find((item) => item.id === selection.attributeId);
                    const value = attribute?.values.find((item) => item.id === selection.valueId);
                    return `${attribute?.name ?? 'Option'}: ${value?.value ?? 'Unknown'}`;
                  }).join(' · ');
                  return (
                    <div key={combination.key} className="grid gap-3 rounded-md border border-slate-200 p-3 sm:grid-cols-2 lg:grid-cols-[minmax(12rem,1.4fr)_1fr_1fr_8rem_auto]">
                      <label className="flex items-start gap-2 text-xs font-semibold text-slate-700">
                        <input type="checkbox" checked={draft.include} onChange={(event) => updateVariantDraft(combination.key, globalIndex, { include: event.target.checked })} />
                        <span>{label}</span>
                      </label>
                      <label className="text-xs font-semibold text-slate-600">SKU<input value={draft.sku} onChange={(event) => updateVariantDraft(combination.key, globalIndex, { sku: event.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 text-sm font-normal" /></label>
                      <label className="text-xs font-semibold text-slate-600">Price<input type="number" min="0" step="0.01" value={draft.price} onChange={(event) => updateVariantDraft(combination.key, globalIndex, { price: event.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 text-sm font-normal" /></label>
                      <label className="text-xs font-semibold text-slate-600">Stock<input type="number" min="0" step="1" value={draft.stock} onChange={(event) => updateVariantDraft(combination.key, globalIndex, { stock: event.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 text-sm font-normal" /></label>
                      <label className="text-xs font-semibold text-slate-600 sm:col-span-2 lg:col-span-2">
                        Variant image <span className="font-normal">(optional)</span>
                        <select
                          value={draft.imageMediaId}
                          onChange={(event) => updateVariantDraft(combination.key, globalIndex, { imageMediaId: event.target.value })}
                          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm font-normal"
                        >
                          <option value="">Use primary product image</option>
                          {media.filter((item) => item.mediaType === 'IMAGE').map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.altText || item.mimeType} · {item.id.slice(0, 8)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <span className="self-center text-xs text-slate-500">{draft.include ? 'Included' : 'Removed'}</span>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-500">Select values for one or more variant-defining attributes to generate combinations.</p>
          )}
        </section>

        <label className="block text-sm font-medium text-slate-700">
          Category
          <select
            required
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
            disabled={categoriesLoading || categories.length === 0}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2"
          >
            <option value="">
              {categoriesLoading ? 'Loading categories...' : 'Select a category'}
            </option>
            {flattenMarketplaceCategories(categories).map(({ category, depth }) => (
              <option key={category.id} value={category.id}>
                {`${"— ".repeat(depth)}${category.name}`}
              </option>
            ))}
          </select>
          {!categoriesLoading && !categoriesError && categories.length === 0 && (
            <span className="mt-1 block text-xs text-amber-700">No active product categories are available.</span>
          )}
        </label>

        <label className="block text-sm font-medium text-slate-700">
          Description
          <textarea
            required
            maxLength={10000}
            rows={5}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2"
          />
        </label>

        <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
          <label className="block text-sm font-medium text-slate-700">
            Price
            <input
              required
              type="number"
              min="0"
              step="0.01"
              value={price}
              onChange={(event) => setPrice(event.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2"
            />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Currency
            <select
              value={currency}
              onChange={(event) => {
                if (event.target.value === 'NGN' || event.target.value === 'USD') {
                  setCurrency(event.target.value);
                }
              }}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2"
            >
              <option value="NGN">NGN</option>
              <option value="USD">USD</option>
            </select>
          </label>
        </div>

        <label className="block text-sm font-medium text-slate-700">
          Image URL <span className="font-normal text-slate-500">(optional)</span>
          <input
            type="url"
            value={imageUrl}
            onChange={(event) => setImageUrl(event.target.value)}
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2"
          />
        </label>

        <label className="block text-sm font-medium text-slate-700">
          Product images <span className="font-normal text-slate-500">(up to 10)</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            multiple
            onChange={selectImages}
            className="mt-1 block w-full text-sm text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-[#F4F7FB] file:px-3 file:py-2 file:font-semibold file:text-[#08205B]"
          />
          {images.length > 0 && (
            <ul className="mt-2 space-y-1 text-xs text-slate-500">
              {images.map((image, index) => (
                <li key={`${image.name}-${image.lastModified}-${index}`} className="flex items-center justify-between gap-2">
                  <span className="truncate">{image.name}</span>
                  <button type="button" onClick={() => removeImage(index)} className="shrink-0 text-red-600 hover:underline">
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </label>

        <div className="flex flex-wrap gap-3">
          <button
            type="submit"
            disabled={saving || createdProductId !== null || categoriesLoading || categories.length === 0}
            className="rounded-md bg-[#08205B] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {saving ? 'Creating product...' : createdProductId ? 'Draft created' : 'Create product'}
          </button>
          <Link
            href="/dashboard/business/seller/dashboard/products"
            className="rounded-md border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700"
          >
            Cancel
          </Link>
        </div>
      </form>
    </section>
  );
}
