ALTER TABLE marketplace_product_attribute_assignments
  ADD COLUMN customer_selectable BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN customer_selection_required BOOLEAN NOT NULL DEFAULT FALSE;

-- Preserve existing buyer choices for non-variant SELECT attributes.
UPDATE marketplace_product_attribute_assignments assignment
SET customer_selectable = TRUE
FROM marketplace_product_attributes attribute
WHERE attribute.id = assignment.attribute_id
  AND attribute.variant_defining = FALSE
  AND attribute.attribute_type IN ('SELECT', 'MULTI_SELECT');

ALTER TABLE marketplace_product_attribute_assignments
  ADD CONSTRAINT marketplace_product_attribute_customer_selection_check
  CHECK (
    customer_selection_required = FALSE
    OR customer_selectable = TRUE
  );