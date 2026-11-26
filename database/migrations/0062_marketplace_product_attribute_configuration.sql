ALTER TABLE marketplace_product_attributes
  ADD COLUMN description text,
  ADD COLUMN attribute_type varchar(20) NOT NULL DEFAULT 'MULTI_SELECT'
    CHECK (attribute_type IN (
      'SELECT',
      'MULTI_SELECT',
      'TEXT',
      'NUMBER',
      'BOOLEAN'
    )),
  ADD COLUMN required boolean NOT NULL DEFAULT false;

CREATE INDEX marketplace_product_attributes_required_idx
  ON marketplace_product_attributes(category_id, required)
  WHERE enabled = true AND required = true;

ALTER TABLE marketplace_product_attribute_assignments
  ADD COLUMN text_value text;
