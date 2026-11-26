-- CHIMZO Fashion attribute correction.
-- Preserve existing attribute IDs, products and assignments.
-- Convert legacy bundled values into individual selectable values.

WITH fashion AS (
    SELECT id FROM marketplace_product_categories WHERE slug = 'fashion'
),
specs (code, name, attribute_type, required, variant_defining, sort_order, aliases) AS (
    VALUES
        ('size', 'Size', 'MULTI_SELECT', false, true, 10, ARRAY['size']::text[]),
        ('colour', 'Colour', 'MULTI_SELECT', false, true, 20, ARRAY['colour', 'color']::text[]),
        ('material', 'Material', 'MULTI_SELECT', false, false, 30, ARRAY['material']::text[]),
        ('style', 'Style', 'MULTI_SELECT', false, false, 40, ARRAY['style']::text[]),
        ('gender', 'Gender', 'SELECT', false, false, 50, ARRAY['gender']::text[]),
        ('brand', 'Brand', 'TEXT', false, false, 60, ARRAY['brand']::text[]),
        ('sleeve-type', 'Sleeve-Type', 'MULTI_SELECT', false, false, 70,
            ARRAY['sleeve-type', 'sleeve_type', 'sleeve type']::text[])
)
INSERT INTO marketplace_product_attributes (
    category_id, code, name, attribute_type, required,
    variant_defining, enabled, sort_order
)
SELECT fashion.id, specs.code, specs.name, specs.attribute_type,
       specs.required, specs.variant_defining, true, specs.sort_order
FROM fashion
CROSS JOIN specs
WHERE NOT EXISTS (
    SELECT 1
    FROM marketplace_product_attributes existing
    WHERE existing.category_id = fashion.id
      AND (
          lower(existing.code) = ANY(specs.aliases)
          OR lower(existing.name) = ANY(specs.aliases)
      )
);

WITH fashion AS (
    SELECT id FROM marketplace_product_categories WHERE slug = 'fashion'
),
specs (code, name, attribute_type, required, variant_defining, sort_order, aliases) AS (
    VALUES
        ('size', 'Size', 'MULTI_SELECT', false, true, 10, ARRAY['size']::text[]),
        ('colour', 'Colour', 'MULTI_SELECT', false, true, 20, ARRAY['colour', 'color']::text[]),
        ('material', 'Material', 'MULTI_SELECT', false, false, 30, ARRAY['material']::text[]),
        ('style', 'Style', 'MULTI_SELECT', false, false, 40, ARRAY['style']::text[]),
        ('gender', 'Gender', 'SELECT', false, false, 50, ARRAY['gender']::text[]),
        ('brand', 'Brand', 'TEXT', false, false, 60, ARRAY['brand']::text[]),
        ('sleeve-type', 'Sleeve-Type', 'MULTI_SELECT', false, false, 70,
            ARRAY['sleeve-type', 'sleeve_type', 'sleeve type']::text[])
)
UPDATE marketplace_product_attributes attribute
SET name = specs.name,
    attribute_type = specs.attribute_type,
    required = specs.required,
    variant_defining = specs.variant_defining,
    enabled = true,
    sort_order = specs.sort_order,
    updated_at = now()
FROM fashion
CROSS JOIN specs
WHERE attribute.category_id = fashion.id
  AND (
      lower(attribute.code) = ANY(specs.aliases)
      OR lower(attribute.name) = ANY(specs.aliases)
  );

-- Seed individual selectable values. Existing values are retained.
WITH value_specs (attribute_code, value_code, value, sort_order) AS (
    VALUES
        ('size', 'xs', 'XS', 10),
        ('size', 's', 'S', 20),
        ('size', 'm', 'M', 30),
        ('size', 'l', 'L', 40),
        ('size', 'xl', 'XL', 50),
        ('size', 'xxl', 'XXL', 60),
        ('size', 'xxxl', 'XXXL', 70),
        ('size', '4xl', '4XL', 80),
        ('size', '5xl', '5XL', 90),
        ('size', 'one-size', 'One Size', 100),

        ('colour', 'black', 'Black', 10),
        ('colour', 'white', 'White', 20),
        ('colour', 'blue', 'Blue', 30),
        ('colour', 'red', 'Red', 40),
        ('colour', 'green', 'Green', 50),
        ('colour', 'yellow', 'Yellow', 60),
        ('colour', 'pink', 'Pink', 70),
        ('colour', 'purple', 'Purple', 80),
        ('colour', 'orange', 'Orange', 90),
        ('colour', 'brown', 'Brown', 100),
        ('colour', 'grey', 'Grey', 110),
        ('colour', 'navy', 'Navy', 120),
        ('colour', 'beige', 'Beige', 130),
        ('colour', 'cream', 'Cream', 140),
        ('colour', 'gold', 'Gold', 150),
        ('colour', 'silver', 'Silver', 160),
        ('colour', 'multicolour', 'Multicolour', 170),

        ('material', 'cotton', 'Cotton', 10),
        ('material', 'denim', 'Denim', 20),
        ('material', 'polyester', 'Polyester', 30),
        ('material', 'linen', 'Linen', 40),
        ('material', 'wool', 'Wool', 50),
        ('material', 'silk', 'Silk', 60),
        ('material', 'leather', 'Leather', 70),
        ('material', 'nylon', 'Nylon', 80),
        ('material', 'satin', 'Satin', 90),
        ('material', 'chiffon', 'Chiffon', 100),
        ('material', 'ankara', 'Ankara', 110),
        ('material', 'lace', 'Lace', 120),
        ('material', 'velvet', 'Velvet', 130),
        ('material', 'spandex', 'Spandex', 140),
        ('material', 'rayon', 'Rayon', 150),

        ('style', 'casual', 'Casual', 10),
        ('style', 'formal', 'Formal', 20),
        ('style', 'traditional', 'Traditional', 30),
        ('style', 'business', 'Business', 40),
        ('style', 'sportswear', 'Sportswear', 50),
        ('style', 'streetwear', 'Streetwear', 60),
        ('style', 'party', 'Party', 70),
        ('style', 'vintage', 'Vintage', 80),

        ('gender', 'men', 'Men', 10),
        ('gender', 'women', 'Women', 20),
        ('gender', 'unisex', 'Unisex', 30),
        ('gender', 'boys', 'Boys', 40),
        ('gender', 'girls', 'Girls', 50),
        ('gender', 'babies', 'Babies', 60),

        ('sleeve-type', 'short-sleeve', 'Short Sleeve', 10),
        ('sleeve-type', 'long-sleeve', 'Long Sleeve', 20),
        ('sleeve-type', 'sleeveless', 'Sleeveless', 30),
        ('sleeve-type', 'three-quarter-sleeve', 'Three-Quarter Sleeve', 40),
        ('sleeve-type', 'cap-sleeve', 'Cap Sleeve', 50)
),
fashion AS (
    SELECT id FROM marketplace_product_categories WHERE slug = 'fashion'
)
INSERT INTO marketplace_product_attribute_values (
    attribute_id, code, value, enabled, sort_order
)
SELECT attribute.id, value_specs.value_code, value_specs.value,
       true, value_specs.sort_order
