-- CHIMZO product-specific required attribute settings.
-- Existing product assignments are preserved.

ALTER TABLE marketplace_product_attributes
    ADD COLUMN required_locked BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE marketplace_product_attribute_assignments
    ADD COLUMN required BOOLEAN NOT NULL DEFAULT FALSE;

-- Preserve the existing category-required behaviour for
-- assignments that already exist.
UPDATE marketplace_product_attribute_assignments AS assignment
SET required = attribute.required
FROM marketplace_product_attributes AS attribute
WHERE attribute.id = assignment.attribute_id;

-- A locked attribute must have its category default set to required.
ALTER TABLE marketplace_product_attributes
    ADD CONSTRAINT marketplace_product_attributes_required_locked_check
    CHECK (NOT required_locked OR required);