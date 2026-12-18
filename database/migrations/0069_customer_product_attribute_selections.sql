ALTER TABLE marketplace_cart_items
  ADD COLUMN selection_signature varchar(64) NOT NULL DEFAULT '';

DROP INDEX IF EXISTS marketplace_cart_items_simple_product_uq;
DROP INDEX IF EXISTS marketplace_cart_items_variant_uq;

CREATE UNIQUE INDEX marketplace_cart_items_simple_product_selection_uq
  ON marketplace_cart_items(cart_id, product_id, selection_signature)
  WHERE variant_id IS NULL;

CREATE UNIQUE INDEX marketplace_cart_items_variant_selection_uq
  ON marketplace_cart_items(cart_id, product_id, variant_id, selection_signature)
  WHERE variant_id IS NOT NULL;

ALTER TABLE marketplace_order_items
  ADD COLUMN product_attribute_selections_snapshot jsonb
    NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN product_attribute_selections_signature varchar(64)
    NOT NULL DEFAULT '';

ALTER TABLE marketplace_order_items
  ADD CONSTRAINT marketplace_order_items_attribute_selections_json_check
  CHECK (jsonb_typeof(product_attribute_selections_snapshot) = 'array');

ALTER TABLE marketplace_cart_items
  ADD CONSTRAINT marketplace_cart_items_id_product_uq
  UNIQUE (id, product_id);
CREATE TABLE marketplace_cart_item_attribute_selections (
  cart_item_id uuid NOT NULL,
  product_id uuid NOT NULL,
  attribute_id uuid NOT NULL,
  attribute_value_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),

  PRIMARY KEY (cart_item_id, attribute_id, attribute_value_id),

  FOREIGN KEY (cart_item_id, product_id)
    REFERENCES marketplace_cart_items(id, product_id)
    ON DELETE CASCADE,

  FOREIGN KEY (product_id, attribute_id, attribute_value_id)
    REFERENCES marketplace_product_attribute_assignment_values(
      product_id, attribute_id, attribute_value_id
    )
    ON DELETE RESTRICT
);

CREATE INDEX marketplace_cart_item_attribute_selections_product_idx
  ON marketplace_cart_item_attribute_selections(product_id, attribute_id);