FROM fashion
JOIN marketplace_product_attributes attribute
    ON attribute.category_id = fashion.id
JOIN value_specs
    ON lower(attribute.name) = value_specs.attribute_code
WHERE NOT EXISTS (
    SELECT 1
    FROM marketplace_product_attribute_values existing
    WHERE existing.attribute_id = attribute.id
      AND (
          lower(existing.code) = lower(value_specs.value_code)
          OR lower(existing.value) = lower(value_specs.value)
      )
);

-- Do not remove assignment values if existing variants depend on them.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM marketplace_product_variant_attribute_values variant_value
        JOIN marketplace_product_attributes attribute
            ON attribute.id = variant_value.attribute_id
        JOIN marketplace_product_categories category
            ON category.id = attribute.category_id
        WHERE category.slug = 'fashion'
    ) THEN
        RAISE EXCEPTION
            'Migration stopped: Fashion variant attribute records exist. Review them before migrating bundled values.';
    END IF;
END $$;

-- Snapshot the exact bundled values selected by each product.
-- This is essential: do not infer selections from attribute definitions.
CREATE TEMP TABLE chimzo_fashion_legacy_selections
ON COMMIT DROP AS
SELECT
    selected.product_id,
    selected.attribute_id,
    selected.attribute_value_id,
    old_value.value AS old_value
FROM marketplace_product_attribute_assignment_values selected
JOIN marketplace_product_attribute_values old_value
    ON old_value.id = selected.attribute_value_id
   AND old_value.attribute_id = selected.attribute_id
JOIN marketplace_product_attributes attribute
    ON attribute.id = selected.attribute_id
JOIN marketplace_product_categories category
    ON category.id = attribute.category_id
WHERE category.slug = 'fashion'
  AND position(',' IN old_value.value) > 0;

-- Remove only the bundled selections captured above.
-- Keep the product attribute assignment records themselves.
DELETE FROM marketplace_product_attribute_assignment_values selected
USING chimzo_fashion_legacy_selections legacy
WHERE selected.product_id = legacy.product_id
  AND selected.attribute_id = legacy.attribute_id
  AND selected.attribute_value_id = legacy.attribute_value_id;

-- Restore each product's actual selections as individual values.
-- Men Native is normalised to Gender = Men as agreed.
INSERT INTO marketplace_product_attribute_assignment_values (
    product_id,
    attribute_id,
    attribute_value_id
)
SELECT DISTINCT
    legacy.product_id,
    legacy.attribute_id,
    new_value.id
FROM chimzo_fashion_legacy_selections legacy
JOIN marketplace_product_attributes attribute
    ON attribute.id = legacy.attribute_id
JOIN marketplace_products product
    ON product.id = legacy.product_id
CROSS JOIN LATERAL regexp_split_to_table(legacy.old_value, ',') AS token(value)
JOIN marketplace_product_attribute_values new_value
    ON new_value.attribute_id = legacy.attribute_id
   AND lower(new_value.value) = lower(
       CASE
           WHEN lower(attribute.name) = 'gender'
            AND lower(product.name) = 'men native'
           THEN 'Men'
           ELSE btrim(token.value)
       END
   )
WHERE btrim(token.value) <> ''
ON CONFLICT (product_id, attribute_id, attribute_value_id) DO NOTHING;

-- Hide the old bundled values without deleting referenced records.
UPDATE marketplace_product_attribute_values old_value
SET enabled = false,
    updated_at = now()
FROM marketplace_product_attributes attribute
JOIN marketplace_product_categories category
    ON category.id = attribute.category_id
WHERE old_value.attribute_id = attribute.id
  AND attribute.category_id = category.id
  AND category.slug = 'fashion'
  AND position(',' IN old_value.value) > 0;
