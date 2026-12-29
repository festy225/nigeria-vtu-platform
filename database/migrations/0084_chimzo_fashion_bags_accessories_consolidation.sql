-- CHIMZO 0084: Fashion and Bags & Accessories consolidation
-- This migration is executed inside the migration runner's transaction.
-- No category rows are deleted.
-- The nine disabled Fashion demo listings are explicitly protected.

DO $$
DECLARE
    v_count integer;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM marketplace_product_categories
        WHERE id = '13293f20-59d2-49da-b4ca-bfc49847b465'
          AND name = 'Fashion' AND slug = 'fashion' AND parent_id IS NULL
    ) THEN
        RAISE EXCEPTION '0084 precondition failed: Fashion root mismatch.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM marketplace_product_categories
        WHERE id = '30e30eb8-2be6-4816-8be1-d2dcd1775a79'
          AND name = 'Bags & Accessories'
          AND slug = 'bags-accessories'
          AND parent_id IS NULL
    ) THEN
        RAISE EXCEPTION '0084 precondition failed: Bags & Accessories root mismatch.';
    END IF;

    SELECT COUNT(*) INTO v_count
    FROM marketplace_products
    WHERE category_id = '13293f20-59d2-49da-b4ca-bfc49847b465';

    IF v_count <> 10 THEN
        RAISE EXCEPTION '0084 precondition failed: expected 10 direct Fashion products, found %.', v_count;
    END IF;

    SELECT COUNT(*) INTO v_count
    FROM marketplace_products
    WHERE category_id = '13293f20-59d2-49da-b4ca-bfc49847b465'
      AND enabled = false
      AND name LIKE '[CHIMZO DEMO]%';

    IF v_count <> 9 THEN
        RAISE EXCEPTION '0084 precondition failed: expected nine disabled Fashion demo listings, found %.', v_count;
    END IF;

    SELECT COUNT(*) INTO v_count
    FROM marketplace_products
    WHERE category_id = 'f8e194dc-82f3-4abf-903e-04f350fe951a';

    IF v_count <> 2 THEN
        RAISE EXCEPTION '0084 precondition failed: expected two direct Men''s Clothing products, found %.', v_count;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM marketplace_product_categories
        WHERE id IN (
            '3ed59932-17b7-43f1-beed-518ed95b2959',
            'ec2ec34c-a53c-441d-bb4f-d03514c305a3',
            'ac0e573e-aa13-49e9-b7a4-52e450a5bf99',
            '75508699-f844-4fdf-9036-804189f8a474',
            '17aca638-c725-4deb-be24-ef48d6e6bf7b',
            'f4ef8c3d-3fe7-4494-8ccb-3342cedf0d23',
            'a7a747f3-f62f-4e11-b5be-16315dde79ac',
            '216a5de7-12d1-4928-8ed6-4225dc7daf93',
            '1c376afb-cdc6-42eb-bd72-96bf914c27bd',
            'df9fb2dd-821f-4471-8f98-83751be88db3',
            '8dea2d05-83d3-4fa5-ab21-76ee91800a38',
            '29fe00cd-8359-434e-bcf3-c66aa8f6725b',
            'a51b6e97-fd0d-42dd-b87f-a816ce5e255b',
            '9c9504e3-fc9d-40ca-aaee-50a3e8c03e42',
            '51f77f21-1210-4c80-9b52-4c30a5a69d12',
            '438bb727-1b01-402d-a38d-999856eb34cd',
            '85bbf5ea-ca94-45a1-9ea8-2cef33572f94',
            '8c7d7a81-92ad-4cda-b8ca-98c525a01f24',
            'e43afe2c-06af-4ffb-a451-8a2702ec8eb7',
            'c257b575-e6ff-405d-bcb0-d28ff9b9833f',
            '55b8e273-648c-4863-8df7-416c8864ebd0',
            '0a64ca48-d8f8-463b-b6e1-6085cf707af8',
            'edc79151-f666-487a-be7f-7c1f416e340f',
            '8f29f622-7012-41a8-bb16-5d81f454e22e',
            '922e1cf5-712c-45c4-ae93-074a759ab383',
            '5535aaee-208f-440a-9d9b-eed9b60ebe79',
            'a62ce683-f419-4f2d-a497-619187518258',
            '14b7e62d-189a-4e7b-a7a0-c26620782d53',
            '2a17afbf-349f-46c6-bfc1-b0f4f8bbce7f',
            '92c340ec-a161-41ab-8344-9a61546f9e7d',
            'f42d1968-7c4d-4150-8597-62d2c654da5d',
            'c830fa81-1761-4d3a-8a6e-d262810b2682',
            '873627cf-248b-498c-a55c-c03b9dab87a7',
            'e769cd5c-5074-4a25-947b-b62388cb915a'
        )
        AND (
            EXISTS (SELECT 1 FROM marketplace_products p
                    WHERE p.category_id = marketplace_product_categories.id)
            OR EXISTS (SELECT 1 FROM marketplace_product_attributes a
                       WHERE a.category_id = marketplace_product_categories.id)
            OR EXISTS (SELECT 1 FROM marketplace_product_attribute_assignments aa
                       WHERE aa.category_id = marketplace_product_categories.id)
        )
    ) THEN
        RAISE EXCEPTION '0084 precondition failed: a category scheduled for reparenting has product or attribute references.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM marketplace_product_attributes
        WHERE category_id IN (
            '1be1b7f1-7242-49b6-b8f4-dee1af09c52f',
            'd25e23ce-cbc7-4622-a181-8bbcbc4f138e',
            'd2bd2d6f-94ae-4fa3-8eee-34530e455677'
        )
    ) THEN
        RAISE EXCEPTION '0084 precondition failed: one or more destination product categories already have attributes.';
    END IF;

    IF (
        SELECT COUNT(*) FROM marketplace_product_attributes
        WHERE category_id = '13293f20-59d2-49da-b4ca-bfc49847b465'
    ) <> 7 OR (
        SELECT COUNT(*) FROM marketplace_product_attributes
        WHERE category_id = 'f8e194dc-82f3-4abf-903e-04f350fe951a'
    ) <> 7 THEN
        RAISE EXCEPTION '0084 precondition failed: source attribute counts changed.';
    END IF;
