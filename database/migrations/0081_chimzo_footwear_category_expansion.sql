-- CHIMZO: canonical footwear taxonomy.
-- Preserve existing category IDs and relationships. Disable obsolete rows;
-- do not delete category records.

DO $$
DECLARE
    v_fashion_id uuid := '13293f20-59d2-49da-b4ca-bfc49847b465';
    v_footwear_id uuid := 'e0569881-48f3-4d37-8010-91d78ccd444d';
    v_shoes_id uuid := '1734643b-0d49-4d67-902a-146effeed025';
    v_count integer;
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM marketplace_product_categories
        WHERE id = v_fashion_id
          AND parent_id IS NULL
          AND slug = 'fashion'
    ) THEN
        RAISE EXCEPTION '0081 preflight failed: expected Fashion root was not found.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM marketplace_product_categories
        WHERE id = v_footwear_id
          AND parent_id = v_fashion_id
          AND slug = 'footwear'
          AND enabled = true
    ) THEN
        RAISE EXCEPTION '0081 preflight failed: expected enabled Footwear category was not found under Fashion.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM marketplace_product_categories
        WHERE id = v_shoes_id
          AND parent_id IS NULL
          AND slug = 'shoes'
    ) THEN
        RAISE EXCEPTION '0081 preflight failed: expected separate Shoes root was not found.';
    END IF;

    SELECT COUNT(*)
    INTO v_count
    FROM marketplace_product_categories
    WHERE parent_id = v_footwear_id;

    IF v_count <> 20 THEN
        RAISE EXCEPTION '0081 preflight failed: expected 20 existing Footwear children, found %.', v_count;
    END IF;

    CREATE TEMP TABLE _0081_expected_footwear (
        id uuid PRIMARY KEY,
        slug text NOT NULL,
        name text NOT NULL
    ) ON COMMIT DROP;

    INSERT INTO _0081_expected_footwear (id, slug, name)
    VALUES
      ('42af6d83-e372-453a-89ed-6bddddaadd03', 'baby-toddler-shoes', 'Baby & Toddler Shoes'),
      ('f5b63a01-8872-40d5-9319-a574e7089368', 'boots', 'Boots'),
      ('f97b486a-f7e8-463d-ad49-27d8c5f409cd', 'childrens-shoes', 'Children''s Shoes'),
      ('04ad747e-da5d-47a5-b578-8c141d987368', 'kids-sneakers', 'Children''s Sneakers'),
      ('687beee6-a3a2-468d-8f03-96ff0dcc5ddc', 'formal-shoes', 'Formal Shoes'),
      ('a671c43a-1553-4e4a-8c53-c72d275b1629', 'loafers', 'Loafers'),
      ('d649b97c-1057-473c-83ae-36cee2f141dc', 'mens-formal-shoes', 'Men''s Formal Shoes'),
      ('f4567dc3-8be0-452d-87fc-205cc01254d8', 'mens-shoes', 'Men''s Shoes'),
      ('b7c61f5a-23ed-4790-bd31-446cb5f185ee', 'mens-sneakers', 'Men''s Sneakers'),
      ('e00d84e2-3057-43d5-b972-f7960fbba4ad', 'oxford-brogue-shoes', 'Oxford & Brogue Shoes'),
      ('673f18ab-bf82-41a6-a30d-5db9d752bcfd', 'safety-work-shoes', 'Safety & Work Shoes'),
      ('0d20fe78-74b7-478a-bd52-32ec2881f4cd', 'sandals', 'Sandals'),
      ('da757104-6844-4d3f-b291-f84284d11599', 'school-shoes', 'School Shoes'),
      ('54868fe7-b01c-4e9e-9a71-fa0df7105cde', 'slippers-slides', 'Slippers & Slides'),
      ('100b148a-38a5-4799-9951-ba9a936b8e82', 'sneakers', 'Sneakers'),
      ('e7898428-f178-4d89-bd7c-f4a8cbd1266e', 'sports-running-shoes', 'Sports & Running Shoes'),
      ('a86ed1e6-1cae-4351-b0bd-1335ab4f4f83', 'womens-flats', 'Women''s Flats'),
      ('44bbcc7a-61b7-4ccd-aff0-506da5b2aaeb', 'womens-heels', 'Women''s Heels'),
      ('8b2dee5e-ec8a-4ebd-ba1f-368566d658bf', 'womens-shoes', 'Women''s Shoes'),
      ('a7758bb4-880a-4173-8047-a4d207544b96', 'womens-sneakers', 'Women''s Sneakers');

    IF EXISTS (
        SELECT 1
        FROM _0081_expected_footwear e
        LEFT JOIN marketplace_product_categories c ON c.id = e.id
        WHERE c.id IS NULL
           OR c.parent_id IS DISTINCT FROM v_footwear_id
           OR c.slug IS DISTINCT FROM e.slug
           OR c.name IS DISTINCT FROM e.name
    ) THEN
        RAISE EXCEPTION '0081 preflight failed: one or more existing Footwear category IDs, parents, slugs, or names differ from the inspected baseline.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM marketplace_product_categories c
        WHERE c.parent_id = v_footwear_id
          AND NOT EXISTS (
              SELECT 1 FROM _0081_expected_footwear e WHERE e.id = c.id
          )
    ) THEN
        RAISE EXCEPTION '0081 preflight failed: unexpected Footwear child category exists.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM marketplace_product_categories
        WHERE parent_id = v_shoes_id
    ) THEN
        RAISE EXCEPTION '0081 preflight failed: the separate Shoes root unexpectedly has children.';
    END IF;

    -- The previous inspection found no products, attributes, or assignments
    -- associated with the inspected category records. Recheck before changing.
    IF EXISTS (
        SELECT 1
        FROM marketplace_products p
        WHERE p.category_id IN (
            SELECT id FROM _0081_expected_footwear
            UNION SELECT v_footwear_id
            UNION SELECT v_shoes_id
        )
    ) THEN
        RAISE EXCEPTION '0081 preflight failed: products now reference an inspected footwear category.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM marketplace_product_attributes a
        WHERE a.category_id IN (
            SELECT id FROM _0081_expected_footwear
            UNION SELECT v_footwear_id
            UNION SELECT v_shoes_id
        )
    ) THEN
        RAISE EXCEPTION '0081 preflight failed: product attributes now reference an inspected footwear category.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM marketplace_product_attribute_assignments a
        WHERE a.category_id IN (
            SELECT id FROM _0081_expected_footwear
            UNION SELECT v_footwear_id
            UNION SELECT v_shoes_id
        )
    ) THEN
        RAISE EXCEPTION '0081 preflight failed: attribute assignments now reference an inspected footwear category.';
    END IF;

    -- Ensure the two new slugs and IDs are not already in use.
    IF EXISTS (
        SELECT 1
        FROM marketplace_product_categories
        WHERE slug IN ('wedges', 'clogs-mules')
           OR id IN (
               'b82b22d4-9e85-4f1a-9e21-9b6c62f5a081',
               'c93c33e5-af96-40b2-af32-ac7d73f6b192'
           )
    ) THEN
        RAISE EXCEPTION '0081 preflight failed: a new footwear slug or category ID is already in use.';
    END IF;
