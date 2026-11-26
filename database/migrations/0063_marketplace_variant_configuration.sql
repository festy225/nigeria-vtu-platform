ALTER TABLE marketplace_product_attributes
  ADD COLUMN variant_defining boolean NOT NULL DEFAULT false;

UPDATE marketplace_product_attributes attribute
SET variant_defining = true
WHERE EXISTS (
  SELECT 1
  FROM marketplace_product_variant_attribute_values selected
  WHERE selected.attribute_id = attribute.id
);

ALTER TABLE marketplace_product_variants
  ADD COLUMN image_media_id uuid
    REFERENCES marketplace_product_media(id) ON DELETE SET NULL;

CREATE INDEX marketplace_product_variants_image_media_idx
  ON marketplace_product_variants(image_media_id)
  WHERE image_media_id IS NOT NULL;