END $$;

-- Preserve an exact full-row snapshot of the nine disabled demo listings.
CREATE TEMP TABLE _0084_demo_snapshot ON COMMIT DROP AS
SELECT id, to_jsonb(p) AS row_data
FROM marketplace_products p
WHERE p.category_id = '13293f20-59d2-49da-b4ca-bfc49847b465'
  AND p.enabled = false
  AND p.name LIKE '[CHIMZO DEMO]%';

-- Reusable department ID registry.
CREATE TEMP TABLE _0084_departments (
    code text PRIMARY KEY,
    category_id uuid NOT NULL UNIQUE
) ON COMMIT DROP;

INSERT INTO _0084_departments (code, category_id) VALUES
('handbags', 'a7a747f3-f62f-4e11-b5be-16315dde79ac'),
('backpacks', '3ed59932-17b7-43f1-beed-518ed95b2959'),
('travel', '9c9504e3-fc9d-40ca-aaee-50a3e8c03e42'),
('laptop', '216a5de7-12d1-4928-8ed6-4225dc7daf93'),
('school', '8dea2d05-83d3-4fa5-ab21-76ee91800a38'),
('wallets', '51f77f21-1210-4c80-9b52-4c30a5a69d12'),
('belts', '85bbf5ea-ca94-45a1-9ea8-2cef33572f94'),
('headwear', '0a64ca48-d8f8-463b-b6e1-6085cf707af8'),
('scarves', '8f29f622-7012-41a8-bb16-5d81f454e22e'),
('eyewear', 'bab2cd41-91ec-4168-9d29-94f75c50e270'),
('fashion_accessories', '7c42d6da-8d7b-42ff-abb6-321ba1e734c5'),
('bag_organisers', '1c376afb-cdc6-42eb-bd72-96bf914c27bd');