END $$;

-- Rename existing categories while preserving their IDs.
UPDATE marketplace_product_categories
SET name = 'Sports & Athletic Shoes',
    slug = 'sports-athletic-shoes',
    sort_order = 20,
    updated_at = now()
WHERE id = 'e7898428-f178-4d89-bd7c-f4a8cbd1266e';

UPDATE marketplace_product_categories
SET name = 'Formal & Dress Shoes',
    slug = 'formal-dress-shoes',
    sort_order = 30,
    updated_at = now()
WHERE id = '687beee6-a3a2-468d-8f03-96ff0dcc5ddc';

UPDATE marketplace_product_categories
SET name = 'Heels & Pumps',
    slug = 'heels-pumps',
    sort_order = 90,
    updated_at = now()
WHERE id = '44bbcc7a-61b7-4ccd-aff0-506da5b2aaeb';

UPDATE marketplace_product_categories
SET name = 'Flats & Ballerinas',
    slug = 'flats-ballerinas',
    sort_order = 100,
    updated_at = now()
WHERE id = 'a86ed1e6-1cae-4351-b0bd-1335ab4f4f83';

-- Apply canonical order to existing categories.
UPDATE marketplace_product_categories
SET sort_order = 10, updated_at = now()
WHERE id = '100b148a-38a5-4799-9951-ba9a936b8e82';

