'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ApiError,
  api,
  type MarketplaceProductCategory,
  type SellerApplication,
  type SellerProduct,
  type SellerProductAttributeAssignment,
  type SellerProductInventory,
  type SellerProductMedia,
  type SellerProductVariant,
} from '@/lib/api';
import { priceInputToMinorUnits } from '@/lib/seller-products';
import { flattenMarketplaceCategories } from '@/lib/marketplace-categories';
import {
  generateProductVariantCombinations,
  iterateProductVariantCombinations,
  variantCombinationKey,
} from '@/lib/marketplace-product-variants';
import {
  SellerProductAttributeFields,
  type SellerProductAttributeOption,
} from '@/components/seller-product-attribute-fields';

type AttributeOptions = SellerProductAttributeOption;

type Currency = 'NGN' | 'USD';

function messageFrom(reason: unknown, fallback: string) {
  return reason instanceof Error ? reason.message : fallback;
}

function isNotFound(reason: unknown) {
  return reason instanceof ApiError && reason.status === 404;
}

function minorUnitsToInput(value: number | string | null) {
  if (value === null) return '';
  const amount = Number(value);
  return Number.isFinite(amount) ? (amount / 100).toFixed(2) : '';
}

function formatPrice(value: number, currency: string) {
  return new Intl.NumberFormat('en-NG', { style: 'currency', currency }).format(value / 100);
}