INSERT INTO _0084_departments (code, category_id)
VALUES
('umbrellas', gen_random_uuid()),
('shopping_bags', gen_random_uuid()),
('baby_changing', gen_random_uuid());

-- Rename and move existing canonical department records.
UPDATE marketplace_product_categories c
SET parent_id = '30e30eb8-2be6-4816-8be1-d2dcd1775a79',
    name = v.name,
    slug = v.slug,
    enabled = true,
    updated_at = now()
FROM (VALUES
    ('handbags', 'Handbags & Purses', 'handbags-purses'),
    ('backpacks', 'Backpacks', 'backpacks'),
    ('travel', 'Travel Bags & Luggage', 'travel-bags-luggage'),
    ('laptop', 'Laptop & Work Bags', 'laptop-work-bags'),
    ('school', 'School Bags & Accessories', 'school-bags-accessories'),
    ('wallets', 'Wallets, Purses & Card Holders', 'wallets-purses-card-holders'),
    ('belts', 'Belts', 'belts'),
    ('headwear', 'Hats, Caps & Headwear', 'hats-caps-headwear'),
    ('scarves', 'Scarves, Shawls & Wraps', 'scarves-shawls-wraps'),
    ('eyewear', 'Sunglasses & Fashion Eyewear', 'sunglasses-fashion-eyewear'),
    ('fashion_accessories', 'Fashion Accessories', 'fashion-accessories'),
    ('bag_organisers', 'Bag Accessories & Organisers', 'bag-accessories-organisers')
) AS v(code, name, slug)
JOIN _0084_departments d ON d.code = v.code
WHERE c.id = d.category_id;

-- Create the three departments that have no suitable existing category.
INSERT INTO marketplace_product_categories
    (id, parent_id, name, slug, enabled, sort_order, created_at, updated_at)
SELECT
    d.category_id,
    '30e30eb8-2be6-4816-8be1-d2dcd1775a79',
    v.name,
    v.slug,
    true,
    v.sort_order,
    now(),
    now()
FROM (VALUES
    ('umbrellas', 'Umbrellas & Rain Accessories', 'umbrellas-rain-accessories', 12),
    ('shopping_bags', 'Shopping & Reusable Bags', 'shopping-reusable-bags', 14),
    ('baby_changing', 'Baby Changing & Nappy Bags', 'baby-changing-nappy-bags', 15)
) AS v(code, name, slug, sort_order)
JOIN _0084_departments d ON d.code = v.code;

-- Move bag category branches under the appropriate canonical departments.
UPDATE marketplace_product_categories
SET parent_id = (SELECT category_id FROM _0084_departments WHERE code = 'handbags'),
    updated_at = now()
WHERE id IN (
    '75508699-f844-4fdf-9036-804189f8a474',
    '17aca638-c725-4deb-be24-ef48d6e6bf7b'
);

UPDATE marketplace_product_categories
SET parent_id = (SELECT category_id FROM _0084_departments WHERE code = 'laptop'),
    updated_at = now()
WHERE id = 'ec2ec34c-a53c-441d-bb4f-d03514c305a3';

-- Move Suitcases under the canonical Travel Bags & Luggage department.
UPDATE marketplace_product_categories
SET parent_id = (SELECT category_id FROM _0084_departments WHERE code = 'travel'),
    updated_at = now()
WHERE id = '29fe00cd-8359-434e-bcf3-c66aa8f6725b';

-- The duplicate Wallets & Card Holders branch is retained but disabled.
UPDATE marketplace_product_categories
SET parent_id = '30e30eb8-2be6-4816-8be1-d2dcd1775a79',
    enabled = false,
    updated_at = now()
WHERE id = '438bb727-1b01-402d-a38d-999856eb34cd';

