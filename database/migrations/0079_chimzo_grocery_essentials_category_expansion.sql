-- ============================================================
-- CHIMZO 0079
-- GROCERY & ESSENTIALS CATEGORY EXPANSION
--
-- Preserves the existing root and existing department IDs.
-- Renames four existing departments, adds six departments,
-- and creates 85 subcategories.
--
-- This migration intentionally fails on conflicting slugs
-- or unexpected existing category relationships.
-- ============================================================

DO $$
DECLARE
    v_root_count integer;
BEGIN
    SELECT COUNT(*)
    INTO v_root_count
    FROM marketplace_product_categories
    WHERE id = 'b1a25f5d-f3b6-4eb5-a3eb-8edf882fbed3'::uuid
      AND slug = 'grocery-essentials'
      AND parent_id IS NULL
      AND enabled = true;

    IF v_root_count <> 1 THEN
        RAISE EXCEPTION
            'Grocery & Essentials root validation failed. Expected the approved root ID, slug and enabled status.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM marketplace_product_categories
        WHERE id = '57d318ac-a07a-42a7-bd9b-a8bc0f73622b'::uuid
          AND slug = 'food-pantry'
          AND parent_id = 'b1a25f5d-f3b6-4eb5-a3eb-8edf882fbed3'::uuid
    ) THEN
        RAISE EXCEPTION 'Existing Food & Pantry department does not match the approved ID and parent.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM marketplace_product_categories
        WHERE id = '5915e15b-0888-492b-9c94-edbf39390294'::uuid
          AND slug = 'beverages'
          AND parent_id = 'b1a25f5d-f3b6-4eb5-a3eb-8edf882fbed3'::uuid
    ) THEN
        RAISE EXCEPTION 'Existing Beverages department does not match the approved ID and parent.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM marketplace_product_categories
        WHERE id = '8a052fd0-9db4-4b2b-8724-3f21ad59a114'::uuid
          AND slug = 'fresh-produce'
          AND parent_id = 'b1a25f5d-f3b6-4eb5-a3eb-8edf882fbed3'::uuid
    ) THEN
        RAISE EXCEPTION 'Existing Fresh Produce department does not match the approved ID and parent.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM marketplace_product_categories
        WHERE id = '38d26901-a2d8-44d4-bd14-44dd1c84a147'::uuid
          AND slug = 'household-cleaning'
          AND parent_id = 'b1a25f5d-f3b6-4eb5-a3eb-8edf882fbed3'::uuid
    ) THEN
        RAISE EXCEPTION 'Existing Household Cleaning department does not match the approved ID and parent.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM marketplace_product_categories
        WHERE slug IN (
            'food-cupboard-pantry',
            'fresh-fruits-vegetables',
            'meat-poultry-seafood',
            'dairy-eggs-chilled-foods',
            'bakery-breakfast',
            'frozen-foods-ice-cream',
            'snacks-sweets-confectionery',
            'household-cleaning-paper-products',
            'organic-special-diet-health-foods'
        )
        AND id NOT IN (
            '57d318ac-a07a-42a7-bd9b-a8bc0f73622b'::uuid,
            '38d26901-a2d8-44d4-bd14-44dd1c84a147'::uuid
        )
    ) THEN
        RAISE EXCEPTION 'A target Grocery & Essentials department slug is already assigned to another category.';
    END IF;
END $$;

-- Preserve existing department IDs while applying approved names/slugs.
UPDATE marketplace_product_categories
SET name = 'Food Cupboard & Pantry',
    slug = 'food-cupboard-pantry',
    sort_order = 10,
    enabled = true,
    updated_at = now()
WHERE id = '57d318ac-a07a-42a7-bd9b-a8bc0f73622b'::uuid;

UPDATE marketplace_product_categories
SET name = 'Fresh Fruits & Vegetables',
    slug = 'fresh-fruits-vegetables',
    sort_order = 20,
    enabled = true,
    updated_at = now()
WHERE id = '8a052fd0-9db4-4b2b-8724-3f21ad59a114'::uuid;

UPDATE marketplace_product_categories
SET name = 'Beverages',
    slug = 'beverages',
    sort_order = 60,
    enabled = true,
    updated_at = now()