export default function EditSellerProductPage({
  params,
}: {
  params: { productId: string };
}) {
  const productId = decodeURIComponent(params.productId);
  const [product, setProduct] = useState<SellerProduct | null>(null);
  const [categories, setCategories] = useState<MarketplaceProductCategory[]>([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [price, setPrice] = useState('');
  const [currency, setCurrency] = useState<Currency>('NGN');
  const [imageUrl, setImageUrl] = useState('');
  const [attributes, setAttributes] = useState<AttributeOptions[]>([]);
  const [attributesLoading, setAttributesLoading] = useState(true);
  const [attributeSelections, setAttributeSelections] = useState<Record<string, string[]>>({});
  const [attributeTextValues, setAttributeTextValues] = useState<Record<string, string>>({});
  const [includedAttributeIds, setIncludedAttributeIds] = useState<string[]>([]);
  const [requiredStatuses, setRequiredStatuses] = useState<Record<string, boolean>>({});
  const [customerSelectionSettings, setCustomerSelectionSettings] = useState<
    Record<string, { customerSelectable: boolean; customerSelectionRequired: boolean }>
  >({});
  const [variants, setVariants] = useState<SellerProductVariant[]>([]);
  const [variantsLoading, setVariantsLoading] = useState(true);
  const [inventory, setInventory] = useState<SellerProductInventory | null>(null);
  const [variantInventory, setVariantInventory] = useState<Record<string, SellerProductInventory | null>>({});
  const [stockInputs, setStockInputs] = useState<Record<string, string>>({});
  const [media, setMedia] = useState<SellerProductMedia[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [loading, setLoading] = useState(true);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [savingProduct, setSavingProduct] = useState(false);
  const [savingAttributes, setSavingAttributes] = useState(false);
  const [savingVariant, setSavingVariant] = useState(false);
  const [savingStock, setSavingStock] = useState<string | null>(null);
  const [savingMedia, setSavingMedia] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [attributesDirty, setAttributesDirty] = useState(false);
  const [sku, setSku] = useState('');
  const [variantPrice, setVariantPrice] = useState('');
  const [variantCurrency, setVariantCurrency] = useState<Currency>('NGN');
  const [variantValueIds, setVariantValueIds] = useState<Record<string, string>>({});
  const [variantImageMediaId, setVariantImageMediaId] = useState('');
  const [generatedVariantDrafts, setGeneratedVariantDrafts] = useState<Record<string, {
    sku: string;
    price: string;
    currency: Currency;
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
  const [savingCombinations, setSavingCombinations] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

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
    api.getSellerProduct(productId)
      .then((loadedProduct) => {
        if (!active) return;
        setProduct(loadedProduct);
        setName(loadedProduct.name);
        setDescription(loadedProduct.description);
        setCategoryId(loadedProduct.category_id);
        setPrice(minorUnitsToInput(loadedProduct.price_minor));
        if (loadedProduct.currency === 'NGN' || loadedProduct.currency === 'USD') {
          setCurrency(loadedProduct.currency);
          setVariantCurrency(loadedProduct.currency);
        }
        setImageUrl(loadedProduct.image_url ?? '');
      })
      .catch((reason: unknown) => {
        if (active) setError(messageFrom(reason, 'Unable to load this product.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [productId]);

  useEffect(() => {
    let active = true;
    api.marketplaceCategories().then(
      (result) => {
        if (active) setCategories(Array.isArray(result) ? result : []);
      },
      (reason: unknown) => {
        if (active) setError(messageFrom(reason, 'Unable to load product categories.'));
      },
    ).finally(() => {
      if (active) setCategoriesLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const productCategoryId = product?.category_id;
  useEffect(() => {
    if (!productCategoryId) return;
    let active = true;
    setAttributesLoading(true);
    Promise.all([
      api.marketplaceCategoryAttributes(productCategoryId),
      api.getSellerProductAttributes(productId),
    ])
      .then(async ([categoryAttributes, assignments]) => {
        const options = await Promise.all(
          categoryAttributes.map(async (attribute) => ({
            ...attribute,
            values: await api.marketplaceAttributeValues(attribute.id),
          })),
        );
        if (!active) return;
        setAttributes(options);
        const assigned = assignmentSelections(assignments, options);
        setAttributeSelections(assigned);
        setIncludedAttributeIds(Array.from(new Set([
          ...assignments.map((assignment) => assignment.attributeId),
          ...options
            .filter((attribute) => attribute.required_locked)
            .map((attribute) => attribute.id),
        ])));
        setRequiredStatuses(Object.fromEntries(
          options.map((attribute) => {
            const assignment = assignments.find(
              (item) => item.attributeId === attribute.id,
            );

            return [
              attribute.id,
              attribute.required_locked || (
                assignment ? assignment.required : attribute.required
              ),
            ];
          }),
        ));
        setCustomerSelectionSettings(Object.fromEntries(
          assignments.map((assignment) => [
            assignment.attributeId,
            {
              customerSelectable: assignment.customerSelectable ?? false,
              customerSelectionRequired: assignment.customerSelectionRequired ?? false,
            },
          ]),
        ));
        setAttributeTextValues(Object.fromEntries(
          assignments
            .filter((assignment) => assignment.textValue)
            .map((assignment) => [assignment.attributeId, assignment.textValue ?? '']),
        ));
        setAttributesDirty(false);
      })
      .catch((reason: unknown) => {
        if (active) setError(messageFrom(reason, 'Unable to load configured product attributes.'));
      })
      .finally(() => {
        if (active) setAttributesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [productCategoryId, productId]);

  useEffect(() => {
    if (!product) return;
    let active = true;
    api.getSellerProductVariants(productId)
      .then((result) => {
        if (active) setVariants(Array.isArray(result) ? result : []);
      })
      .catch((reason: unknown) => {
        if (active) setError(messageFrom(reason, 'Unable to load product variants.'));
      })
      .finally(() => {
        if (active) setVariantsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [product, productId]);

  useEffect(() => {
    if (!product || variantsLoading) return;
    let active = true;
    if (variants.length === 0) {
      api.getSellerProductInventory(productId).then(
        (result) => {
          if (active) {
            setInventory(result);
            setStockInputs((current) => ({ ...current, simple: String(result.onHandQuantity) }));
          }
        },
        (reason: unknown) => {
          if (!active) return;
          if (isNotFound(reason)) {
            setInventory(null);
            setStockInputs((current) => ({ ...current, simple: '0' }));
          } else {
            setError(messageFrom(reason, 'Unable to load product inventory.'));
          }
        },
      );
    } else {
      Promise.all(
        variants.map((variant) =>
          api.getSellerVariantInventory(productId, variant.id).then(
            (result) => [variant.id, result] as const,
            (reason: unknown) => {
              if (isNotFound(reason)) return [variant.id, null] as const;
              throw reason;
            },
          ),
        ),
      ).then((entries) => {
        if (!active) return;
        setVariantInventory(Object.fromEntries(entries));
        setStockInputs((current) => ({
          ...current,
          ...Object.fromEntries(entries.map(([id, value]) => [id, String(value?.onHandQuantity ?? 0)])),
        }));
      }).catch((reason: unknown) => {
        if (active) setError(messageFrom(reason, 'Unable to load variant inventory.'));
      });
    }
    return () => {
      active = false;
    };
  }, [product, productId, variants, variantsLoading]);

  useEffect(() => {
    if (!product) return;
    let active = true;
    api.getSellerProductMedia(productId).then(
      (result) => {
        if (active) setMedia(Array.isArray(result) ? result : []);
      },
      (reason: unknown) => {
        if (active) setError(messageFrom(reason, 'Unable to load product images.'));
      },
    );
    return () => {
      active = false;
    };
  }, [product, productId]);

  const selectedAttributeIds = useMemo(
    () => attributes
      .filter((attribute) =>
        attribute.variant_defining &&
        attributeSelections[attribute.id]?.length,
      )
      .map((attribute) => attribute.id),
    [attributes, attributeSelections],
  );
  const variantGeneration = useMemo(
    () => generateProductVariantCombinations(attributes, attributeSelections, variantPage),
    [attributes, attributeSelections, variantPage],
  );

  function toggleAttributeIncluded(attributeId: string, included: boolean) {
    const attribute = attributes.find((item) => item.id === attributeId);
    if (!attribute || attribute.required_locked) return;

    setIncludedAttributeIds((current) => included
      ? Array.from(new Set([...current, attributeId]))
      : current.filter((id) => id !== attributeId));
    setAttributesDirty(true);
  }

  function updateAttributeRequired(attributeId: string, required: boolean) {
    const attribute = attributes.find((item) => item.id === attributeId);
    if (!attribute || attribute.required_locked) return;

    setRequiredStatuses((current) => ({
      ...current,
      [attributeId]: required,
    }));
    setAttributesDirty(true);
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
    setAttributesDirty(true);
  }

  async function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    const priceMinor = price.trim() ? priceInputToMinorUnits(price) : null;
    if (!name.trim() || !description.trim()) {
      setError('Product name and description are required.');
      return;
    }
    if (price.trim() && priceMinor === null) {
      setError('Enter a valid, non-negative product price.');
      return;
    }
    if (variants.length === 0 && priceMinor !== null && currency !== 'NGN' && currency !== 'USD') {
      setError('Choose a supported currency.');
      return;
    }

    setSavingProduct(true);
    try {
      const payload = {
        categoryId,
        name: name.trim(),
        description: description.trim(),
        imageUrl: imageUrl.trim() || null,
        ...(variants.length === 0 && priceMinor !== null ? { priceMinor, currency } : {}),
      };
      const updated = await api.updateSellerProduct(productId, payload);
      setProduct(updated);
      setCategoryId(updated.category_id);
      setPrice(minorUnitsToInput(updated.price_minor));
      setNotice('Product details saved.');
    } catch (reason) {
      setError(messageFrom(reason, 'Unable to save product details.'));
    } finally {
      setSavingProduct(false);
    }
  }

  async function saveAttributes() {
    setSavingAttributes(true);
    setError('');
    setNotice('');
    try {
      const selection = attributes
        .filter((attribute) =>
          attribute.required_locked || includedAttributeIds.includes(attribute.id),
        )
        .map((attribute) => ({
          attributeId: attribute.id,
          required: attribute.required_locked ||
            (requiredStatuses[attribute.id] ?? attribute.required),
          valueIds: attributeSelections[attribute.id] ?? [],
          customerSelectable:
            !attribute.variant_defining &&
            ['SELECT', 'MULTI_SELECT'].includes(attribute.attribute_type) &&
            (customerSelectionSettings[attribute.id]?.customerSelectable ?? false),
          customerSelectionRequired:
            !attribute.variant_defining &&
            ['SELECT', 'MULTI_SELECT'].includes(attribute.attribute_type) &&
            (customerSelectionSettings[attribute.id]?.customerSelectable ?? false) &&
            (customerSelectionSettings[attribute.id]?.customerSelectionRequired ?? false),
          ...(attribute.attribute_type === 'TEXT' ||
          attribute.attribute_type === 'NUMBER' ||
          attribute.attribute_type === 'BOOLEAN'
            ? { value: attributeTextValues[attribute.id] ?? '' }
            : {}),
        }));
      const result = await api.replaceSellerProductAttributes(productId, selection);
      setAttributeSelections(assignmentSelections(result, attributes));
      setIncludedAttributeIds(Array.from(new Set([
        ...result.map((assignment) => assignment.attributeId),
        ...attributes
          .filter((attribute) => attribute.required_locked)
          .map((attribute) => attribute.id),
      ])));
      setRequiredStatuses(Object.fromEntries(
        attributes.map((attribute) => {
          const assignment = result.find(
            (item) => item.attributeId === attribute.id,
          );

          return [
            attribute.id,
            attribute.required_locked || (
              assignment ? assignment.required : attribute.required
            ),
          ];
        }),
      ));
      setCustomerSelectionSettings(Object.fromEntries(
        result.map((assignment) => [
          assignment.attributeId,
          {
            customerSelectable: assignment.customerSelectable ?? false,
            customerSelectionRequired: assignment.customerSelectionRequired ?? false,
          },
        ]),
      ));
      setAttributesDirty(false);
      setNotice('Configured attributes saved.');
    } catch (reason) {
      setError(messageFrom(reason, 'Unable to save product attributes.'));
    } finally {
      setSavingAttributes(false);
    }
  }

  function getGeneratedVariantDraft(
    combination: { key: string },
    index: bigint,
    existingVariant?: SellerProductVariant | null,
  ) {
    const saved = generatedVariantDrafts[combination.key];
    if (saved) return saved;

    const existing = existingVariant === undefined
      ? variants.find((variant) => variantCombinationKey(variant.attributeValues) === combination.key)
      : existingVariant;

    return {
      sku: existing?.sku ?? `${productId.slice(0, 8)}-${(index + 1n).toString().padStart(3, '0')}`,
      price: appliedBulkVariantPrice !== null
        ? appliedBulkVariantPrice
        : existing
          ? minorUnitsToInput(existing.priceMinor)
          : minorUnitsToInput(product?.price_minor ?? null),
      currency: existing?.currency ?? currency,
      stock: appliedBulkVariantStock !== null
        ? appliedBulkVariantStock
        : existing
          ? stockInputs[existing.id] ?? '0'
          : '0',
      imageMediaId: existing?.imageMediaId ?? '',
      include: existing?.enabled ?? true,
    };
  }

  function updateGeneratedVariantDraft(
    key: string,
    index: bigint,
    update: Partial<ReturnType<typeof getGeneratedVariantDraft>>,
  ) {
    setGeneratedVariantDrafts((current) => ({
      ...current,
      [key]: {
        ...(current[key] ?? getGeneratedVariantDraft({ key }, index)),
        ...update,
      },
    }));
  }

  function applyBulkVariantValues() {
    if (bulkVariantPrice.trim()) {
      setAppliedBulkVariantPrice(bulkVariantPrice);
    }
    setAppliedBulkVariantStock(bulkVariantStock);

    setGeneratedVariantDrafts((current) =>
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

  async function saveGeneratedCombinations() {
    if (attributesDirty) {
      setError('Save configured product attributes before generating variants.');
      return;
    }

    const existingByKey = new Map(
      variants.map((variant) => [
        variantCombinationKey(variant.attributeValues),
        variant,
      ]),
    );

    // Validate every included combination before making any API changes.
    const seenSkus = new Set<string>();
    let validationIndex = 0n;

    for (const combination of iterateProductVariantCombinations(attributes, attributeSelections)) {
      const existing = existingByKey.get(combination.key);
      const draft = getGeneratedVariantDraft(combination, validationIndex, existing);
      validationIndex += 1n;

      if (!draft.include) continue;

      const normalizedSku = draft.sku.trim().toLowerCase();
      if (!normalizedSku || priceInputToMinorUnits(draft.price) === null) {
        setError('Enter a unique SKU and valid price for every included variant.');
        return;
      }
      if (seenSkus.has(normalizedSku)) {
        setError('Each generated variant must have a unique SKU.');
        return;
      }
      seenSkus.add(normalizedSku);

      const stock = Number(draft.stock);
      if (!Number.isSafeInteger(stock) || stock < 0 || stock > 2147483647) {
        setError('Variant stock must be a non-negative whole number within the supported limit.');
        return;
      }
    }

    setSavingCombinations(true);
    setError('');
    setNotice('');
    let updatedVariants = [...variants];

    try {
      let saveIndex = 0n;

      for (const combination of iterateProductVariantCombinations(attributes, attributeSelections)) {
        const existing = existingByKey.get(combination.key);
        const draft = getGeneratedVariantDraft(combination, saveIndex, existing);
        saveIndex += 1n;

        if (!draft.include) {
          if (existing?.enabled) {
            const disabled = await api.updateSellerProductVariant(
              productId,
              existing.id,
              { enabled: false },
            );
            updatedVariants = updatedVariants.map((variant) =>
              variant.id === disabled.id ? disabled : variant,
            );
            setVariants(updatedVariants);
          }
          continue;
        }

        const priceMinor = priceInputToMinorUnits(draft.price);
        if (priceMinor === null) {
          throw new Error(`Invalid price for variant ${draft.sku}.`);
        }

        const payload = {
          sku: draft.sku.trim(),
          priceMinor,
          currency: draft.currency,
          enabled: true,
          imageMediaId: draft.imageMediaId || null,
          attributeValues: combination.attributeValues,
        };

        const savedVariant = existing
          ? await api.updateSellerProductVariant(productId, existing.id, payload)
          : await api.createSellerProductVariant(productId, payload);

        const savedInventory = await api.setSellerVariantInventory(
          productId,
          savedVariant.id,
          Number(draft.stock),
        );

        updatedVariants = existing
          ? updatedVariants.map((variant) =>
              variant.id === savedVariant.id ? savedVariant : variant,
            )
          : [...updatedVariants, savedVariant];

        setVariants(updatedVariants);
        setVariantInventory((current) => ({
          ...current,
          [savedVariant.id]: savedInventory,
        }));
        setStockInputs((current) => ({
          ...current,
          [savedVariant.id]: String(savedInventory.onHandQuantity),
        }));
      }

      const updatedProduct = await api.getSellerProduct(productId);
      setProduct(updatedProduct);
      setPrice(minorUnitsToInput(updatedProduct.price_minor));
      setNotice('Variant combinations, prices, and stock saved.');
    } catch (reason) {
      setError(messageFrom(reason, 'Unable to save all variant combinations. Review the saved variants and retry.'));
    } finally {
      setSavingCombinations(false);
    }
  }


  async function addVariant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    const priceMinor = priceInputToMinorUnits(variantPrice);
    const choices = selectedAttributeIds.map((attributeId) => ({
      attributeId,
      valueId: variantValueIds[attributeId] ?? '',
    }));
    if (attributesDirty) {
      setError('Save the configured product attributes before adding a variant.');
      return;
    }
    if (choices.length === 0 || choices.some((choice) => !choice.valueId)) {
      setError('Select one configured value for each product attribute.');
      return;
    }
    if (priceMinor === null) {
      setError('Enter a valid, non-negative variant price.');
      return;
    }

    setSavingVariant(true);
    try {
      const variant = await api.createSellerProductVariant(productId, {
        sku: sku.trim(),
        priceMinor,
        currency: variantCurrency,
        attributeValues: choices,
        imageMediaId: variantImageMediaId || null,
      });
      setVariants((current) => [...current, variant]);
      setSku('');
      setVariantPrice('');
      setVariantValueIds({});
      setVariantImageMediaId('');
      setNotice('Variant added. Set its stock below.');
      const updated = await api.getSellerProduct(productId);
      setProduct(updated);
      setPrice(minorUnitsToInput(updated.price_minor));
    } catch (reason) {
      setError(messageFrom(reason, 'Unable to add this variant.'));
    } finally {
      setSavingVariant(false);
    }
  }

  async function updateVariant(variant: SellerProductVariant, form: HTMLFormElement) {
    const data = new FormData(form);
    const priceMinor = priceInputToMinorUnits(String(data.get('price') ?? ''));
    const nextCurrency = String(data.get('currency') ?? '');
    const nextSku = String(data.get('sku') ?? '').trim();
    const imageMediaId = String(data.get('imageMediaId') ?? '') || null;
    if (priceMinor === null || (nextCurrency !== 'NGN' && nextCurrency !== 'USD')) {
      setError('Enter a valid variant price and currency.');
      return;
    }
    setSavingVariant(true);
    setError('');
    setNotice('');
    try {
      const updated = await api.updateSellerProductVariant(productId, variant.id, {
        sku: nextSku,
        priceMinor,
        currency: nextCurrency,
        enabled: data.get('enabled') === 'on',
        imageMediaId,
      });
      setVariants((current) => current.map((item) => item.id === variant.id ? updated : item));
      setNotice('Variant saved.');
    } catch (reason) {
      setError(messageFrom(reason, 'Unable to update this variant.'));
    } finally {
      setSavingVariant(false);
    }
  }

  async function removeVariant(variantId: string) {
    setSavingVariant(true);
    setError('');
    setNotice('');
    try {
      const updated = await api.updateSellerProductVariant(
        productId,
        variantId,
        { enabled: false },
      );
      setVariants((current) =>
        current.map((variant) => variant.id === updated.id ? updated : variant),
      );
      setNotice('Variant disabled and removed from public availability.');
    } catch (reason) {
      setError(messageFrom(reason, 'Unable to remove this variant.'));
    } finally {
      setSavingVariant(false);
    }
  }

  async function saveStock(key: string, variantId?: string) {
    const value = Number(stockInputs[key]);
    if (!Number.isSafeInteger(value) || value < 0 || value > 2147483647) {
      setError('Stock must be a non-negative whole number within the supported limit.');
      return;
    }
    setSavingStock(key);
    setError('');
    setNotice('');
    try {
      const saved = variantId
        ? await api.setSellerVariantInventory(productId, variantId, value)
        : await api.setSellerProductInventory(productId, value);
      if (variantId) {
        setVariantInventory((current) => ({ ...current, [variantId]: saved }));
      } else {
        setInventory(saved);
      }
      setNotice('Stock quantity saved.');
    } catch (reason) {
      setError(messageFrom(reason, 'Unable to save stock quantity.'));
    } finally {
      setSavingStock(null);
    }
  }

  function selectMedia(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files ?? []);
    event.target.value = '';
    const acceptedTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
    const invalid = selected.find((file) => !acceptedTypes.has(file.type));
    const oversized = selected.find((file) => file.size > 50 * 1024 * 1024);
    if (invalid) {
      setError(`${invalid.name} is not a supported image format.`);
      return;
    }
    if (oversized) {
      setError(`${oversized.name} exceeds the 50 MB file limit.`);
      return;
    }
    if (media.length + files.length + selected.length > 10) {
      setError('A product can have at most 10 media files.');
      return;
    }
    setFiles((current) => [...current, ...selected]);
    setError('');
  }

  async function uploadMedia() {
    if (!files.length) return;
    setSavingMedia(true);
    setError('');
    setNotice('');
    try {
      const uploaded = await api.uploadSellerProductMedia(productId, files);
      setMedia((current) => [...current, ...uploaded]);
      setFiles([]);
      setNotice('Product images uploaded.');
    } catch (reason) {
      setError(messageFrom(reason, 'Unable to upload product images.'));
    } finally {
      setSavingMedia(false);
    }
  }

  async function removeMedia(mediaId: string) {
    setSavingMedia(true);
    setError('');
    setNotice('');
    try {
      await api.deleteSellerProductMedia(productId, mediaId);
      setMedia((current) => current.filter((item) => item.id !== mediaId));
      setNotice('Product image removed.');
    } catch (reason) {
      setError(messageFrom(reason, 'Unable to remove this product image.'));
    } finally {
      setSavingMedia(false);
    }
  }

  async function submitForReview() {
    if (attributesLoading) {
      setError('Wait for configured product attributes to finish loading.');
      return;
    }
    if (attributesDirty) {
      setError('Save configured product attributes before submitting for review.');
      return;
    }
    const missingAttributes = attributes
      .filter((attribute) =>
        (attribute.required_locked || includedAttributeIds.includes(attribute.id)) &&
        (attribute.required_locked ||
          (requiredStatuses[attribute.id] ?? attribute.required))
      )
      .filter((attribute) =>
        attribute.attribute_type === 'TEXT' ||
        attribute.attribute_type === 'NUMBER' ||
        attribute.attribute_type === 'BOOLEAN'
          ? !attributeTextValues[attribute.id]?.trim()
          : !attributeSelections[attribute.id]?.length,
      );
    if (missingAttributes.length) {
      setError(`Complete required attributes: ${missingAttributes.map((attribute) => attribute.name).join(', ')}`);
      return;
    }
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      const result = await api.submitSellerProductForReview(productId);
      setProduct((current) => current ? { ...current, status: result.status, enabled: result.enabled } : current);
      setNotice('Product submitted for review.');
    } catch (reason) {
      setError(messageFrom(reason, 'Unable to submit this product for review.'));
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return <div role="status" className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-500">Loading product...</div>;
  }
  if (!product) {
    return (
      <section className="space-y-4 rounded-lg border border-red-200 bg-white p-6">
        <p role="alert" className="text-sm text-red-700">{error || 'Product not found.'}</p>
        <Link href="/dashboard/business/seller/dashboard/products" className="text-sm font-semibold text-[#2F80ED] hover:underline">Back to products</Link>
      </section>
    );
  }

  const hasVariants = variants.length > 0;
  const canChangeCategory = !attributesLoading &&
    !hasVariants &&
    includedAttributeIds.length === 0;
  const canSubmit = product.status === 'DRAFT' || product.status === 'REJECTED';

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href="/dashboard/business/seller/dashboard/products" className="text-sm font-semibold text-[#2F80ED] hover:underline">Products</Link>
          <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-[#2F80ED]">Seller product</p>
          <h1 className="mt-1 text-2xl font-bold text-[#08205B]">Edit product</h1>
          <p className="mt-1 text-sm text-slate-600">Manage product details, configured attributes, variants, stock, and images.</p>
        </div>
        <span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700">
          {product.status === 'SUBMITTED' || product.status === 'UNDER_REVIEW'
            ? 'Pending verification'
            : product.status === 'APPROVED' || product.status === 'LIVE'
              ? `Verified${product.enabled ? ' · Published' : ''}`
              : product.status.replaceAll('_', ' ')}
        </span>
      </header>

      {error && <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="rounded-md border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700">{notice}</p>}
      {product.status === 'REJECTED' && product.review_note && (
        <p className="rounded-md border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><strong>Super Admin feedback:</strong> {product.review_note}</p>
      )}

      <form onSubmit={saveProduct} className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-semibold text-[#08205B]">Product details</h2>
        <label className="block text-sm font-medium text-slate-700">
          Product name
          <input required maxLength={200} value={name} onChange={(event) => setName(event.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Description
          <textarea required maxLength={10000} rows={5} value={description} onChange={(event) => setDescription(event.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Category
          <select
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
            disabled={!canChangeCategory || categoriesLoading || categories.length === 0}
            className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 disabled:bg-slate-100"
          >
            {flattenMarketplaceCategories(categories).map(({ category, depth }) => (
              <option key={category.id} value={category.id}>
                {`${"— ".repeat(depth)}${category.name}`}
              </option>
            ))}
          </select>
          {!canChangeCategory && <span className="mt-1 block text-xs text-slate-500">Remove variants and configured attributes before changing category.</span>}
        </label>
        {!hasVariants && (
          <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
            <label className="block text-sm font-medium text-slate-700">
              Base price
              <input type="number" min="0" step="0.01" value={price} onChange={(event) => setPrice(event.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              Currency
              <select value={currency} onChange={(event) => setCurrency(event.target.value as Currency)} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2">
                <option value="NGN">NGN</option><option value="USD">USD</option>
              </select>
            </label>
          </div>
        )}
        {hasVariants && (
          <p className="text-sm text-slate-600">This product uses variant-level pricing. Update individual variant prices below.</p>
        )}
        <label className="block text-sm font-medium text-slate-700">
          Primary image URL <span className="font-normal text-slate-500">(optional)</span>
          <input type="url" value={imageUrl} onChange={(event) => setImageUrl(event.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" />
        </label>
        <button type="submit" disabled={savingProduct} className="rounded-md bg-[#08205B] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
          {savingProduct ? 'Saving...' : 'Save product details'}
        </button>
      </form>

      <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
        <div>
          <h2 className="text-lg font-semibold text-[#08205B]">Configured attributes</h2>
          <p className="mt-1 text-sm text-slate-600">Choose from this category’s configured attributes and values. These options are not hardcoded.</p>
        </div>
        {attributesLoading ? (
          <p role="status" className="text-sm text-slate-500">Loading configured attributes...</p>
        ) : attributes.length === 0 ? (
          <p className="rounded-md bg-slate-50 p-3 text-sm text-slate-600">No attributes are configured for this category.</p>
        ) : (
          <>
          <SellerProductAttributeFields
            attributes={attributes}
            valueIds={attributeSelections}
            values={attributeTextValues}
            includedAttributeIds={includedAttributeIds}
            requiredStatuses={requiredStatuses}
            onChange={updateAttributeSelection}
            onToggleIncluded={toggleAttributeIncluded}
            onRequiredChange={updateAttributeRequired}
            disabledAttributeIds={[]}
          />
          <div className="space-y-3 rounded-md border border-slate-200 bg-slate-50 p-4">
            <div>
              <h3 className="text-sm font-semibold text-[#08205B]">Customer purchase options</h3>
              <p className="mt-1 text-xs text-slate-600">
                Choose which configured specifications customers can select when purchasing this product.
                Other specifications remain visible as product information.
              </p>
            </div>
            {attributes
              .filter((attribute) =>
                !attribute.variant_defining &&
                ['SELECT', 'MULTI_SELECT'].includes(attribute.attribute_type) &&
                includedAttributeIds.includes(attribute.id)
              )
              .map((attribute) => {
                const settings = customerSelectionSettings[attribute.id] ?? {
                  customerSelectable: false,
                  customerSelectionRequired: false,
                };

                return (
                  <div key={attribute.id} className="rounded-md border border-slate-200 bg-white p-3">
                    <p className="mb-2 text-sm font-semibold text-slate-800">{attribute.name}</p>
                    <label className="flex items-center gap-2 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={settings.customerSelectable}
                        onChange={(event) => {
                          const customerSelectable = event.target.checked;
                          setCustomerSelectionSettings((current) => ({
                            ...current,
                            [attribute.id]: {
                              customerSelectable,
                              customerSelectionRequired: customerSelectable
                                ? (current[attribute.id]?.customerSelectionRequired ?? false)
                                : false,
                            },
                          }));
                          setAttributesDirty(true);
                        }}
                      />
                      Let customers choose this specification
                    </label>
                    <label className="mt-2 flex items-center gap-2 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={settings.customerSelectionRequired}
                        disabled={!settings.customerSelectable}
                        onChange={(event) => {
                          setCustomerSelectionSettings((current) => ({
                            ...current,
                            [attribute.id]: {
                              customerSelectable: true,
                              customerSelectionRequired: event.target.checked,
                            },
                          }));
                          setAttributesDirty(true);
                        }}
                      />
                      Require customer selection
                    </label>
                  </div>
                );
              })}
          </div>
          </>
        )}
        <button type="button" onClick={saveAttributes} disabled={savingAttributes || attributes.length === 0} className="rounded-md border border-[#08205B] px-4 py-2 text-sm font-semibold text-[#08205B] disabled:opacity-50">
          {savingAttributes ? 'Saving attributes...' : 'Save configured attributes'}
        </button>
      </section>

      <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
        <div>
          <h2 className="text-lg font-semibold text-[#08205B]">Generate variant combinations</h2>
          <p className="mt-1 text-sm text-slate-600">
            Saved values for variant-defining category attributes are combined automatically. Uncheck unavailable combinations to keep them out of the public marketplace.
          </p>
        </div>
        {attributesLoading || variantsLoading ? (
          <p role="status" className="text-sm text-slate-500">Loading variant configuration...</p>
        ) : variantGeneration.totalCount > 0n ? (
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
              Showing {(variantGeneration.startIndex + 1n).toString()}–{(variantGeneration.startIndex + BigInt(variantGeneration.combinations.length)).toString()}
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
                const draft = getGeneratedVariantDraft(combination, globalIndex);
                const label = combination.attributeValues.map((selection) => {
                  const attribute = attributes.find((item) => item.id === selection.attributeId);
                  const value = attribute?.values.find((item) => item.id === selection.valueId);
                  return `${attribute?.name ?? 'Option'}: ${value?.value ?? 'Unknown'}`;
                }).join(' · ');
                return (
                  <div key={combination.key} className="grid gap-3 rounded-md border border-slate-200 p-3 sm:grid-cols-2 lg:grid-cols-[minmax(12rem,1.4fr)_1fr_7rem_7rem_1fr_auto]">
                    <label className="flex items-start gap-2 text-xs font-semibold text-slate-700">
                      <input type="checkbox" checked={draft.include} onChange={(event) => updateGeneratedVariantDraft(combination.key, globalIndex, { include: event.target.checked })} />
                      <span>{label}</span>
                    </label>
                    <label className="text-xs font-semibold text-slate-600">SKU<input value={draft.sku} onChange={(event) => updateGeneratedVariantDraft(combination.key, globalIndex, { sku: event.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 text-sm font-normal" /></label>
                    <label className="text-xs font-semibold text-slate-600">Price<input type="number" min="0" step="0.01" value={draft.price} onChange={(event) => updateGeneratedVariantDraft(combination.key, globalIndex, { price: event.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 text-sm font-normal" /></label>
                    <label className="text-xs font-semibold text-slate-600">Currency<select value={draft.currency} onChange={(event) => setGeneratedVariantDrafts((current) => ({ ...current, [combination.key]: { ...getGeneratedVariantDraft(combination, globalIndex), ...current[combination.key], currency: event.target.value as Currency } }))} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-sm font-normal"><option value="NGN">NGN</option><option value="USD">USD</option></select></label>
                    <label className="text-xs font-semibold text-slate-600">Stock<input type="number" min="0" step="1" value={draft.stock} onChange={(event) => updateGeneratedVariantDraft(combination.key, globalIndex, { stock: event.target.value })} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 text-sm font-normal" /></label>
                    <span className="self-center text-xs text-slate-500">{draft.include ? 'Available' : 'Unavailable'}</span>
                    <label className="text-xs font-semibold text-slate-600 sm:col-span-2 lg:col-span-6">
                      Variant image <span className="font-normal">(optional)</span>
                      <select value={draft.imageMediaId} onChange={(event) => updateGeneratedVariantDraft(combination.key, globalIndex, { imageMediaId: event.target.value })} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-normal">
                        <option value="">Use primary product image</option>
                        {media.filter((item) => item.mediaType === 'IMAGE').map((item) => <option key={item.id} value={item.id}>{item.altText || item.mimeType} · {item.id.slice(0, 8)}</option>)}
                      </select>
                    </label>
                  </div>
                );
              })}
            </div>
            <button type="button" onClick={() => void saveGeneratedCombinations()} disabled={savingCombinations || attributesDirty || savingAttributes} className="rounded-md bg-[#08205B] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
              {savingCombinations ? 'Saving combinations...' : 'Save generated combinations'}
            </button>
          </>
        ) : (
          <p className="rounded-md bg-slate-50 p-3 text-sm text-slate-600">
            Select and save values for one or more category attributes marked as variant-defining.
          </p>
        )}
      </section>

      <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
        <div>
          <h2 className="text-lg font-semibold text-[#08205B]">Variants and pricing</h2>
          <p className="mt-1 text-sm text-slate-600">Edit individual SKUs, prices, and availability. Disabled variants remain in order history but are not sold.</p>
        </div>
        {variantsLoading ? (
          <p role="status" className="text-sm text-slate-500">Loading variants...</p>
        ) : variants.length > 0 && (
          <div className="space-y-3">
            {variants.map((variant) => (
              <form
                key={variant.id}
                onSubmit={(event) => {
                  event.preventDefault();
                  void updateVariant(variant, event.currentTarget);
                }}
                className="grid gap-3 rounded-md border border-slate-200 p-3 md:grid-cols-[1fr_1fr_7rem_1fr_auto]"
              >
                <label className="text-xs font-semibold text-slate-600">
                  SKU
                  <input name="sku" required maxLength={100} defaultValue={variant.sku} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 text-sm font-normal text-slate-800" />
                  <span className="mt-1 block font-normal">{variant.attributeValues.map((item) => `${item.attributeName}: ${item.value}`).join(' · ')}</span>
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Price
                  <input name="price" type="number" min="0" step="0.01" required defaultValue={minorUnitsToInput(variant.priceMinor)} className="mt-1 w-full rounded-md border border-slate-300 px-2.5 py-2 text-sm font-normal text-slate-800" />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Currency
                  <select name="currency" defaultValue={variant.currency} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-sm font-normal text-slate-800">
                    <option value="NGN">NGN</option><option value="USD">USD</option>
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Variant image <span className="font-normal">(optional)</span>
                  <select name="imageMediaId" defaultValue={variant.imageMediaId ?? ''} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-sm font-normal text-slate-800">
                    <option value="">Use primary product image</option>
                    {media.filter((item) => item.mediaType === 'IMAGE').map((item) => <option key={item.id} value={item.id}>{item.altText || item.mimeType} · {item.id.slice(0, 8)}</option>)}
                  </select>
                </label>
                <div className="flex items-end gap-3">
                  <label className="inline-flex items-center gap-2 pb-2 text-xs text-slate-600">
                    <input type="checkbox" name="enabled" defaultChecked={variant.enabled} />
                    Enabled
                  </label>
                  <button type="submit" disabled={savingVariant} className="mb-1 rounded-md border border-[#08205B] px-3 py-2 text-xs font-semibold text-[#08205B] disabled:opacity-50">Save</button>
                  <button type="button" onClick={() => void removeVariant(variant.id)} disabled={savingVariant || !variant.enabled} className="mb-1 text-xs font-semibold text-red-600 hover:underline disabled:opacity-50">Disable</button>
                </div>
              </form>
            ))}
          </div>
        )}
        {selectedAttributeIds.length === 0 ? (
          <p className="rounded-md bg-slate-50 p-3 text-sm text-slate-600">Select and save one or more configured attribute values before adding variants.</p>
        ) : (
          <form onSubmit={addVariant} className="grid gap-3 rounded-md border border-dashed border-slate-300 p-4 md:grid-cols-2">
            <h3 className="text-sm font-semibold text-[#08205B] md:col-span-2">Add variant</h3>
            <label className="text-xs font-semibold text-slate-600">
              SKU
              <input required maxLength={100} value={sku} onChange={(event) => setSku(event.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-normal text-slate-800" />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Price
              <input required type="number" min="0" step="0.01" value={variantPrice} onChange={(event) => setVariantPrice(event.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-normal text-slate-800" />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Currency
              <select value={variantCurrency} onChange={(event) => setVariantCurrency(event.target.value as Currency)} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-800">
                <option value="NGN">NGN</option><option value="USD">USD</option>
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Variant image <span className="font-normal">(optional)</span>
              <select value={variantImageMediaId} onChange={(event) => setVariantImageMediaId(event.target.value)} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-800">
                <option value="">Use primary product image</option>
                {media.filter((item) => item.mediaType === 'IMAGE').map((item) => <option key={item.id} value={item.id}>{item.altText || item.mimeType} · {item.id.slice(0, 8)}</option>)}
              </select>
            </label>
            {attributes.filter((attribute) => selectedAttributeIds.includes(attribute.id)).map((attribute) => (
              <label key={attribute.id} className="text-xs font-semibold text-slate-600">
                {attribute.name}
                <select
                  required
                  value={variantValueIds[attribute.id] ?? ''}
                  onChange={(event) => setVariantValueIds((current) => ({ ...current, [attribute.id]: event.target.value }))}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-800"
                >
                  <option value="">Select {attribute.name.toLowerCase()}</option>
                  {(attributeSelections[attribute.id] ?? []).map((valueId) => {
                    const value = attribute.values.find((item) => item.id === valueId);
                    return value ? <option key={value.id} value={value.id}>{value.value}</option> : null;
                  })}
                </select>
              </label>
            ))}
            <button type="submit" disabled={savingVariant || attributesDirty} className="rounded-md bg-[#08205B] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50 md:col-span-2">
              {savingVariant ? 'Adding variant...' : 'Add variant'}
            </button>
          </form>
        )}
      </section>

      <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
        <div>
          <h2 className="text-lg font-semibold text-[#08205B]">Inventory</h2>
          <p className="mt-1 text-sm text-slate-600">Stock changes use the seller inventory endpoints. Reserved units cannot be edited here.</p>
        </div>
        {variants.length === 0 ? (
          <StockEditor
            label="Product stock"
            input={stockInputs.simple ?? '0'}
            inventory={inventory}
            saving={savingStock === 'simple'}
            onChange={(value) => setStockInputs((current) => ({ ...current, simple: value }))}
            onSave={() => void saveStock('simple')}
          />
        ) : variants.map((variant) => (
          <StockEditor
            key={variant.id}
            label={`${variant.sku} — ${variant.attributeValues.map((value) => value.value).join(' / ')}`}
            input={stockInputs[variant.id] ?? '0'}
            inventory={variantInventory[variant.id] ?? null}
            saving={savingStock === variant.id}
            onChange={(value) => setStockInputs((current) => ({ ...current, [variant.id]: value }))}
            onSave={() => void saveStock(variant.id, variant.id)}
          />
        ))}
      </section>

      <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
        <div>
          <h2 className="text-lg font-semibold text-[#08205B]">Product images</h2>
          <p className="mt-1 text-sm text-slate-600">Upload up to 10 authenticated seller media files. Images are validated by the existing media service.</p>
        </div>
        {media.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {media.map((item) => (
              <div key={item.id} className="rounded-md border border-slate-200 p-2">
                {item.mediaType === 'IMAGE' && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={item.url} alt={item.altText || name} className="h-32 w-full rounded object-cover" loading="lazy" />
                )}
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="truncate text-xs text-slate-600">{item.mimeType}</span>
                  <button type="button" onClick={() => void removeMedia(item.id)} disabled={savingMedia} className="text-xs font-semibold text-red-600 hover:underline disabled:opacity-50">Remove</button>
                </div>
              </div>
            ))}
          </div>
        )}
        <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple onChange={selectMedia} className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-[#F4F7FB] file:px-3 file:py-2 file:font-semibold file:text-[#08205B]" />
        {files.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-slate-500">{files.map((file) => file.name).join(', ')}</span>
            <button type="button" onClick={() => void uploadMedia()} disabled={savingMedia} className="rounded-md border border-[#08205B] px-3 py-2 text-sm font-semibold text-[#08205B] disabled:opacity-50">
              {savingMedia ? 'Uploading...' : `Upload ${files.length} image${files.length === 1 ? '' : 's'}`}
            </button>
          </div>
        )}
      </section>

      {canSubmit && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white p-5">
          <div>
            <h2 className="font-semibold text-[#08205B]">{product.status === 'REJECTED' ? 'Correct and resubmit' : 'Submit for verification'}</h2>
            <p className="mt-1 text-sm text-slate-600">Submitting sends this product to Super Admin verification; it does not publish it.</p>
          </div>
          <button type="button" onClick={() => void submitForReview()} disabled={submitting} className="rounded-md bg-[#2F80ED] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
            {submitting ? 'Submitting...' : product.status === 'REJECTED' ? 'Resubmit for verification' : 'Submit for verification'}
          </button>
        </section>
      )}

      {hasVariants && variants.some((variant) => variant.enabled) ? (
        <p className="text-sm text-slate-500">
          {variants.filter((variant) => variant.enabled).map((variant) => `${variant.sku}: ${formatPrice(variant.priceMinor, variant.currency)}`).join(' · ')}
        </p>
      ) : null}
    </div>
  );
}

function assignmentSelections(
  assignments: SellerProductAttributeAssignment[],
  attributes: SellerProductAttributeOption[],
) {
  const selectableAttributeIds = new Set(
    attributes
      .filter((attribute) =>
        attribute.attribute_type === 'SELECT' ||
        attribute.attribute_type === 'MULTI_SELECT',
      )
      .map((attribute) => attribute.id),
  );
  return Object.fromEntries(
    assignments
      .filter((assignment) => selectableAttributeIds.has(assignment.attributeId))
      .map((assignment) => [assignment.attributeId, assignment.values.map((value) => value.id)]),
  );
}

function StockEditor({
  label,
  input,
  inventory,
  saving,
  onChange,
  onSave,
}: {
  label: string;
  input: string;
  inventory: SellerProductInventory | null;
  saving: boolean;
  onChange: (value: string) => void;
  onSave: () => void;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 rounded-md border border-slate-200 p-3">
      <label className="min-w-[12rem] flex-1 text-xs font-semibold text-slate-600">
        {label} — on hand
        <input type="number" min="0" step="1" value={input} onChange={(event) => onChange(event.target.value)} className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-normal text-slate-800" />
      </label>
      <div className="text-xs text-slate-500">
        {inventory?.id ? `${inventory.reservedQuantity} reserved · ${Math.max(0, inventory.onHandQuantity - inventory.reservedQuantity)} available` : 'Not configured'}
      </div>
      <button type="button" onClick={onSave} disabled={saving} className="rounded-md border border-[#08205B] px-3 py-2 text-sm font-semibold text-[#08205B] disabled:opacity-50">
        {saving ? 'Saving...' : 'Save stock'}
      </button>
    </div>
  );
}