-- Split-only categories have no products or attributes. Keep their IDs,
-- move them under the Bags root, and disable them pending product-level mapping.
UPDATE marketplace_product_categories
SET parent_id = '30e30eb8-2be6-4816-8be1-d2dcd1775a79',
    enabled = false,
    updated_at = now()
WHERE id IN (
    'ac0e573e-aa13-49e9-b7a4-52e450a5bf99',
    'f4ef8c3d-3fe7-4494-8ccb-3342cedf0d23',
    'a51b6e97-fd0d-42dd-b87f-a816ce5e255b',
    'df9fb2dd-821f-4471-8f98-83751be88db3'
);

-- Move existing Fashion accessory categories to the approved departments.
-- Belts is already the canonical department; no child reparenting is required.
UPDATE marketplace_product_categories
SET parent_id = (SELECT category_id FROM _0084_departments WHERE code = 'headwear'),
    updated_at = now()
WHERE id = 'edc79151-f666-487a-be7f-7c1f416e340f';

-- Scarves & Shawls is already the canonical department.
-- Move the eyewear department itself to Bags & Accessories.
UPDATE marketplace_product_categories
SET parent_id = '30e30eb8-2be6-4816-8be1-d2dcd1775a79',
    name = 'Sunglasses & Fashion Eyewear',
    slug = 'sunglasses-fashion-eyewear',
    updated_at = now()
WHERE id = 'bab2cd41-91ec-4168-9d29-94f75c50e270';

-- Move Fashion Accessories department to the new root.
UPDATE marketplace_product_categories
SET parent_id = '30e30eb8-2be6-4816-8be1-d2dcd1775a79',
    updated_at = now()
WHERE id = '7c42d6da-8d7b-42ff-abb6-321ba1e734c5';

-- The old Bags & Luggage department is retained but disabled.
UPDATE marketplace_product_categories
SET enabled = false,
    updated_at = now()
WHERE id = '57d69f6f-fe63-4a6c-96ef-ec169d995f6b';

-- Move the three live products to their approved Fashion destinations.
CREATE TEMP TABLE _0084_product_moves (
    product_id uuid PRIMARY KEY,
    source_category_id uuid NOT NULL,
    target_category_id uuid NOT NULL
) ON COMMIT DROP;

INSERT INTO _0084_product_moves VALUES
(
    'e23e7af0-e0d5-426f-a5dc-ca694d00eb55',
    '13293f20-59d2-49da-b4ca-bfc49847b465',
    '1be1b7f1-7242-49b6-b8f4-dee1af09c52f'
),
(
    '7d608888-f887-4a0b-9715-a6ca406f2156',
    'f8e194dc-82f3-4abf-903e-04f350fe951a',
    'd25e23ce-cbc7-4622-a181-8bbcbc4f138e'
),
(
    'c2e4abf4-aa8e-40ff-9bbf-0a4926920556',
    'f8e194dc-82f3-4abf-903e-04f350fe951a',
    'd2bd2d6f-94ae-4fa3-8eee-34530e455677'
);

DO $$
DECLARE
    v_count integer;
BEGIN
    SELECT COUNT(*) INTO v_count
    FROM _0084_product_moves m
    JOIN marketplace_products p ON p.id = m.product_id
    WHERE p.category_id = m.source_category_id
      AND p.enabled = true
      AND p.status = 'LIVE';

    IF v_count <> 3 THEN
        RAISE EXCEPTION '0084 precondition failed: expected all three specified products to be LIVE and in their audited source categories; found %.', v_count;
    END IF;

    SELECT COUNT(*) INTO v_count
    FROM marketplace_product_attribute_assignments a
    JOIN _0084_product_moves m ON m.product_id = a.product_id;

    IF v_count <> 21 THEN
        RAISE EXCEPTION '0084 precondition failed: expected 21 product attribute assignments, found %.', v_count;
    END IF;
END $$;