WHERE id = '5915e15b-0888-492b-9c94-edbf39390294'::uuid;

UPDATE marketplace_product_categories
SET name = 'Household Cleaning & Paper Products',
    slug = 'household-cleaning-paper-products',
    sort_order = 90,
    enabled = true,
    updated_at = now()
WHERE id = '38d26901-a2d8-44d4-bd14-44dd1c84a147'::uuid;

-- Add six new departments.
INSERT INTO marketplace_product_categories
    (parent_id, slug, name, enabled, sort_order)
VALUES
    ('b1a25f5d-f3b6-4eb5-a3eb-8edf882fbed3', 'meat-poultry-seafood', 'Meat, Poultry & Seafood', true, 30),
    ('b1a25f5d-f3b6-4eb5-a3eb-8edf882fbed3', 'dairy-eggs-chilled-foods', 'Dairy, Eggs & Chilled Foods', true, 40),
    ('b1a25f5d-f3b6-4eb5-a3eb-8edf882fbed3', 'bakery-breakfast', 'Bakery & Breakfast', true, 50),
    ('b1a25f5d-f3b6-4eb5-a3eb-8edf882fbed3', 'frozen-foods-ice-cream', 'Frozen Foods & Ice Cream', true, 70),
    ('b1a25f5d-f3b6-4eb5-a3eb-8edf882fbed3', 'snacks-sweets-confectionery', 'Snacks, Sweets & Confectionery', true, 80),
    ('b1a25f5d-f3b6-4eb5-a3eb-8edf882fbed3', 'organic-special-diet-health-foods', 'Organic, Special Diet & Health Foods', true, 100);

-- Expected subcategory catalogue.
CREATE TEMP TABLE chimzo_0079_expected_categories (
    parent_slug text NOT NULL,
    slug text PRIMARY KEY,
    name text NOT NULL,
    sort_order integer NOT NULL
);

INSERT INTO chimzo_0079_expected_categories
    (parent_slug, slug, name, sort_order)