UPDATE marketplace_product_categories
SET sort_order = 40, updated_at = now()
WHERE id = 'a671c43a-1553-4e4a-8c53-c72d275b1629';

UPDATE marketplace_product_categories
SET sort_order = 50, updated_at = now()
WHERE id = 'e00d84e2-3057-43d5-b972-f7960fbba4ad';

UPDATE marketplace_product_categories
SET sort_order = 60, updated_at = now()
WHERE id = 'f5b63a01-8872-40d5-9319-a574e7089368';

UPDATE marketplace_product_categories
SET sort_order = 70, updated_at = now()
WHERE id = '0d20fe78-74b7-478a-bd52-32ec2881f4cd';

UPDATE marketplace_product_categories
SET sort_order = 80, updated_at = now()
WHERE id = '54868fe7-b01c-4e9e-9a71-fa0df7105cde';

UPDATE marketplace_product_categories
SET sort_order = 110, updated_at = now()
WHERE id = 'da757104-6844-4d3f-b291-f84284d11599';

UPDATE marketplace_product_categories
SET sort_order = 140, updated_at = now()
WHERE id = '673f18ab-bf82-41a6-a30d-5db9d752bcfd';

UPDATE marketplace_product_categories
SET sort_order = 150, updated_at = now()
WHERE id = '42af6d83-e372-453a-89ed-6bddddaadd03';

-- Disable obsolete gender/age-based duplicates. Keep their records and IDs.
UPDATE marketplace_product_categories
SET enabled = false, sort_order = 900, updated_at = now()
WHERE id IN (
    'f97b486a-f7e8-463d-ad49-27d8c5f409cd',
    '04ad747e-da5d-47a5-b578-8c141d987368',
    'd649b97c-1057-473c-83ae-36cee2f141dc',
    'f4567dc3-8be0-452d-87fc-205cc01254d8',
    'b7c61f5a-23ed-4790-bd31-446cb5f185ee',
    '8b2dee5e-ec8a-4ebd-ba1f-368566d658bf',
    'a7758bb4-880a-4173-8047-a4d207544b96'
);

-- Disable the separate, empty Shoes root. Footwear remains under Fashion.
UPDATE marketplace_product_categories
SET enabled = false, updated_at = now()
WHERE id = '1734643b-0d49-4d67-902a-146effeed025';

-- Add the two missing shoe-type categories.
INSERT INTO marketplace_product_categories
    (id, parent_id, slug, name, description, enabled, sort_order)
VALUES
    (
      'b82b22d4-9e85-4f1a-9e21-9b6c62f5a081',
      'e0569881-48f3-4d37-8010-91d78ccd444d',
      'wedges',
      'Wedges',
      'Wedge-heeled footwear.',
      true,
      120
    ),
    (
      'c93c33e5-af96-40b2-af32-ac7d73f6b192',
      'e0569881-48f3-4d37-8010-91d78ccd444d',
      'clogs-mules',
      'Clogs & Mules',
      'Clogs and mule-style footwear.',
      true,
      130
    );

-- Final integrity checks.
DO $$
DECLARE
    v_enabled_count integer;
    v_total_children integer;