-- Save assignments before changing the product category composite FK.
CREATE TEMP TABLE _0084_assignment_snapshot ON COMMIT DROP AS
SELECT
    a.product_id,
    a.category_id AS source_category_id,
    a.attribute_id AS source_attribute_id,
    a.created_at,
    a.text_value,
    a.customer_selectable,
    a.customer_selection_required,
    m.target_category_id
FROM marketplace_product_attribute_assignments a
JOIN _0084_product_moves m ON m.product_id = a.product_id;

DELETE FROM marketplace_product_attribute_assignments a
USING _0084_product_moves m
WHERE a.product_id = m.product_id;

UPDATE marketplace_products p
SET category_id = m.target_category_id,
    updated_at = now()
FROM _0084_product_moves m
WHERE p.id = m.product_id;

-- Build an exact source-attribute -> destination-attribute map.
CREATE TEMP TABLE _0084_attribute_map (
    source_category_id uuid NOT NULL,
    target_category_id uuid NOT NULL,
    source_attribute_id uuid NOT NULL,
    target_attribute_id uuid NOT NULL,
    PRIMARY KEY (source_category_id, target_category_id, source_attribute_id)
) ON COMMIT DROP;

INSERT INTO _0084_attribute_map
    (source_category_id, target_category_id, source_attribute_id, target_attribute_id)
SELECT
    a.category_id,
    m.target_category_id,
    a.id,
    gen_random_uuid()
FROM marketplace_product_attributes a
JOIN (
    SELECT DISTINCT source_category_id, target_category_id
    FROM _0084_product_moves
) m ON m.source_category_id = a.category_id;

INSERT INTO marketplace_product_attributes
    (
        id, category_id, code, name, enabled, sort_order,
        created_at, updated_at, description, attribute_type,
        required, variant_defining
    )
SELECT
    am.target_attribute_id,
    am.target_category_id,
    source.code,
    source.name,
    source.enabled,
    source.sort_order,
    source.created_at,
    source.updated_at,
    source.description,
    source.attribute_type,
    source.required,
    source.variant_defining
FROM _0084_attribute_map am
JOIN marketplace_product_attributes source
  ON source.id = am.source_attribute_id;

-- Clone every option, including disabled legacy aggregate options.
CREATE TEMP TABLE _0084_value_map (
    source_attribute_id uuid NOT NULL,
    target_category_id uuid NOT NULL,
    source_value_id uuid NOT NULL,
    target_value_id uuid NOT NULL UNIQUE,
    PRIMARY KEY (source_attribute_id, target_category_id, source_value_id)
) ON COMMIT DROP;

INSERT INTO _0084_value_map
    (source_attribute_id, target_category_id, source_value_id, target_value_id)
SELECT
    am.source_attribute_id,
    am.target_category_id,
    v.id,
    gen_random_uuid()
FROM marketplace_product_attribute_values v
JOIN _0084_attribute_map am
  ON am.source_attribute_id = v.attribute_id;

INSERT INTO marketplace_product_attribute_values
    (
        id, attribute_id, code, value, enabled,
        sort_order, created_at, updated_at
    )
SELECT
    vm.target_value_id,
    am.target_attribute_id,
    source.code,
    source.value,
    source.enabled,
    source.sort_order,
    source.created_at,
    source.updated_at
FROM _0084_value_map vm
JOIN marketplace_product_attribute_values source
  ON source.id = vm.source_value_id
 AND source.attribute_id = vm.source_attribute_id
JOIN _0084_attribute_map am
  ON am.source_attribute_id = vm.source_attribute_id
 AND am.target_category_id = vm.target_category_id;
-- Restore assignments using BOTH destination category and source attribute ID.
INSERT INTO marketplace_product_attribute_assignments
    (
        product_id, category_id, attribute_id, created_at,
        text_value, customer_selectable, customer_selection_required
    )
SELECT
    s.product_id,
    s.target_category_id,
    am.target_attribute_id,
    s.created_at,
    s.text_value,
    s.customer_selectable,
    s.customer_selection_required
