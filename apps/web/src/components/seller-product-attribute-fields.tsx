'use client';

import type {
  MarketplaceProductAttribute,
  MarketplaceProductAttributeValue,
} from '@/lib/api';

export type SellerProductAttributeOption = MarketplaceProductAttribute & {
  values: MarketplaceProductAttributeValue[];
};

export function SellerProductAttributeFields({
  attributes,
  valueIds,
  values,
  onChange,
  disabled = false,
  disabledAttributeIds = [],
  enforceRequired = false,
}: {
  attributes: SellerProductAttributeOption[];
  valueIds: Record<string, string[]>;
  values: Record<string, string>;
  onChange: (attributeId: string, valueIds: string[], value: string) => void;
  disabled?: boolean;
  disabledAttributeIds?: string[];
  enforceRequired?: boolean;
}) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {attributes.map((attribute) => {
        const selected = valueIds[attribute.id] ?? [];
        const value = values[attribute.id] ?? '';
        const fieldId = `product-attribute-${attribute.id}`;
        const typeLabel = attribute.attribute_type.replace('_', ' ').toLowerCase();
        const fieldDisabled = disabled || disabledAttributeIds.includes(attribute.id);

        return (
          <fieldset key={attribute.id} className="min-w-0 rounded-md border border-slate-200 p-3">
            <legend className="px-1 text-sm font-semibold text-slate-700">
              {attribute.name}
              {attribute.required && <span className="ml-1 text-rose-700">*</span>}
            </legend>
            <p className="mb-2 text-xs text-slate-500">
              {typeLabel}
              {attribute.description ? ` · ${attribute.description}` : ''}
              {attribute.required ? ' · required before submission' : ''}
            </p>
            {attribute.attribute_type === 'SELECT' ? (
              <select
                id={fieldId}
                value={selected[0] ?? ''}
                required={enforceRequired && attribute.required}
                disabled={fieldDisabled}
                onChange={(event) => onChange(attribute.id, event.target.value ? [event.target.value] : [], '')}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100"
              >
                <option value="">Select {attribute.name.toLowerCase()}</option>
                {attribute.values.map((option) => (
                  <option key={option.id} value={option.id}>{option.value}</option>
                ))}
              </select>
            ) : attribute.attribute_type === 'MULTI_SELECT' ? (
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {attribute.values.length ? attribute.values.map((option) => (
                  <label key={option.id} className="inline-flex items-center gap-2 text-sm text-slate-600">
                    <input
                      type="checkbox"
                      disabled={fieldDisabled}
                      checked={selected.includes(option.id)}
                      onChange={(event) => {
                        const next = event.target.checked
                          ? Array.from(new Set([...selected, option.id]))
                          : selected.filter((id) => id !== option.id);
                        onChange(attribute.id, next, '');
                      }}
                    />
                    {option.value}
                  </label>
                )) : <p className="text-sm text-slate-500">No active values are configured.</p>}
              </div>
            ) : attribute.attribute_type === 'BOOLEAN' ? (
              <select
                id={fieldId}
                value={value}
                required={enforceRequired && attribute.required}
                disabled={fieldDisabled}
                onChange={(event) => onChange(attribute.id, [], event.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100"
              >
                <option value="">Choose yes or no</option>
                {(attribute.values.length
                  ? attribute.values
                  : [
                    { id: 'true', value: 'true' },
                    { id: 'false', value: 'false' },
                  ]
                ).map((option) => (
                  <option key={option.id} value={option.value}>
                    {option.value.toLowerCase() === 'true'
                      ? 'Yes'
                      : option.value.toLowerCase() === 'false'
                        ? 'No'
                        : option.value}
                  </option>
                ))}
              </select>
            ) : (
              <>
                <input
                  id={fieldId}
                  type={attribute.attribute_type === 'NUMBER' ? 'number' : 'text'}
                  step={attribute.attribute_type === 'NUMBER' ? 'any' : undefined}
                  list={attribute.values.length ? `${fieldId}-values` : undefined}
                  maxLength={attribute.attribute_type === 'TEXT' ? 2000 : undefined}
                  value={value}
                  required={enforceRequired && attribute.required}
                  disabled={fieldDisabled}
                  onChange={(event) => onChange(attribute.id, [], event.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                />
                {attribute.values.length > 0 && (
                  <datalist id={`${fieldId}-values`}>
                    {attribute.values.map((option) => (
                      <option key={option.id} value={option.value} />
                    ))}
                  </datalist>
                )}
              </>
            )}
          </fieldset>
        );
      })}
    </div>
  );
}