BEGIN
    SELECT COUNT(*)
    INTO v_enabled_count
    FROM marketplace_product_categories
    WHERE parent_id = 'e0569881-48f3-4d37-8010-91d78ccd444d'
      AND enabled = true;

    IF v_enabled_count <> 15 THEN
        RAISE EXCEPTION '0081 validation failed: expected 15 enabled Footwear categories, found %.', v_enabled_count;
    END IF;

    SELECT COUNT(*)
    INTO v_total_children
    FROM marketplace_product_categories
    WHERE parent_id = 'e0569881-48f3-4d37-8010-91d78ccd444d';

    IF v_total_children <> 22 THEN
        RAISE EXCEPTION '0081 validation failed: expected 22 total Footwear child records, found %.', v_total_children;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM marketplace_product_categories
        WHERE id = 'e0569881-48f3-4d37-8010-91d78ccd444d'
          AND parent_id = '13293f20-59d2-49da-b4ca-bfc49847b465'
          AND enabled = true
    ) THEN
        RAISE EXCEPTION '0081 validation failed: Footwear parent relationship or enabled status changed.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM marketplace_product_categories
        WHERE id IN (
            'f97b486a-f7e8-463d-ad49-27d8c5f409cd',
            '04ad747e-da5d-47a5-b578-8c141d987368',
            'd649b97c-1057-473c-83ae-36cee2f141dc',
            'f4567dc3-8be0-452d-87fc-205cc01254d8',
            'b7c61f5a-23ed-4790-bd31-446cb5f185ee',
            '8b2dee5e-ec8a-4ebd-ba1f-368566d658bf',
            'a7758bb4-880a-4173-8047-a4d207544b96',
            '1734643b-0d49-4d67-902a-146effeed025'
        )
        AND enabled = true
    ) THEN
        RAISE EXCEPTION '0081 validation failed: an obsolete category was not disabled.';
    END IF;

    IF (
        SELECT COUNT(*)
        FROM marketplace_product_categories
        WHERE parent_id = 'e0569881-48f3-4d37-8010-91d78ccd444d'
          AND enabled = true
          AND slug IN (
            'sneakers',
            'sports-athletic-shoes',
            'formal-dress-shoes',
            'loafers',
            'oxford-brogue-shoes',
            'boots',
            'sandals',
            'slippers-slides',
            'heels-pumps',
            'flats-ballerinas',
            'wedges',
            'clogs-mules',
            'school-shoes',
            'safety-work-shoes',
            'baby-toddler-shoes'
          )
    ) <> 15 THEN
        RAISE EXCEPTION '0081 validation failed: canonical footwear slug set is incomplete.';
    END IF;
END $$;
-- 0081 ADDITIONAL CANONICAL FOOTWEAR INTEGRITY CHECKS
DO $$
DECLARE
    v_footwear_id uuid := 'e0569881-48f3-4d37-8010-91d78ccd444d';
    v_bad_count integer;
    v_enabled_count integer;
    v_total_count integer;
    v_disabled_count integer;