FROM _0084_assignment_snapshot s
JOIN _0084_attribute_map am
  ON am.source_category_id = s.source_category_id
 AND am.target_category_id = s.target_category_id
 AND am.source_attribute_id = s.source_attribute_id;

-- Final validation: demo listings, products, attributes, and taxonomy.
DO $$
DECLARE
    v_count integer;
BEGIN
    -- All nine demo listings must remain byte-for-byte equivalent at row level.
    SELECT COUNT(*) INTO v_count
    FROM _0084_demo_snapshot;

    IF v_count <> 9 THEN
        RAISE EXCEPTION '0084 validation failed: expected nine demo listings in the pre-migration snapshot.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM _0084_demo_snapshot s
        LEFT JOIN marketplace_products p ON p.id = s.id
        WHERE p.id IS NULL OR to_jsonb(p) IS DISTINCT FROM s.row_data
    ) THEN
        RAISE EXCEPTION '0084 validation failed: one or more demo listings changed.';
    END IF;

    -- Verify all three live product destinations.
    SELECT COUNT(*) INTO v_count
    FROM _0084_product_moves m
    JOIN marketplace_products p ON p.id = m.product_id
    WHERE p.category_id = m.target_category_id
      AND p.enabled = true
      AND p.status = 'LIVE';

    IF v_count <> 3 THEN
        RAISE EXCEPTION '0084 validation failed: expected three live products in their destination categories; found %.', v_count;
    END IF;

    -- Verify all 21 assignments were restored.
    SELECT COUNT(*) INTO v_count
    FROM marketplace_product_attribute_assignments a
    JOIN _0084_product_moves m ON m.product_id = a.product_id;

    IF v_count <> 21 THEN
        RAISE EXCEPTION '0084 validation failed: expected 21 restored product attribute assignments; found %.', v_count;
    END IF;

    -- Verify the full source-to-destination attribute mapping.
    SELECT COUNT(*) INTO v_count
    FROM _0084_attribute_map;

    IF v_count <> 21 THEN
        RAISE EXCEPTION '0084 validation failed: expected 21 mapped destination attributes; found %.', v_count;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM _0084_attribute_map am
        LEFT JOIN marketplace_product_attributes target
          ON target.id = am.target_attribute_id
         AND target.category_id = am.target_category_id
        WHERE target.id IS NULL
    ) THEN
        RAISE EXCEPTION '0084 validation failed: a destination attribute is missing or has the wrong category.';
    END IF;

    -- Every cloned attribute must retain the same number of option values.
    IF EXISTS (
        SELECT 1
        FROM _0084_attribute_map am
        WHERE (
            SELECT COUNT(*)
            FROM marketplace_product_attribute_values source
            WHERE source.attribute_id = am.source_attribute_id
        ) <> (
            SELECT COUNT(*)
            FROM marketplace_product_attribute_values target
            WHERE target.attribute_id = am.target_attribute_id
        )
    ) THEN
        RAISE EXCEPTION '0084 validation failed: one or more destination attributes have an incorrect option count.';
    END IF;

    -- No duplicate category slugs.
    IF EXISTS (
        SELECT 1
        FROM marketplace_product_categories
        GROUP BY slug
        HAVING COUNT(*) > 1
    ) THEN
        RAISE EXCEPTION '0084 validation failed: duplicate category slugs found.';
    END IF;

    -- Exactly 15 registered departments must exist.
    SELECT COUNT(*) INTO v_count
    FROM _0084_departments;

    IF v_count <> 15 THEN
        RAISE EXCEPTION '0084 validation failed: expected 15 registered Bags & Accessories departments; found %.', v_count;
    END IF;

    -- Validate the identity, name, slug, enabled state, and direct parent
    -- of every approved department.
    IF EXISTS (
        SELECT 1
        FROM (VALUES
            ('handbags', 'Handbags & Purses', 'handbags-purses'),
            ('backpacks', 'Backpacks', 'backpacks'),
            ('travel', 'Travel Bags & Luggage', 'travel-bags-luggage'),
            ('laptop', 'Laptop & Work Bags', 'laptop-work-bags'),
            ('school', 'School Bags & Accessories', 'school-bags-accessories'),
            ('wallets', 'Wallets, Purses & Card Holders', 'wallets-purses-card-holders'),
            ('belts', 'Belts', 'belts'),
            ('headwear', 'Hats, Caps & Headwear', 'hats-caps-headwear'),
            ('scarves', 'Scarves, Shawls & Wraps', 'scarves-shawls-wraps'),
            ('eyewear', 'Sunglasses & Fashion Eyewear', 'sunglasses-fashion-eyewear'),
            ('fashion_accessories', 'Fashion Accessories', 'fashion-accessories'),
            ('bag_organisers', 'Bag Accessories & Organisers', 'bag-accessories-organisers'),
            ('umbrellas', 'Umbrellas & Rain Accessories', 'umbrellas-rain-accessories'),
            ('shopping_bags', 'Shopping & Reusable Bags', 'shopping-reusable-bags'),
            ('baby_changing', 'Baby Changing & Nappy Bags', 'baby-changing-nappy-bags')
        ) AS expected(code, name, slug)
        LEFT JOIN _0084_departments d ON d.code = expected.code
        LEFT JOIN marketplace_product_categories c ON c.id = d.category_id
        WHERE c.id IS NULL
           OR c.parent_id IS DISTINCT FROM '30e30eb8-2be6-4816-8be1-d2dcd1775a79'::uuid
           OR c.enabled IS DISTINCT FROM true
           OR c.name IS DISTINCT FROM expected.name
           OR c.slug IS DISTINCT FROM expected.slug
    ) THEN
        RAISE EXCEPTION '0084 validation failed: an approved department is missing or has incorrect identity, name, slug, parent, or enabled state.';
    END IF;

    -- There must not be any additional enabled direct departments.
    SELECT COUNT(*) INTO v_count
    FROM marketplace_product_categories
    WHERE parent_id = '30e30eb8-2be6-4816-8be1-d2dcd1775a79'
      AND enabled = true;

    IF v_count <> 15 THEN
        RAISE EXCEPTION '0084 validation failed: expected exactly 15 enabled direct departments; found %.', v_count;
    END IF;

    -- The retired Bags & Luggage department must be disabled and empty.
    IF EXISTS (
        SELECT 1
        FROM marketplace_product_categories
        WHERE id = '57d69f6f-fe63-4a6c-96ef-ec169d995f6b'
          AND enabled = true
    ) THEN
        RAISE EXCEPTION '0084 validation failed: old Bags & Luggage department remains enabled.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM marketplace_product_categories
        WHERE parent_id = '57d69f6f-fe63-4a6c-96ef-ec169d995f6b'
    ) THEN
        RAISE EXCEPTION '0084 validation failed: old Bags & Luggage still has child categories.';
    END IF;

    -- No category may be its own parent.
    IF EXISTS (
        SELECT 1
        FROM marketplace_product_categories
        WHERE id = parent_id
    ) THEN
        RAISE EXCEPTION '0084 validation failed: self-parenting category found.';
    END IF;

    -- Detect longer parent/child cycles throughout the category tree.
    IF EXISTS (
        WITH RECURSIVE ancestry(start_id, current_id, parent_id, path, cycle) AS (
            SELECT
                c.id,
                c.id,
                c.parent_id,
                ARRAY[c.id],
                false
            FROM marketplace_product_categories c

            UNION ALL

            SELECT
                a.start_id,
                p.id,
                p.parent_id,
                a.path || p.id,
                p.id = ANY(a.path)
            FROM ancestry a
            JOIN marketplace_product_categories p ON p.id = a.parent_id
            WHERE a.parent_id IS NOT NULL
              AND NOT a.cycle
        )
        SELECT 1
        FROM ancestry
        WHERE cycle = true
    ) THEN
        RAISE EXCEPTION '0084 validation failed: category hierarchy cycle detected.';
    END IF;
END $$;