VALUES
    -- Food Cupboard & Pantry (12)
    ('food-cupboard-pantry', 'rice-grains', 'Rice & Grains', 10),
    ('food-cupboard-pantry', 'beans-legumes', 'Beans & Legumes', 20),
    ('food-cupboard-pantry', 'garri-cassava-products', 'Garri & Cassava Products', 30),
    ('food-cupboard-pantry', 'yam-flour-swallow-foods', 'Yam Flour & Swallow Foods', 40),
    ('food-cupboard-pantry', 'pasta-noodles', 'Pasta & Noodles', 50),
    ('food-cupboard-pantry', 'flour-baking-ingredients', 'Flour & Baking Ingredients', 60),
    ('food-cupboard-pantry', 'canned-packaged-foods', 'Canned & Packaged Foods', 70),
    ('food-cupboard-pantry', 'cooking-oils', 'Cooking Oils', 80),
    ('food-cupboard-pantry', 'sauces-condiments', 'Sauces & Condiments', 90),
    ('food-cupboard-pantry', 'spices-seasonings', 'Spices & Seasonings', 100),
    ('food-cupboard-pantry', 'sugar-sweeteners', 'Sugar & Sweeteners', 110),
    ('food-cupboard-pantry', 'nuts-seeds', 'Nuts & Seeds', 120),

    -- Fresh Fruits & Vegetables (6)
    ('fresh-fruits-vegetables', 'fresh-fruits', 'Fresh Fruits', 10),
    ('fresh-fruits-vegetables', 'fresh-vegetables', 'Fresh Vegetables', 20),
    ('fresh-fruits-vegetables', 'tubers-roots', 'Tubers & Roots', 30),
    ('fresh-fruits-vegetables', 'fresh-herbs', 'Fresh Herbs', 40),
    ('fresh-fruits-vegetables', 'leafy-vegetables', 'Leafy Vegetables', 50),
    ('fresh-fruits-vegetables', 'fresh-peppers-tomatoes', 'Fresh Peppers & Tomatoes', 60),

    -- Meat, Poultry & Seafood (8)
    ('meat-poultry-seafood', 'beef-goat-meat', 'Beef & Goat Meat', 10),
    ('meat-poultry-seafood', 'chicken-poultry', 'Chicken & Poultry', 20),
    ('meat-poultry-seafood', 'pork', 'Pork', 30),
    ('meat-poultry-seafood', 'fresh-fish', 'Fresh Fish', 40),
    ('meat-poultry-seafood', 'smoked-dried-fish', 'Smoked & Dried Fish', 50),
    ('meat-poultry-seafood', 'seafood', 'Seafood', 60),
    ('meat-poultry-seafood', 'processed-meat', 'Processed Meat', 70),
    ('meat-poultry-seafood', 'offal', 'Offal', 80),

    -- Dairy, Eggs & Chilled Foods (8)
    ('dairy-eggs-chilled-foods', 'fresh-milk', 'Fresh Milk', 10),
    ('dairy-eggs-chilled-foods', 'powdered-evaporated-milk', 'Powdered & Evaporated Milk', 20),
    ('dairy-eggs-chilled-foods', 'yoghurt', 'Yoghurt', 30),
    ('dairy-eggs-chilled-foods', 'cheese', 'Cheese', 40),
    ('dairy-eggs-chilled-foods', 'butter-margarine', 'Butter & Margarine', 50),
    ('dairy-eggs-chilled-foods', 'eggs', 'Eggs', 60),
    ('dairy-eggs-chilled-foods', 'cream', 'Cream', 70),
    ('dairy-eggs-chilled-foods', 'chilled-foods', 'Chilled Foods', 80),

    -- Bakery & Breakfast (7)
    ('bakery-breakfast', 'bread', 'Bread', 10),
    ('bakery-breakfast', 'cakes-pastries', 'Cakes & Pastries', 20),
    ('bakery-breakfast', 'breakfast-cereals', 'Breakfast Cereals', 30),
    ('bakery-breakfast', 'oats-porridge', 'Oats & Porridge', 40),
    ('bakery-breakfast', 'pancake-waffle-mixes', 'Pancake & Waffle Mixes', 50),
    ('bakery-breakfast', 'breakfast-bars-granola', 'Breakfast Bars & Granola', 60),
    ('bakery-breakfast', 'bread-spreads', 'Bread Spreads', 70),

    -- Beverages (10)
    ('beverages', 'bottled-water', 'Bottled Water', 10),
    ('beverages', 'soft-drinks', 'Soft Drinks', 20),
    ('beverages', 'fruit-juices', 'Fruit Juices', 30),
    ('beverages', 'malt-drinks', 'Malt Drinks', 40),
    ('beverages', 'energy-drinks', 'Energy Drinks', 50),
    ('beverages', 'sports-drinks', 'Sports Drinks', 60),
    ('beverages', 'tea', 'Tea', 70),
    ('beverages', 'coffee', 'Coffee', 80),
    ('beverages', 'cocoa-drinks', 'Cocoa Drinks', 90),
    ('beverages', 'powdered-drinks-mixes', 'Powdered Drinks & Drink Mixes', 100),

    -- Frozen Foods & Ice Cream (8)
    ('frozen-foods-ice-cream', 'frozen-meat-poultry', 'Frozen Meat & Poultry', 10),
    ('frozen-foods-ice-cream', 'frozen-fish-seafood', 'Frozen Fish & Seafood', 20),
    ('frozen-foods-ice-cream', 'frozen-fruits-vegetables', 'Frozen Fruits & Vegetables', 30),
    ('frozen-foods-ice-cream', 'frozen-ready-meals', 'Frozen Ready Meals', 40),
    ('frozen-foods-ice-cream', 'frozen-snacks', 'Frozen Snacks', 50),
    ('frozen-foods-ice-cream', 'ice-cream', 'Ice Cream', 60),
    ('frozen-foods-ice-cream', 'frozen-desserts', 'Frozen Desserts', 70),
    ('frozen-foods-ice-cream', 'ice', 'Ice', 80),

    -- Snacks, Sweets & Confectionery (8)
    ('snacks-sweets-confectionery', 'biscuits-cookies', 'Biscuits & Cookies', 10),
    ('snacks-sweets-confectionery', 'potato-chips-crisps', 'Potato Chips & Crisps', 20),
    ('snacks-sweets-confectionery', 'popcorn', 'Popcorn', 30),
    ('snacks-sweets-confectionery', 'nuts-snack-mixes', 'Nuts & Snack Mixes', 40),
    ('snacks-sweets-confectionery', 'chocolate', 'Chocolate', 50),
    ('snacks-sweets-confectionery', 'sweets-candy', 'Sweets & Candy', 60),
    ('snacks-sweets-confectionery', 'chewing-gum', 'Chewing Gum', 70),
    ('snacks-sweets-confectionery', 'traditional-snacks', 'Traditional Snacks', 80),

    -- Household Cleaning & Paper Products (11)
    ('household-cleaning-paper-products', 'laundry-detergents', 'Laundry Detergents', 10),
    ('household-cleaning-paper-products', 'dishwashing-products', 'Dishwashing Products', 20),
    ('household-cleaning-paper-products', 'surface-cleaners', 'Surface Cleaners', 30),
    ('household-cleaning-paper-products', 'disinfectants', 'Disinfectants', 40),
    ('household-cleaning-paper-products', 'toilet-cleaners', 'Toilet Cleaners', 50),
    ('household-cleaning-paper-products', 'air-fresheners', 'Air Fresheners', 60),
    ('household-cleaning-paper-products', 'cleaning-tools-accessories', 'Cleaning Tools & Accessories', 70),
    ('household-cleaning-paper-products', 'tissue-toilet-paper', 'Tissue & Toilet Paper', 80),
    ('household-cleaning-paper-products', 'paper-towels', 'Paper Towels', 90),
    ('household-cleaning-paper-products', 'refuse-bags', 'Refuse Bags', 100),
    ('household-cleaning-paper-products', 'disposable-tableware', 'Disposable Tableware', 110),

    -- Organic, Special Diet & Health Foods (7)
    ('organic-special-diet-health-foods', 'organic-foods', 'Organic Foods', 10),
    ('organic-special-diet-health-foods', 'gluten-free-foods', 'Gluten-Free Foods', 20),
    ('organic-special-diet-health-foods', 'sugar-free-foods', 'Sugar-Free Foods', 30),
    ('organic-special-diet-health-foods', 'plant-based-foods', 'Plant-Based Foods', 40),
    ('organic-special-diet-health-foods', 'vegetarian-foods', 'Vegetarian Foods', 50),
    ('organic-special-diet-health-foods', 'special-diet-products', 'Special-Diet Products', 60),
    ('organic-special-diet-health-foods', 'natural-food-products', 'Natural Food Products', 70);

