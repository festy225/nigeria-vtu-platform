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

            <p className="mb-3 text-xs text-slate-500">
              {typeLabel}
              {attribute.description ? ` · ${attribute.description}` : ''}
              {attribute.required ? ' · required before submission' : ''}
            </p>

            {attribute.attribute_type === 'SELECT' ? (
              <div className="flex flex-wrap gap-2">
                {attribute.values.length ? attribute.values.map((option) => {
                  const isSelected = selected[0] === option.id;

                  return (
                    <button
                      key={option.id}
                      type="button"
                      disabled={fieldDisabled}
                      aria-pressed={isSelected}
                      onClick={() => onChange(
                        attribute.id,
                        isSelected ? [] : [option.id],
                        '',
                      )}
                      className={`rounded-md border px-3 py-2 text-sm font-medium transition ${
                        isSelected
                          ? 'border-blue-700 bg-blue-50 text-blue-800 ring-1 ring-blue-700'
                          : 'border-slate-300 bg-white text-slate-700 hover:border-blue-500 hover:bg-blue-50'
                      } disabled:cursor-not-allowed disabled:opacity-50`}
                    >
                      {option.value}
                    </button>
                  );
                }) : (
                  <p className="text-sm text-slate-500">No active values are configured.</p>
                )}
              </div>
            ) : attribute.attribute_type === 'MULTI_SELECT' ? (
              <div className="flex flex-wrap gap-2">
                {attribute.values.length ? attribute.values.map((option) => {
                  const isSelected = selected.includes(option.id);

                  return (
                    <button
                      key={option.id}
                      type="button"
                      disabled={fieldDisabled}
                      aria-pressed={isSelected}
                      onClick={() => {
                        const next = isSelected
                          ? selected.filter((id) => id !== option.id)
                          : Array.from(new Set([...selected, option.id]));

                        onChange(attribute.id, next, '');
                      }}
                      className={`inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium transition ${
                        isSelected
                          ? 'border-blue-700 bg-blue-50 text-blue-800 ring-1 ring-blue-700'
                          : 'border-slate-300 bg-white text-slate-700 hover:border-blue-500 hover:bg-blue-50'
                      } disabled:cursor-not-allowed disabled:opacity-50`}
                    >
                      <span
                        className={`flex h-4 w-4 items-center justify-center rounded border text-xs ${
                          isSelected
                            ? 'border-blue-700 bg-blue-700 text-white'
                            : 'border-slate-400 bg-white'
                        }`}
                        aria-hidden="true"
                      >
                        {isSelected ? '✓' : ''}
                      </span>
                      {option.value}
                    </button>
                  );
                }) : (
                  <p className="text-sm text-slate-500">No active values are configured.</p>
                )}
              </div>
            ) : attribute.attribute_type === 'BOOLEAN' ? (
              <div className="flex flex-wrap gap-2">
                {(attribute.values.length
                  ? attribute.values
                  : [
                    { id: 'true', value: 'true' },
                    { id: 'false', value: 'false' },
                  ]
                ).map((option) => {
                  const optionValue = option.value.toLowerCase();
                  const displayValue = optionValue === 'true'
                    ? 'Yes'
                    : optionValue === 'false'
                      ? 'No'
                      : option.value;
                  const isSelected = value === option.value;

                  return (
                    <button
                      key={option.id}
                      type="button"
                      disabled={fieldDisabled}
                      aria-pressed={isSelected}
                      onClick={() => onChange(
                        attribute.id,
                        [],
                        isSelected ? '' : option.value,
                      )}
                      className={`rounded-md border px-4 py-2 text-sm font-medium transition ${
                        isSelected
                          ? 'border-blue-700 bg-blue-50 text-blue-800 ring-1 ring-blue-700'
                          : 'border-slate-300 bg-white text-slate-700 hover:border-blue-500 hover:bg-blue-50'
                      } disabled:cursor-not-allowed disabled:opacity-50`}
                    >
                      {displayValue}
                    </button>
                  );
                })}
              </div>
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