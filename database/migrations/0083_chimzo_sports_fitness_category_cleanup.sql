-- CHIMZO: Disable eight unapproved, unused Sports & Fitness subcategories.
-- Preserve category records, IDs, slugs, names and parent relationships.
-- This migration must run after 0082.

DO $$
DECLARE
    v_root_id UUID := '3ba26be4-d97a-4583-9dbc-338508756a69';
    v_expected_count INTEGER;
    v_updated_count INTEGER;
    v_count INTEGER;
BEGIN
    -- Confirm the Sports & Fitness root.
    IF NOT EXISTS (
        SELECT 1
        FROM marketplace_product_categories
        WHERE id = v_root_id
          AND name = 'Sports & Fitness'
          AND slug = 'sports-fitness'
          AND enabled = TRUE
    ) THEN
        RAISE EXCEPTION
            'Preflight failed: Sports & Fitness root is missing or disabled.';
    END IF;

    -- Verify the eight exact category identities and parent relationships.
    WITH expected(id, name, slug, parent_id) AS (
        VALUES
        (
            '8156f09a-d743-41ab-b03e-7591b12ef0c4'::UUID,
            'Compression Clothing',
            'compression-clothing',
            'c5aa978e-c1d6-46d0-b664-05a140b213a3'::UUID
        ),
        (
            '4eb63d09-ac16-4cbc-8921-4b85648cb188'::UUID,
            'Cycling Clothing',
            'cycling-clothing',
            'c5aa978e-c1d6-46d0-b664-05a140b213a3'::UUID
        ),
        (
            'e796e27e-1328-4c5f-a7eb-31ee34c79d17'::UUID,
            'Gym & Workout Clothing',
            'gym-workout-clothing',
            'c5aa978e-c1d6-46d0-b664-05a140b213a3'::UUID
        ),
        (
            'e7d12b7b-609b-4ace-b3ca-3747e7da3da4'::UUID,
            'Running Clothing',
            'running-clothing',
            'c5aa978e-c1d6-46d0-b664-05a140b213a3'::UUID
        ),
        (
            '267c42bf-5727-457a-b050-be3e9e2eecf1'::UUID,
            'Sports Bras',
            'sports-bras',
            'c5aa978e-c1d6-46d0-b664-05a140b213a3'::UUID
        ),
        (
            '1997f05c-c563-4f21-a5b4-dbbe9b33e749'::UUID,
            'Sports Clothing Sets',
            'sports-clothing-sets',
            'c5aa978e-c1d6-46d0-b664-05a140b213a3'::UUID
        ),
        (
            'c0c39a0f-56ac-4123-9d44-14361ec3b2ff'::UUID,
            'Team Sport Uniforms & Accessories',
            'team-sport-uniforms-accessories',
            'da726a86-2b4b-404e-b19f-2bafa36bf94e'::UUID
        ),
        (
            '898d04d7-75bb-4a3a-bd58-967431ea5d2e'::UUID,
            'Yoga & Training Clothing',
            'yoga-training-clothing',
            'c5aa978e-c1d6-46d0-b664-05a140b213a3'::UUID
        )
    )
    SELECT COUNT(*)
    INTO v_expected_count
    FROM expected e
    JOIN marketplace_product_categories c
      ON c.id = e.id
     AND c.name = e.name
     AND c.slug = e.slug
     AND c.parent_id = e.parent_id
     AND c.enabled = TRUE;

    IF v_expected_count <> 8 THEN
        RAISE EXCEPTION
            'Preflight failed: expected 8 exact enabled target categories; found %.',
            v_expected_count;
    END IF;

    -- Refuse to disable categories with existing dependencies.
    IF EXISTS (
        SELECT 1
        FROM marketplace_product_categories c
        WHERE c.id IN (
            '8156f09a-d743-41ab-b03e-7591b12ef0c4',
            '4eb63d09-ac16-4cbc-8921-4b85648cb188',
            'e796e27e-1328-4c5f-a7eb-31ee34c79d17',
            'e7d12b7b-609b-4ace-b3ca-3747e7da3da4',
            '267c42bf-5727-457a-b050-be3e9e2eecf1',
            '1997f05c-c563-4f21-a5b4-dbbe9b33e749',
            'c0c39a0f-56ac-4123-9d44-14361ec3b2ff',
            '898d04d7-75bb-4a3a-bd58-967431ea5d2e'
        )
        AND (
            EXISTS (
                SELECT 1
                FROM marketplace_products p
                WHERE p.category_id = c.id
            )
            OR EXISTS (
                SELECT 1
                FROM marketplace_product_attributes a
                WHERE a.category_id = c.id
            )
            OR EXISTS (
                SELECT 1
                FROM marketplace_product_categories child
                WHERE child.parent_id = c.id
            )
        )
    ) THEN
        RAISE EXCEPTION
            'Preflight failed: a target category has products, attributes or child categories.';
    END IF;

    -- Disable only the eight verified categories.
    UPDATE marketplace_product_categories
    SET enabled = FALSE,
        updated_at = NOW()
    WHERE id IN (
        '8156f09a-d743-41ab-b03e-7591b12ef0c4',
        '4eb63d09-ac16-4cbc-8921-4b85648cb188',
        'e796e27e-1328-4c5f-a7eb-31ee34c79d17',
        'e7d12b7b-609b-4ace-b3ca-3747e7da3da4',
        '267c42bf-5727-457a-b050-be3e9e2eecf1',
        '1997f05c-c563-4f21-a5b4-dbbe9b33e749',
        'c0c39a0f-56ac-4123-9d44-14361ec3b2ff',
        '898d04d7-75bb-4a3a-bd58-967431ea5d2e'
    )
    AND enabled = TRUE;

    GET DIAGNOSTICS v_updated_count = ROW_COUNT;

    IF v_updated_count <> 8 THEN
        RAISE EXCEPTION
            'Validation failed: expected to disable 8 categories; disabled %.',
            v_updated_count;
    END IF;

    -- Verify all eight targets are disabled.
    SELECT COUNT(*)
    INTO v_count
    FROM marketplace_product_categories
    WHERE id IN (
        '8156f09a-d743-41ab-b03e-7591b12ef0c4',
        '4eb63d09-ac16-4cbc-8921-4b85648cb188',
        'e796e27e-1328-4c5f-a7eb-31ee34c79d17',
        'e7d12b7b-609b-4ace-b3ca-3747e7da3da4',
        '267c42bf-5727-457a-b050-be3e9e2eecf1',
        '1997f05c-c563-4f21-a5b4-dbbe9b33e749',
        'c0c39a0f-56ac-4123-9d44-14361ec3b2ff',
        '898d04d7-75bb-4a3a-bd58-967431ea5d2e'
    )
    AND enabled = FALSE;

    IF v_count <> 8 THEN
        RAISE EXCEPTION
            'Validation failed: not all eight target categories are disabled.';
    END IF;

    -- Validate the 16 enabled departments.
    SELECT COUNT(*)
    INTO v_count
    FROM marketplace_product_categories
    WHERE parent_id = v_root_id
      AND enabled = TRUE;

    IF v_count <> 16 THEN
        RAISE EXCEPTION
            'Validation failed: expected 16 enabled departments; found %.',
            v_count;
    END IF;

    -- Validate the approved 166 enabled subcategories.
    SELECT COUNT(*)
    INTO v_count
    FROM marketplace_product_categories sub
    JOIN marketplace_product_categories dept
      ON dept.id = sub.parent_id
    WHERE dept.parent_id = v_root_id
      AND dept.enabled = TRUE
      AND sub.enabled = TRUE;

    IF v_count <> 166 THEN
        RAISE EXCEPTION
            'Validation failed: expected 166 enabled subcategories; found %.',
            v_count;
    END IF;

    -- Validate global category slug uniqueness.
    IF EXISTS (
        SELECT slug
        FROM marketplace_product_categories
        GROUP BY slug
        HAVING COUNT(*) > 1
    ) THEN
        RAISE EXCEPTION
            'Validation failed: duplicate category slugs exist.';
    END IF;
END $$;