-- Insert subcategories under their matching departments.
INSERT INTO marketplace_product_categories
    (parent_id, slug, name, enabled, sort_order)
SELECT
    parent.id,
    expected.slug,
    expected.name,
    true,
    expected.sort_order
FROM chimzo_0079_expected_categories expected
JOIN marketplace_product_categories parent
    ON parent.slug = expected.parent_slug
WHERE parent.parent_id = 'b1a25f5d-f3b6-4eb5-a3eb-8edf882fbed3'::uuid
ON CONFLICT (slug) DO NOTHING;

-- Validate all expected departments and their parent relationships.
DO $$
DECLARE
    v_department_count integer;
    v_expected_department_count integer := 10;
    v_subcategory_count integer;
    v_expected_subcategory_count integer;
    v_root_child_count integer;
BEGIN
    SELECT COUNT(*)
    INTO v_department_count
    FROM marketplace_product_categories
    WHERE parent_id = 'b1a25f5d-f3b6-4eb5-a3eb-8edf882fbed3'::uuid;

    IF v_department_count <> v_expected_department_count THEN
        RAISE EXCEPTION
            'Grocery department count mismatch. Expected %, found %.',
            v_expected_department_count, v_department_count;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM marketplace_product_categories
        WHERE id = '57d318ac-a07a-42a7-bd9b-a8bc0f73622b'::uuid
          AND slug = 'food-cupboard-pantry'
          AND name = 'Food Cupboard & Pantry'
          AND parent_id = 'b1a25f5d-f3b6-4eb5-a3eb-8edf882fbed3'::uuid
          AND enabled = true
          AND sort_order = 10
    ) OR NOT EXISTS (
        SELECT 1
        FROM marketplace_product_categories
        WHERE id = '8a052fd0-9db4-4b2b-8724-3f21ad59a114'::uuid
          AND slug = 'fresh-fruits-vegetables'
          AND name = 'Fresh Fruits & Vegetables'
          AND parent_id = 'b1a25f5d-f3b6-4eb5-a3eb-8edf882fbed3'::uuid
          AND enabled = true
          AND sort_order = 20
    ) OR NOT EXISTS (
        SELECT 1
        FROM marketplace_product_categories
        WHERE id = '5915e15b-0888-492b-9c94-edbf39390294'::uuid
          AND slug = 'beverages'
          AND name = 'Beverages'
          AND parent_id = 'b1a25f5d-f3b6-4eb5-a3eb-8edf882fbed3'::uuid
          AND enabled = true
          AND sort_order = 60
    ) OR NOT EXISTS (
        SELECT 1
        FROM marketplace_product_categories
        WHERE id = '38d26901-a2d8-44d4-bd14-44dd1c84a147'::uuid
          AND slug = 'household-cleaning-paper-products'
          AND name = 'Household Cleaning & Paper Products'
          AND parent_id = 'b1a25f5d-f3b6-4eb5-a3eb-8edf882fbed3'::uuid
          AND enabled = true
          AND sort_order = 90
    ) THEN
        RAISE EXCEPTION 'One or more preserved Grocery department records failed validation.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM (VALUES
            ('meat-poultry-seafood', 'Meat, Poultry & Seafood', 30),
            ('dairy-eggs-chilled-foods', 'Dairy, Eggs & Chilled Foods', 40),
            ('bakery-breakfast', 'Bakery & Breakfast', 50),
            ('frozen-foods-ice-cream', 'Frozen Foods & Ice Cream', 70),
            ('snacks-sweets-confectionery', 'Snacks, Sweets & Confectionery', 80),
            ('organic-special-diet-health-foods', 'Organic, Special Diet & Health Foods', 100)
        ) AS expected(slug, name, sort_order)
        LEFT JOIN marketplace_product_categories actual
            ON actual.slug = expected.slug
           AND actual.parent_id = 'b1a25f5d-f3b6-4eb5-a3eb-8edf882fbed3'::uuid
        WHERE actual.id IS NULL
           OR actual.name <> expected.name
           OR actual.enabled <> true
           OR actual.sort_order <> expected.sort_order
    ) THEN
        RAISE EXCEPTION 'One or more newly created Grocery departments failed validation.';
    END IF;

    SELECT COUNT(*)
    INTO v_expected_subcategory_count
    FROM chimzo_0079_expected_categories;

    IF v_expected_subcategory_count <> 85 THEN
        RAISE EXCEPTION
            'Migration definition error: expected 85 subcategories, found %.',
            v_expected_subcategory_count;
    END IF;

    SELECT COUNT(*)
    INTO v_subcategory_count
    FROM chimzo_0079_expected_categories expected
    JOIN marketplace_product_categories parent
        ON parent.slug = expected.parent_slug
    JOIN marketplace_product_categories actual
        ON actual.slug = expected.slug
       AND actual.parent_id = parent.id
    WHERE actual.name = expected.name
      AND actual.enabled = true
      AND actual.sort_order = expected.sort_order;

    IF v_subcategory_count <> v_expected_subcategory_count THEN
        RAISE EXCEPTION
            'Grocery subcategory validation failed. Expected %, validated %.',
            v_expected_subcategory_count, v_subcategory_count;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM chimzo_0079_expected_categories expected
        LEFT JOIN marketplace_product_categories actual
            ON actual.slug = expected.slug
        LEFT JOIN marketplace_product_categories parent
            ON parent.slug = expected.parent_slug
        WHERE actual.id IS NULL
           OR parent.id IS NULL
           OR actual.parent_id IS DISTINCT FROM parent.id
           OR actual.name <> expected.name
           OR actual.enabled <> true
           OR actual.sort_order <> expected.sort_order
    ) THEN
        RAISE EXCEPTION 'At least one expected Grocery subcategory has an incorrect parent or property.';
    END IF;
END $$;

DROP TABLE chimzo_0079_expected_categories;