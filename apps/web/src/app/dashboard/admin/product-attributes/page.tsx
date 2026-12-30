"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ProtectedRoute } from "@/components/protected-route";
import {
  api,
  type MarketplaceProductAttribute,
  type MarketplaceProductAttributeValue,
  type MarketplaceProductCategory,
} from "@/lib/api";
import { flattenMarketplaceCategories } from "@/lib/marketplace-categories";

const attributeTypes: MarketplaceProductAttribute["attribute_type"][] = [
  "SELECT",
  "MULTI_SELECT",
  "TEXT",
  "NUMBER",
  "BOOLEAN",
];

type AttributeDraft = {
  code: string;
  name: string;
  description: string;
  attributeType: MarketplaceProductAttribute["attribute_type"];
  required: boolean;
  requiredLocked: boolean;
  variantDefining: boolean;
  enabled: boolean;
  sortOrder: string;
};

function emptyDraft(): AttributeDraft {
  return {
    code: "",
    name: "",
    description: "",
    attributeType: "SELECT",
    required: false,
    requiredLocked: false,
    variantDefining: false,
    enabled: true,
    sortOrder: "0",
  };
}

function ProductAttributeManagement() {
  const [categories, setCategories] = useState<MarketplaceProductCategory[]>([]);
  const [categoryId, setCategoryId] = useState("");
  const [categoryFormOpen, setCategoryFormOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState(false);
  const [savingCategory, setSavingCategory] = useState(false);
  const savingCategoryRef = useRef(false);
  const [categoryDraft, setCategoryDraft] = useState({
    name: "",
    slug: "",
    description: "",
    parentId: "",
    sortOrder: "0",
    enabled: true,
  });
  const [attributes, setAttributes] = useState<MarketplaceProductAttribute[]>([]);
  const [attributeId, setAttributeId] = useState("");
  const [draft, setDraft] = useState<AttributeDraft>(emptyDraft);
  const [values, setValues] = useState<MarketplaceProductAttributeValue[]>([]);
  const [newValue, setNewValue] = useState({ code: "", value: "", sortOrder: "0" });
  const [loadingCategories, setLoadingCategories] = useState(true);
  const [loadingAttributes, setLoadingAttributes] = useState(false);
  const [loadingValues, setLoadingValues] = useState(false);
  const [savingAttribute, setSavingAttribute] = useState(false);
  const [savingValue, setSavingValue] = useState(false);
  const savingAttributeRef = useRef(false);
  const savingValueRef = useRef(false);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const selectedAttribute = attributes.find((attribute) => attribute.id === attributeId) ?? null;
  const selectedCategory = categories.find((category) => category.id === categoryId) ?? null;

  useEffect(() => {
    let active = true;
    api.adminMarketplaceCategories()
      .then((result) => {
        if (!active) return;
        setCategories(result);
        setCategoryId((current) => current || result.find((category) => category.enabled !== false)?.id || result[0]?.id || "");
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Unable to load marketplace categories.");
      })
      .finally(() => {
        if (active) setLoadingCategories(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    if (!categoryId) {
      setAttributes([]);
      setAttributeId("");
      return () => { active = false; };
    }

    setLoadingAttributes(true);
    setError("");
    api.adminMarketplaceCategoryAttributes(categoryId)
      .then((result) => {
        if (!active) return;
        setAttributes(result);
        setAttributeId((current) => result.some((item) => item.id === current) ? current : "");
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Unable to load category attributes.");
      })
      .finally(() => {
        if (active) setLoadingAttributes(false);
      });
    return () => { active = false; };
  }, [categoryId, refresh]);

  useEffect(() => {
    if (!selectedAttribute) {
      setValues([]);
      setDraft(emptyDraft());
      return;
    }
    setDraft({
      code: selectedAttribute.code,
      name: selectedAttribute.name,
      description: selectedAttribute.description ?? "",
      attributeType: selectedAttribute.attribute_type,
      required: selectedAttribute.required,
      requiredLocked: selectedAttribute.required_locked,
      variantDefining: selectedAttribute.variant_defining,
      enabled: selectedAttribute.enabled,
      sortOrder: String(selectedAttribute.sort_order),
    });

    let active = true;
    setLoadingValues(true);
    api.adminMarketplaceAttributeValues(selectedAttribute.id)
      .then((result) => {
        if (active) setValues(result);
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Unable to load allowed values.");
      })
      .finally(() => {
        if (active) setLoadingValues(false);
      });
    return () => { active = false; };
  }, [selectedAttribute]);

  function startNewAttribute() {
    setAttributeId("");
    setDraft(emptyDraft());
    setValues([]);
    setNotice("");
    setError("");
  }

  async function saveAttribute(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!categoryId || savingAttributeRef.current) return;
    setError("");
    setNotice("");
    const code = draft.code.trim();
    const name = draft.name.trim();
    if (!code) {
      setError("Attribute code is required.");
      return;
    }
    if (!name) {
      setError("Attribute name is required.");
      return;
    }
    const duplicate = attributes.find((attribute) =>
      attribute.id !== selectedAttribute?.id &&
      (attribute.code.trim().toLowerCase() === code.toLowerCase() ||
        attribute.name.trim().toLowerCase() === name.toLowerCase()),
    );
    if (duplicate) {
      setError("An attribute with this code or name already exists in the category.");
      return;
    }
    savingAttributeRef.current = true;
    setSavingAttribute(true);
    const payload = {
      code,
      name,
      description: draft.description.trim() || null,
      attributeType: draft.attributeType,
      required: draft.requiredLocked || draft.required,
      requiredLocked: draft.requiredLocked,
      variantDefining: draft.variantDefining,
      sortOrder: Number(draft.sortOrder),
      ...(selectedAttribute ? { enabled: draft.enabled } : {}),
    };
    try {
      const saved = selectedAttribute
        ? await api.updateMarketplaceAttribute(selectedAttribute.id, payload)
        : await api.createMarketplaceAttribute(categoryId, payload);
      setAttributeId(saved.id);
      setRefresh((value) => value + 1);
      setNotice("Attribute configuration saved.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save this attribute.");
    } finally {
      savingAttributeRef.current = false;
      setSavingAttribute(false);
    }
  }

  async function saveNewValue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedAttribute || savingValueRef.current) return;
    savingValueRef.current = true;
    setSavingValue(true);
    setError("");
    setNotice("");
    try {
      await api.createMarketplaceAttributeValue(selectedAttribute.id, {
        code: newValue.code.trim(),
        value: newValue.value.trim(),
        sortOrder: Number(newValue.sortOrder),
      });
      setNewValue({ code: "", value: "", sortOrder: "0" });
      setValues(await api.adminMarketplaceAttributeValues(selectedAttribute.id));
      setNotice("Allowed value added.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to add this allowed value.");
    } finally {
      savingValueRef.current = false;
      setSavingValue(false);
    }
  }

  async function updateValue(
    valueId: string,
    payload: Partial<{
      code: string;
      value: string;
      enabled: boolean;
      sortOrder: number;
    }>,
  ) {
    if (!selectedAttribute || savingValueRef.current) return;
    savingValueRef.current = true;
    setSavingValue(true);
    setError("");
    setNotice("");
    try {
      await api.updateMarketplaceAttributeValue(valueId, payload);
      setValues(await api.adminMarketplaceAttributeValues(selectedAttribute.id));
      setNotice("Allowed value updated.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to update this allowed value.");
    } finally {
      savingValueRef.current = false;
      setSavingValue(false);
    }
  }

  function startNewCategory() {
    setCategoryDraft({
      name: "",
      slug: "",
      description: "",
      parentId: "",
      sortOrder: String((categories.length + 1) * 10),
      enabled: true,
    });
    setEditingCategory(false);
    setCategoryFormOpen(true);
    setError("");
    setNotice("");
  }

  function startEditCategory() {
    if (!selectedCategory) return;

    setCategoryDraft({
      name: selectedCategory.name,
      slug: selectedCategory.slug,
      description: selectedCategory.description ?? "",
      parentId: selectedCategory.parent_id ?? "",
      sortOrder: String(selectedCategory.sort_order ?? 0),
      enabled: selectedCategory.enabled !== false,
    });
    setEditingCategory(true);
    setCategoryFormOpen(true);
    setError("");
    setNotice("");
  }

  function isDescendantOf(candidateId: string, ancestorId: string): boolean {
    let current = categories.find((category) => category.id === candidateId);
    const visited = new Set<string>();

    while (current?.parent_id && !visited.has(current.parent_id)) {
      const parentId = current.parent_id;
      if (parentId === ancestorId) return true;
      visited.add(parentId);
      current = categories.find((category) => category.id === parentId);
    }

    return false;
  }

  async function saveCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (savingCategoryRef.current) return;

    const name = categoryDraft.name.trim();
    const slug = categoryDraft.slug.trim();
    const sortOrder = Number(categoryDraft.sortOrder);

    if (!name || !slug) {
      setError("Category name and slug are required.");
      return;
    }

    if (!Number.isInteger(sortOrder)) {
      setError("Category display order must be a whole number.");
      return;
    }

    if (categoryDraft.parentId) {
      if (editingCategory && categoryDraft.parentId === categoryId) {
        setError("A category cannot be its own parent.");
        return;
      }

      if (editingCategory && isDescendantOf(categoryDraft.parentId, categoryId)) {
        setError("A category cannot be moved beneath one of its own subcategories.");
        return;
      }
    }

    savingCategoryRef.current = true;
    setSavingCategory(true);
    setError("");
    setNotice("");

    try {
      const saved = editingCategory && selectedCategory
        ? await api.updateMarketplaceCategory(selectedCategory.id, {
            name,
            slug,
            description: categoryDraft.description.trim() || null,
            parentId: categoryDraft.parentId || null,
            sortOrder,
            enabled: categoryDraft.enabled,
          })
        : await api.createMarketplaceCategory({
            name,
            slug,
            description: categoryDraft.description.trim() || undefined,
            ...(categoryDraft.parentId ? { parentId: categoryDraft.parentId } : {}),
            sortOrder,
          });

      const refreshedCategories = await api.adminMarketplaceCategories();
      setCategories(refreshedCategories);

      if (saved.id !== categoryId) {
        setAttributeId("");
      }

      setCategoryId(saved.id);
      setCategoryFormOpen(false);
      setEditingCategory(false);
      setNotice(editingCategory ? "Category updated successfully." : "Category created successfully.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save this category.");
    } finally {
      savingCategoryRef.current = false;
      setSavingCategory(false);
    }
  }

  const categoryDisabled = !selectedCategory || selectedCategory.enabled === false;

  return (
    <div className="space-y-6">
      <header className="rounded-3xl bg-[#08205B] p-6 text-white sm:p-8">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#00D4A3]">Marketplace controls</p>
        <h1 className="mt-2 text-3xl font-bold">Product Attribute Management</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-blue-100">
          Configure category-specific fields and allowed values sellers use on product listings and variants.
        </p>
      </header>

      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</p>}

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
  <div className="flex flex-wrap items-center justify-between gap-3">
    <div>
      <h2 className="text-lg font-semibold text-[#08205B]">Category and subcategory management</h2>
      <p className="mt-1 text-xs text-slate-500">
        Create root categories, add subcategories, or edit existing category details.
      </p>
    </div>
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        onClick={startNewCategory}
        disabled={loadingCategories || savingCategory}
        className="rounded-lg bg-[#08205B] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
      >
        New category
      </button>
      <button
        type="button"
        onClick={startEditCategory}
        disabled={!selectedCategory || loadingCategories || savingCategory}
        className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50"
      >
        Edit selected
      </button>
    </div>
  </div>

  <label className="block text-xs font-semibold text-slate-600 sm:max-w-xl">
    Marketplace category
    <select
      value={categoryId}
      onChange={(event) => {
        setCategoryId(event.target.value);
        setAttributeId("");
        setCategoryFormOpen(false);
        setEditingCategory(false);
        setError("");
        setNotice("");
      }}
      disabled={loadingCategories}
      className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal text-slate-900"
    >
      <option value="">
        {loadingCategories ? "Loading categories..." : "Select category"}
      </option>
      {flattenMarketplaceCategories(categories).map(({ category, depth }) => (
        <option key={category.id} value={category.id}>
          {`${"— ".repeat(depth)}${category.name}${category.enabled === false ? " (disabled)" : ""}`}
        </option>
      ))}
    </select>
  </label>

  {categoryFormOpen && (
    <form onSubmit={saveCategory} className="space-y-4 rounded-xl border border-blue-100 bg-blue-50/50 p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-semibold text-[#08205B]">
          {editingCategory ? "Edit marketplace category" : "Create marketplace category"}
        </h3>
        <button
          type="button"
          onClick={() => setCategoryFormOpen(false)}
          disabled={savingCategory}
          className="text-xs font-semibold text-slate-600"
        >
          Cancel
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-semibold text-slate-600">
          Category name
          <input
            required
            maxLength={160}
            value={categoryDraft.name}
            onChange={(event) => setCategoryDraft((current) => ({ ...current, name: event.target.value }))}
            className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900"
          />
        </label>

        <label className="text-xs font-semibold text-slate-600">
          URL slug
          <input
            required
            maxLength={160}
            value={categoryDraft.slug}
            onChange={(event) => setCategoryDraft((current) => ({ ...current, slug: event.target.value }))}
            placeholder="e.g. mens-clothing"
            className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900"
          />
        </label>
      </div>

      <label className="block text-xs font-semibold text-slate-600">
        Description
        <textarea
          maxLength={2000}
          rows={2}
          value={categoryDraft.description}
          onChange={(event) => setCategoryDraft((current) => ({ ...current, description: event.target.value }))}
          className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900"
        />
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-semibold text-slate-600">
          Parent category
          <select
            value={categoryDraft.parentId}
            onChange={(event) => setCategoryDraft((current) => ({ ...current, parentId: event.target.value }))}
            className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900"
          >
            <option value="">None — root category</option>
            {flattenMarketplaceCategories(categories)
              .filter(({ category }) =>
                !editingCategory ||
                (category.id !== categoryId && !isDescendantOf(category.id, categoryId))
              )
              .map(({ category, depth }) => (
                <option key={category.id} value={category.id}>
                  {`${"— ".repeat(depth)}${category.name}`}
                </option>
              ))}
          </select>
        </label>

        <label className="text-xs font-semibold text-slate-600">
          Display order
          <input
            type="number"
            step="1"
            value={categoryDraft.sortOrder}
            onChange={(event) => setCategoryDraft((current) => ({ ...current, sortOrder: event.target.value }))}
            className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900"
          />
        </label>
      </div>

      {editingCategory && (
        <label className="inline-flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={categoryDraft.enabled}
            onChange={(event) => setCategoryDraft((current) => ({ ...current, enabled: event.target.checked }))}
          />
          Category enabled
        </label>
      )}

      <button
        type="submit"
        disabled={savingCategory}
        className="rounded-lg bg-[#08205B] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
      >
        {savingCategory ? "Saving category..." : editingCategory ? "Save category changes" : "Create category"}
      </button>
    </form>
  )}
</section>

      {loadingAttributes ? (
        <p role="status" className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">Loading attribute configuration...</p>
      ) : !categoryId ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
          {loadingCategories ? "Loading categories..." : categories.length ? "Select a category to manage its attributes." : "No marketplace categories are configured."}
        </p>
      ) : (
        <div className="grid gap-5 xl:grid-cols-[minmax(16rem,0.8fr)_minmax(0,1.2fr)]">
          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-[#08205B]">Attributes</h2>
              <button type="button" onClick={startNewAttribute} disabled={categoryDisabled} className="rounded-lg bg-[#08205B] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Add attribute</button>
            </div>
            {attributes.length ? attributes.map((attribute) => (
              <button
                key={attribute.id}
                type="button"
                onClick={() => { setAttributeId(attribute.id); setError(""); setNotice(""); }}
                className={`w-full rounded-xl border p-3 text-left transition ${attributeId === attribute.id ? "border-blue-500 bg-blue-50" : "border-slate-200 hover:border-blue-300"}`}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">{attribute.name}</span>
                  <span className={`rounded-full px-2 py-1 text-[10px] font-bold ${attribute.enabled ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>
                    {attribute.enabled ? "Enabled" : "Disabled"}
                  </span>
                </span>
                <span className="mt-1 block text-xs text-slate-500">{attribute.attribute_type.replace("_", " ")}{attribute.required ? " · Required" : " · Optional"}{attribute.variant_defining ? " · Variant option" : ""}</span>
              </button>
            )) : (
              <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-500">No attributes are configured for this category.</p>
            )}
          </section>

          <div className="space-y-5">
            <form onSubmit={saveAttribute} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="text-lg font-semibold text-[#08205B]">{selectedAttribute ? "Edit attribute" : "Create attribute"}</h2>
              {categoryDisabled && <p className="text-sm text-amber-700">This category is disabled. Enable it before changing its attribute configuration.</p>}
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="text-xs font-semibold text-slate-600">
                  Attribute name
                  <input required maxLength={160} value={draft.name} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-normal text-slate-900" />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Code
                  <input required maxLength={120} pattern="[a-zA-Z0-9][a-zA-Z0-9_-]*" value={draft.code} onChange={(event) => setDraft((current) => ({ ...current, code: event.target.value }))} className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-normal text-slate-900" />
                </label>
              </div>
              <label className="block text-xs font-semibold text-slate-600">
                Description
                <textarea maxLength={2000} rows={2} value={draft.description} onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))} className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-normal text-slate-900" />
              </label>
              <div className="grid gap-4 sm:grid-cols-3">
                <label className="text-xs font-semibold text-slate-600">
                  Input type
                  <select value={draft.attributeType} onChange={(event) => setDraft((current) => {
                    const attributeType = event.target.value as AttributeDraft["attributeType"];
                    return {
                      ...current,
                      attributeType,
                      ...(attributeType === "SELECT" || attributeType === "MULTI_SELECT" ? {} : { variantDefining: false }),
                    };
                  })} className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900">
                    {attributeTypes.map((type) => <option key={type} value={type}>{type.replace("_", " ")}</option>)}
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Display order
                  <input type="number" step="1" value={draft.sortOrder} onChange={(event) => setDraft((current) => ({ ...current, sortOrder: event.target.value }))} className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-normal text-slate-900" />
                </label>
                <div className="flex flex-col justify-end gap-2 pb-2">
                  <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={draft.required}
                      disabled={draft.requiredLocked}
                      onChange={(event) => setDraft((current) => ({ ...current, required: event.target.checked }))}
                    />
                    Required before verification
                  </label>
                  <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={draft.requiredLocked}
                      onChange={(event) => setDraft((current) => ({
                        ...current,
                        requiredLocked: event.target.checked,
                        required: event.target.checked ? true : current.required,
                      }))}
                    />
                    Required and locked for sellers
                  </label>
                  <label className="inline-flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={draft.variantDefining} disabled={draft.attributeType !== "SELECT" && draft.attributeType !== "MULTI_SELECT"} onChange={(event) => setDraft((current) => ({ ...current, variantDefining: event.target.checked }))} /> Defines variant combinations</label>
                  {selectedAttribute && <label className="inline-flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={draft.enabled} onChange={(event) => setDraft((current) => ({ ...current, enabled: event.target.checked }))} /> Attribute enabled</label>}
                </div>
              </div>
              <button type="submit" disabled={savingAttribute || categoryDisabled} className="rounded-lg bg-[#08205B] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
                {savingAttribute ? "Saving..." : selectedAttribute ? "Save changes" : "Create attribute"}
              </button>
            </form>

            {selectedAttribute && (
              <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
                <div>
                  <h2 className="text-lg font-semibold text-[#08205B]">Allowed values</h2>
                  <p className="mt-1 text-sm text-slate-500">SELECT attributes require an active configured value. TEXT accepts any non-empty seller-entered value; NUMBER and BOOLEAN are validated by their formats.</p>
                </div>
                {loadingValues ? (
                  <p role="status" className="text-sm text-slate-500">Loading allowed values...</p>
                ) : values.length ? (
                  <div className="space-y-3">
                    {values.map((item) => (
                      <AttributeValueEditor key={item.id} item={item} disabled={savingValue || categoryDisabled} onSave={updateValue} />
                    ))}
                  </div>
                ) : (
                  <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-500">No allowed values configured.</p>
                )}
                <form onSubmit={saveNewValue} className="grid gap-3 rounded-xl border border-dashed border-slate-300 p-4 sm:grid-cols-[1fr_1fr_7rem_auto]">
                  <label className="text-xs font-semibold text-slate-600">Value code<input required maxLength={120} pattern="[a-zA-Z0-9][a-zA-Z0-9_-]*" value={newValue.code} onChange={(event) => setNewValue((current) => ({ ...current, code: event.target.value }))} className="mt-1 block w-full rounded-md border border-slate-300 px-2.5 py-2 text-sm font-normal" /></label>
                  <label className="text-xs font-semibold text-slate-600">Allowed value<input required maxLength={160} value={newValue.value} onChange={(event) => setNewValue((current) => ({ ...current, value: event.target.value }))} className="mt-1 block w-full rounded-md border border-slate-300 px-2.5 py-2 text-sm font-normal" /></label>
                  <label className="text-xs font-semibold text-slate-600">Order<input type="number" step="1" value={newValue.sortOrder} onChange={(event) => setNewValue((current) => ({ ...current, sortOrder: event.target.value }))} className="mt-1 block w-full rounded-md border border-slate-300 px-2.5 py-2 text-sm font-normal" /></label>
                  <button type="submit" disabled={savingValue || categoryDisabled} className="self-end rounded-lg border border-[#08205B] px-3 py-2 text-xs font-semibold text-[#08205B] disabled:opacity-50">{savingValue ? "Saving..." : "Add value"}</button>
                </form>
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function AttributeValueEditor({
  item,
  disabled,
  onSave,
}: {
  item: MarketplaceProductAttributeValue;
  disabled: boolean;
  onSave: (valueId: string, payload: Partial<{ code: string; value: string; enabled: boolean; sortOrder: number }>) => Promise<void>;
}) {
  const [code, setCode] = useState(item.code);
  const [value, setValue] = useState(item.value);
  const [sortOrder, setSortOrder] = useState(String(item.sort_order));

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void onSave(item.id, { code: code.trim(), value: value.trim(), sortOrder: Number(sortOrder) });
      }}
      className="grid gap-3 rounded-xl border border-slate-200 p-3 sm:grid-cols-[1fr_1fr_6rem_auto_auto]"
    >
      <label className="text-xs font-semibold text-slate-600">Code<input required maxLength={120} pattern="[a-zA-Z0-9][a-zA-Z0-9_-]*" value={code} onChange={(event) => setCode(event.target.value)} className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm font-normal" /></label>
      <label className="text-xs font-semibold text-slate-600">Value<input required maxLength={160} value={value} onChange={(event) => setValue(event.target.value)} className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm font-normal" /></label>
      <label className="text-xs font-semibold text-slate-600">Order<input type="number" step="1" value={sortOrder} onChange={(event) => setSortOrder(event.target.value)} className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm font-normal" /></label>
      <label className="inline-flex items-center gap-2 self-end pb-2 text-xs text-slate-700"><input type="checkbox" checked={item.enabled} disabled={disabled} onChange={(event) => void onSave(item.id, { enabled: event.target.checked })} /> Active</label>
      <button type="submit" disabled={disabled} className="self-end rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-50">Save</button>
    </form>
  );
}

export default function ProductAttributeManagementPage() {
  return <ProtectedRoute roles={["SUPER_ADMIN"]}><ProductAttributeManagement /></ProtectedRoute>;
}
