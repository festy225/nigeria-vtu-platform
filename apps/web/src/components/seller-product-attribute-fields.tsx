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
  includedAttributeIds,
  requiredStatuses,
  onChange,
  onToggleIncluded,
  onRequiredChange,
  disabled = false,
  disabledAttributeIds = [],
}: {
  attributes: SellerProductAttributeOption[];
  valueIds: Record<string, string[]>;
  values: Record<string, string>;
  includedAttributeIds: string[];
  requiredStatuses: Record<string, boolean>;
  onChange: (attributeId: string, valueIds: string[], value: string) => void;
  onToggleIncluded: (attributeId: string, included: boolean) => void;
  onRequiredChange: (attributeId: string, required: boolean) => void;
  disabled?: boolean;
  disabledAttributeIds?: string[];
}) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {attributes.map((attribute) => {
        const selected = valueIds[attribute.id] ?? [];
        const value = values[attribute.id] ?? '';
        const fieldId = `product-attribute-${attribute.id}`;
        const typeLabel = attribute.attribute_type.replace('_', ' ').toLowerCase();
        const locked = attribute.required_locked;
        const included = locked || includedAttributeIds.includes(attribute.id);
        const required = locked || (requiredStatuses[attribute.id] ?? attribute.required);
        const fieldDisabled = disabled || disabledAttributeIds.includes(attribute.id);

        return (
          <fieldset key={attribute.id} className="min-w-0 rounded-md border border-slate-200 p-3">
            <legend className="px-1 text-sm font-semibold text-slate-700">
              {attribute.name}
              {included && required && <span className="ml-1 text-rose-700">*</span>}
            </legend>

            <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={included}
                  disabled={disabled || locked}
                  onChange={(event) => onToggleIncluded(attribute.id, event.target.checked)}
                />
                Include for this product
              </label>

              {included && (
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={required}
                    disabled={disabled || locked}
                    onChange={(event) => onRequiredChange(attribute.id, event.target.checked)}
                  />
                  Required
                </label>
              )}

              {locked && (
                <span className="font-medium text-amber-700">
                  Required by admin · locked
                </span>
              )}
            </div>

            {!included ? (
              <p className="text-xs text-slate-500">
                This category attribute is not assigned to the product.
              </p>
            ) : (
              <>
                <p className="mb-3 text-xs text-slate-500">
                  {typeLabel}
                  {attribute.description ? ` · ${attribute.description}` : ''}
                  {required ? ' · required before submission' : ' · optional'}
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
                      required={required}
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
              </>
            )}
          </fieldset>
        );
      })}
    </div>
  );
}