BEGIN
    -- Every canonical category must match its exact ID, parent, slug,
    -- display name, enabled status and sort order.
    WITH expected(id, slug, name, sort_order) AS (
        VALUES
        ('100b148a-38a5-4799-9951-ba9a936b8e82'::uuid, 'sneakers', 'Sneakers', 10),
        ('e7898428-f178-4d89-bd7c-f4a8cbd1266e'::uuid, 'sports-athletic-shoes', 'Sports & Athletic Shoes', 20),
        ('687beee6-a3a2-468d-8f03-96ff0dcc5ddc'::uuid, 'formal-dress-shoes', 'Formal & Dress Shoes', 30),
        ('a671c43a-1553-4e4a-8c53-c72d275b1629'::uuid, 'loafers', 'Loafers', 40),
        ('e00d84e2-3057-43d5-b972-f7960fbba4ad'::uuid, 'oxford-brogue-shoes', 'Oxford & Brogue Shoes', 50),
        ('f5b63a01-8872-40d5-9319-a574e7089368'::uuid, 'boots', 'Boots', 60),
        ('0d20fe78-74b7-478a-bd52-32ec2881f4cd'::uuid, 'sandals', 'Sandals', 70),
        ('54868fe7-b01c-4e9e-9a71-fa0df7105cde'::uuid, 'slippers-slides', 'Slippers & Slides', 80),
        ('44bbcc7a-61b7-4ccd-aff0-506da5b2aaeb'::uuid, 'heels-pumps', 'Heels & Pumps', 90),
        ('a86ed1e6-1cae-4351-b0bd-1335ab4f4f83'::uuid, 'flats-ballerinas', 'Flats & Ballerinas', 100),
        ('da757104-6844-4d3f-b291-f84284d11599'::uuid, 'school-shoes', 'School Shoes', 110),
        ('b82b22d4-9e85-4f1a-9e21-9b6c62f5a081'::uuid, 'wedges', 'Wedges', 120),
        ('c93c33e5-af96-40b2-af32-ac7d73f6b192'::uuid, 'clogs-mules', 'Clogs & Mules', 130),
        ('673f18ab-bf82-41a6-a30d-5db9d752bcfd'::uuid, 'safety-work-shoes', 'Safety & Work Shoes', 140),
        ('42af6d83-e372-453a-89ed-6bddddaadd03'::uuid, 'baby-toddler-shoes', 'Baby & Toddler Shoes', 150)
    )
    SELECT count(*)
    INTO v_bad_count
    FROM expected e
    LEFT JOIN marketplace_product_categories c ON c.id = e.id
    WHERE c.id IS NULL
       OR c.parent_id IS DISTINCT FROM v_footwear_id
       OR c.slug IS DISTINCT FROM e.slug
       OR c.name IS DISTINCT FROM e.name
       OR c.enabled IS DISTINCT FROM true
       OR c.sort_order IS DISTINCT FROM e.sort_order;

    IF v_bad_count <> 0 THEN
        RAISE EXCEPTION
            '0081 validation failed: % canonical footwear categories have incorrect or missing data.',
            v_bad_count;
    END IF;

    -- Verify all seven obsolete Footwear children and the separate Shoes
    -- root still exist with their original identities and are disabled.
    WITH obsolete(id, parent_id, slug, name) AS (
        VALUES
        ('f97b486a-f7e8-463d-ad49-27d8c5f409cd'::uuid, v_footwear_id, 'childrens-shoes', 'Children''s Shoes'),
        ('04ad747e-da5d-47a5-b578-8c141d987368'::uuid, v_footwear_id, 'kids-sneakers', 'Children''s Sneakers'),
        ('d649b97c-1057-473c-83ae-36cee2f141dc'::uuid, v_footwear_id, 'mens-formal-shoes', 'Men''s Formal Shoes'),
        ('f4567dc3-8be0-452d-87fc-205cc01254d8'::uuid, v_footwear_id, 'mens-shoes', 'Men''s Shoes'),
        ('b7c61f5a-23ed-4790-bd31-446cb5f185ee'::uuid, v_footwear_id, 'mens-sneakers', 'Men''s Sneakers'),
        ('8b2dee5e-ec8a-4ebd-ba1f-368566d658bf'::uuid, v_footwear_id, 'womens-shoes', 'Women''s Shoes'),
        ('a7758bb4-880a-4173-8047-a4d207544b96'::uuid, v_footwear_id, 'womens-sneakers', 'Women''s Sneakers'),
        ('1734643b-0d49-4d67-902a-146effeed025'::uuid, NULL::uuid, 'shoes', 'Shoes')
    )
    SELECT count(*)
    INTO v_bad_count
    FROM obsolete e
    LEFT JOIN marketplace_product_categories c ON c.id = e.id
    WHERE c.id IS NULL
       OR c.parent_id IS DISTINCT FROM e.parent_id
       OR c.slug IS DISTINCT FROM e.slug
       OR c.name IS DISTINCT FROM e.name
       OR c.enabled IS DISTINCT FROM false;

    IF v_bad_count <> 0 THEN
        RAISE EXCEPTION
            '0081 validation failed: % obsolete categories are missing, changed or still enabled.',
            v_bad_count;
    END IF;

    SELECT
        count(*) FILTER (WHERE enabled = true),
        count(*),
        count(*) FILTER (WHERE enabled = false)
    INTO v_enabled_count, v_total_count, v_disabled_count
    FROM marketplace_product_categories
    WHERE parent_id = v_footwear_id;

    IF v_enabled_count <> 15
       OR v_total_count <> 22
       OR v_disabled_count <> 7 THEN
        RAISE EXCEPTION
            '0081 validation failed: Footwear counts are enabled %, total %, disabled %; expected 15, 22, 7.',
            v_enabled_count, v_total_count, v_disabled_count;
    END IF;

    RAISE NOTICE
        '0081 additional validation passed: 15 canonical categories, 7 disabled obsolete children, and disabled Shoes root.';
END $$;