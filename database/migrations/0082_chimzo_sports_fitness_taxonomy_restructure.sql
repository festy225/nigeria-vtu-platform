

-- ============================================================
-- CHIMZO Migration 0082
-- Sports & Fitness taxonomy restructure
-- No category records are deleted.
-- Existing category IDs and product relationships are preserved.
-- ============================================================

-- 1. PREFLIGHT: verify expected root and existing records.
DO $$
DECLARE
    v_count integer;
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM marketplace_product_categories
        WHERE id = '3ba26be4-d97a-4583-9dbc-338508756a69'
          AND slug = 'sports-fitness'
    ) THEN
        RAISE EXCEPTION 'Preflight failed: Sports & Fitness root not found.';
    END IF;

    -- Existing departments that must be reused.
    IF (
        SELECT COUNT(*)
        FROM marketplace_product_categories
        WHERE id IN (
            '6e692200-2c21-4d20-b3a9-a1222764778f',
            'c1835d73-1a53-427e-8a27-539aabcf7319',
            '4ffb62f8-c6e2-440c-9778-db1f3a31bd4b',
            'c5aa978e-c1d6-46d0-b664-05a140b213a3'
        )
    ) <> 4 THEN
        RAISE EXCEPTION 'Preflight failed: one or more existing Sports & Fitness departments are missing.';
    END IF;

    -- Legacy Fashion Sportswear parent.
    IF NOT EXISTS (
        SELECT 1
        FROM marketplace_product_categories
        WHERE id = 'a9b280e4-098e-486d-9639-48f2a9c17159'
          AND parent_id = '13293f20-59d2-49da-b4ca-bfc49847b465'
    ) THEN
        RAISE EXCEPTION 'Preflight failed: legacy Fashion Sportswear parent is missing or has changed.';
    END IF;

    -- Legacy children that will be reused or disabled.
    IF (
        SELECT COUNT(*)
        FROM marketplace_product_categories
        WHERE id IN (
            '19f3282a-5804-42df-a875-8e2d683ea018',
            '8156f09a-d743-41ab-b03e-7591b12ef0c4',
            '4eb63d09-ac16-4cbc-8921-4b85648cb188',
            'e796e27e-1328-4c5f-a7eb-31ee34c79d17',
            'c0c39a0f-56ac-4123-9d44-14361ec3b2ff',
            '75966679-4cc3-4efb-89bf-b6e29b22d55b',
            'e7d12b7b-609b-4ace-b3ca-3747e7da3da4',
            '267c42bf-5727-457a-b050-be3e9e2eecf1',
            '1997f05c-c563-4f21-a5b4-dbbe9b33e749',
            'faf4e3d9-c3e6-48e6-abb5-e04b74e41db3',
            '898d04d7-75bb-4a3a-bd58-967431ea5d2e'
        )
    ) <> 11 THEN
        RAISE EXCEPTION 'Preflight failed: one or more expected legacy Sportswear children are missing.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM marketplace_product_categories
        WHERE id = 'd6bdda3b-0216-4afa-8f0b-b1156db1f0a9'
    ) THEN
        RAISE EXCEPTION 'Preflight failed: Baby & Kids Children''s Sportswear category is missing.';
    END IF;

    -- New department slugs must not already exist.
    SELECT COUNT(*) INTO v_count
    FROM marketplace_product_categories
    WHERE slug IN (
        'football-soccer',
        'basketball',
        'racket-sports',
        'other-team-sports',
        'exercise-workout-accessories',
        'running-walking-athletics',
        'cycling',
        'swimming-water-sports',
        'boxing-martial-arts',
        'golf',
        'fishing-angling',
        'indoor-recreational-sports'
    );

    IF v_count <> 0 THEN
        RAISE EXCEPTION 'Preflight failed: one or more new department slugs already exist.';
    END IF;

    -- Existing department slugs must be in their expected state.
    IF NOT EXISTS (
        SELECT 1 FROM marketplace_product_categories
        WHERE id = '6e692200-2c21-4d20-b3a9-a1222764778f'
          AND slug = 'gym-equipment'
    ) OR NOT EXISTS (
        SELECT 1 FROM marketplace_product_categories
        WHERE id = 'c1835d73-1a53-427e-8a27-539aabcf7319'
          AND slug = 'outdoor-equipment'
    ) OR NOT EXISTS (
        SELECT 1 FROM marketplace_product_categories
        WHERE id = '4ffb62f8-c6e2-440c-9778-db1f3a31bd4b'
          AND slug = 'sports-accessories'
    ) OR NOT EXISTS (
        SELECT 1 FROM marketplace_product_categories
        WHERE id = 'c5aa978e-c1d6-46d0-b664-05a140b213a3'
          AND slug = 'sportswear'
    ) THEN
        RAISE EXCEPTION 'Preflight failed: existing department slug state differs from the audited state.';
    END IF;

    -- 0082_PREFLIGHT_ROOT_AND_EXISTING_DEPARTMENTS
    IF NOT EXISTS (
        SELECT 1
        FROM marketplace_product_categories
        WHERE id = '3ba26be4-d97a-4583-9dbc-338508756a69'
          AND slug = 'sports-fitness'
          AND enabled = true
    ) THEN
        RAISE EXCEPTION
            'Preflight failed: Sports & Fitness root is missing, renamed, or disabled.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM (
            VALUES
                ('6e692200-2c21-4d20-b3a9-a1222764778f'::uuid, 'gym-equipment'),
                ('c1835d73-1a53-427e-8a27-539aabcf7319'::uuid, 'outdoor-equipment'),
                ('4ffb62f8-c6e2-440c-9778-db1f3a31bd4b'::uuid, 'sports-accessories'),
                ('c5aa978e-c1d6-46d0-b664-05a140b213a3'::uuid, 'sportswear')
        ) AS expected(id, slug)
        LEFT JOIN marketplace_product_categories c
            ON c.id = expected.id
        WHERE c.id IS NULL
           OR c.slug IS DISTINCT FROM expected.slug
           OR c.parent_id IS DISTINCT FROM
                '3ba26be4-d97a-4583-9dbc-338508756a69'::uuid
           OR c.enabled IS DISTINCT FROM true
    ) THEN
        RAISE EXCEPTION
            'Preflight failed: an existing Sports & Fitness department changed identity, parent, or enabled state.';
    END IF;

    -- 0082_PREFLIGHT_LEGACY_FASHION_PARENT
    IF NOT EXISTS (
        SELECT 1
        FROM marketplace_product_categories
        WHERE id = 'a9b280e4-098e-486d-9639-48f2a9c17159'
          AND name = 'Sportswear & Activewear'
          AND slug = 'sportswear-activewear'
          AND parent_id = '13293f20-59d2-49da-b4ca-bfc49847b465'
          AND enabled = true
    ) THEN
        RAISE EXCEPTION
            'Preflight failed: legacy Fashion Sportswear parent changed.';
    END IF;

    -- 0082_PREFLIGHT_LEGACY_CHILDREN_AND_ASSOCIATIONS
    IF EXISTS (
        SELECT 1
        FROM (
            VALUES
                ('19f3282a-5804-42df-a875-8e2d683ea018'::uuid),
                ('8156f09a-d743-41ab-b03e-7591b12ef0c4'::uuid),
                ('4eb63d09-ac16-4cbc-8921-4b85648cb188'::uuid),
                ('e796e27e-1328-4c5f-a7eb-31ee34c79d17'::uuid),
                ('c0c39a0f-56ac-4123-9d44-14361ec3b2ff'::uuid),
                ('75966679-4cc3-4efb-89bf-b6e29b22d55b'::uuid),
                ('e7d12b7b-609b-4ace-b3ca-3747e7da3da4'::uuid),
                ('267c42bf-5727-457a-b050-be3e9e2eecf1'::uuid),
                ('1997f05c-c563-4f21-a5b4-dbbe9b33e749'::uuid),
                ('faf4e3d9-c3e6-48e6-abb5-e04b74e41db3'::uuid),
                ('898d04d7-75bb-4a3a-bd58-967431ea5d2e'::uuid)
        ) AS expected(id)
        LEFT JOIN marketplace_product_categories c
            ON c.id = expected.id
        WHERE c.id IS NULL
           OR c.parent_id IS DISTINCT FROM
                'a9b280e4-098e-486d-9639-48f2a9c17159'::uuid
           OR EXISTS (
                SELECT 1
                FROM marketplace_products p
                WHERE p.category_id = expected.id
           )
           OR EXISTS (
                SELECT 1
                FROM marketplace_product_attributes a
                WHERE a.category_id = expected.id
           )
           OR EXISTS (
                SELECT 1
                FROM marketplace_product_categories child
                WHERE child.parent_id = expected.id
           )
    ) THEN
        RAISE EXCEPTION
            'Preflight failed: a legacy Fashion Sportswear child changed parent or has product, attribute, or child associations.';
    END IF;

    -- 0082_PREFLIGHT_DEPARTMENT_SLUG_OWNERSHIP
    IF EXISTS (
        SELECT 1
        FROM (
            VALUES
                ('football-soccer', NULL::uuid),
                ('basketball', NULL::uuid),
                ('racket-sports', NULL::uuid),
                ('other-team-sports', NULL::uuid),
                ('fitness-gym-equipment', NULL::uuid),
                ('exercise-workout-accessories', NULL::uuid),
                ('running-walking-athletics', NULL::uuid),
                ('cycling', NULL::uuid),
                ('swimming-water-sports', NULL::uuid),
                ('boxing-martial-arts', NULL::uuid),
                ('golf', NULL::uuid),
                ('fishing-angling', NULL::uuid),
                ('outdoor-adventure-sports', NULL::uuid),
                ('sportswear-activewear', 'a9b280e4-098e-486d-9639-48f2a9c17159'::uuid),
                ('sports-protective-gear-accessories', NULL::uuid),
                ('indoor-recreational-sports', NULL::uuid)
        ) AS expected(slug, allowed_owner_id)
        JOIN marketplace_product_categories c
            ON c.slug = expected.slug
        WHERE c.id IS DISTINCT FROM expected.allowed_owner_id
    ) THEN
        RAISE EXCEPTION
            'Preflight failed: a target Sports & Fitness department slug has an unexpected owner.';
    END IF;

    -- 0082_PREFLIGHT_RENAMED_SUBCATEGORY_SLUG_OWNERSHIP
    IF EXISTS (
        SELECT 1
        FROM (
            VALUES
                ('gym-workout-clothing', 'e796e27e-1328-4c5f-a7eb-31ee34c79d17'::uuid),
                ('team-sport-uniforms-accessories', 'c0c39a0f-56ac-4123-9d44-14361ec3b2ff'::uuid),
                ('sports-clothing-sets', '1997f05c-c563-4f21-a5b4-dbbe9b33e749'::uuid),
                ('yoga-training-clothing', '898d04d7-75bb-4a3a-bd58-967431ea5d2e'::uuid)
        ) AS expected(slug, allowed_owner_id)
        JOIN marketplace_product_categories c
            ON c.slug = expected.slug
        WHERE c.id IS DISTINCT FROM expected.allowed_owner_id
    ) THEN
        RAISE EXCEPTION
            'Preflight failed: a renamed legacy subcategory slug has an unexpected owner.';
    END IF;
    -- 0082_PREFLIGHT_BABY_KIDS_HIERARCHY_CHECK
    -- Confirm Children's Sportswear remains under
    -- Fashion > Children's Clothing before disabling it.
    IF NOT EXISTS (
        SELECT 1
        FROM marketplace_product_categories c
        JOIN marketplace_product_categories p
            ON p.id = c.parent_id
        WHERE c.id = 'd6bdda3b-0216-4afa-8f0b-b1156db1f0a9'
          AND c.name = 'Children''s Sportswear'
          AND c.slug = 'kids-sportswear'
          AND c.parent_id = '7a8baa23-3572-4244-bd59-f78551665eda'
          AND c.enabled = true
          AND p.name = 'Children''s Clothing'
          AND p.slug = 'childrens-clothing'
          AND p.parent_id = '13293f20-59d2-49da-b4ca-bfc49847b465'
    ) THEN
        RAISE EXCEPTION
            'Preflight failed: Baby & Kids legacy sportswear hierarchy or enabled state has changed.';
    END IF;
END $$;


-- 2. STAGE THE LEGACY FASHION SPORTSWEAR PARENT.
-- This frees the canonical sportswear-activewear slug.
UPDATE marketplace_product_categories
SET
    name = 'Legacy Fashion Sportswear',
    slug = 'legacy-fashion-sportswear-activewear',
    enabled = false,
    updated_at = NOW()
WHERE id = 'a9b280e4-098e-486d-9639-48f2a9c17159';


-- 3. RENAME THE FOUR EXISTING SPORTS & FITNESS DEPARTMENTS.
UPDATE marketplace_product_categories
SET
    name = 'Fitness & Gym Equipment',
    slug = 'fitness-gym-equipment',
    updated_at = NOW()
WHERE id = '6e692200-2c21-4d20-b3a9-a1222764778f';

UPDATE marketplace_product_categories
SET
    name = 'Outdoor & Adventure Sports',
    slug = 'outdoor-adventure-sports',
    updated_at = NOW()
WHERE id = 'c1835d73-1a53-427e-8a27-539aabcf7319';

UPDATE marketplace_product_categories
SET
    name = 'Sports Protective Gear & Accessories',
    slug = 'sports-protective-gear-accessories',
    updated_at = NOW()
WHERE id = '4ffb62f8-c6e2-440c-9778-db1f3a31bd4b';

UPDATE marketplace_product_categories
SET
    name = 'Sportswear & Activewear',
    slug = 'sportswear-activewear',
    updated_at = NOW()
WHERE id = 'c5aa978e-c1d6-46d0-b664-05a140b213a3';


-- 4. CREATE THE TWELVE NEW DEPARTMENTS.
INSERT INTO marketplace_product_categories (
    id,
    parent_id,
    slug,
    name,
    description,
    enabled,
    sort_order,
    created_at,
    updated_at
)
SELECT
    gen_random_uuid(),
    '3ba26be4-d97a-4583-9dbc-338508756a69',
    d.slug,
    d.name,
    NULL,
    true,
    d.sort_order,
    NOW(),
    NOW()
FROM (
    VALUES
        ('football-soccer', 'Football & Soccer', 1),
        ('basketball', 'Basketball', 2),
        ('racket-sports', 'Racket Sports', 3),
        ('other-team-sports', 'Other Team Sports', 4),
        ('exercise-workout-accessories', 'Exercise & Workout Accessories', 6),
        ('running-walking-athletics', 'Running, Walking & Athletics', 7),
        ('cycling', 'Cycling', 8),
        ('swimming-water-sports', 'Swimming & Water Sports', 9),
        ('boxing-martial-arts', 'Boxing & Martial Arts', 10),
        ('golf', 'Golf', 11),
        ('fishing-angling', 'Fishing & Angling', 12),
        ('indoor-recreational-sports', 'Indoor & Recreational Sports', 16)
) AS d(slug, name, sort_order);


-- 5. MOVE AND RENAME REUSABLE LEGACY CATEGORIES.
-- Their IDs remain unchanged, preserving existing relationships.

-- Compression Clothing, Cycling Clothing, Running Clothing, Sports Bras.
UPDATE marketplace_product_categories
SET parent_id = 'c5aa978e-c1d6-46d0-b664-05a140b213a3',
    updated_at = NOW()
WHERE id IN (
    '8156f09a-d743-41ab-b03e-7591b12ef0c4',
    '4eb63d09-ac16-4cbc-8921-4b85648cb188',
    'e7d12b7b-609b-4ace-b3ca-3747e7da3da4',
    '267c42bf-5727-457a-b050-be3e9e2eecf1'
);

-- Gym & Fitness Clothing becomes Gym & Workout Clothing.
UPDATE marketplace_product_categories
SET
    parent_id = 'c5aa978e-c1d6-46d0-b664-05a140b213a3',
    name = 'Gym & Workout Clothing',
    slug = 'gym-workout-clothing',
    updated_at = NOW()
WHERE id = 'e796e27e-1328-4c5f-a7eb-31ee34c79d17';

-- Jerseys & Team Wear becomes Team Sport Uniforms & Accessories.
UPDATE marketplace_product_categories
SET
    parent_id = (
        SELECT id FROM marketplace_product_categories
        WHERE slug = 'other-team-sports'
          AND parent_id = '3ba26be4-d97a-4583-9dbc-338508756a69'
    ),
    name = 'Team Sport Uniforms & Accessories',
    slug = 'team-sport-uniforms-accessories',
    updated_at = NOW()
WHERE id = 'c0c39a0f-56ac-4123-9d44-14361ec3b2ff';

-- Sportswear Sets becomes Sports Clothing Sets.
UPDATE marketplace_product_categories
SET
    parent_id = 'c5aa978e-c1d6-46d0-b664-05a140b213a3',
    name = 'Sports Clothing Sets',
    slug = 'sports-clothing-sets',
    updated_at = NOW()
WHERE id = '1997f05c-c563-4f21-a5b4-dbbe9b33e749';

-- Yoga & Training Wear becomes Yoga & Training Clothing.
UPDATE marketplace_product_categories
SET
    parent_id = 'c5aa978e-c1d6-46d0-b664-05a140b213a3',
    name = 'Yoga & Training Clothing',
    slug = 'yoga-training-clothing',
    updated_at = NOW()
WHERE id = '898d04d7-75bb-4a3a-bd58-967431ea5d2e';


-- 6. DISABLE OBSOLETE GENDER / AGE BRANCHES.
UPDATE marketplace_product_categories
SET enabled = false, updated_at = NOW()
WHERE id IN (
    '19f3282a-5804-42df-a875-8e2d683ea018',
    '75966679-4cc3-4efb-89bf-b6e29b22d55b',
    'faf4e3d9-c3e6-48e6-abb5-e04b74e41db3',
    'd6bdda3b-0216-4afa-8f0b-b1156db1f0a9'
);


-- 7. INSERT NEW SUBCATEGORIES.
-- Slugs for recovered department lists are normalized from their
-- approved names. Reused legacy categories are not duplicated.

CREATE TEMP TABLE _0082_expected_subcategories ON COMMIT DROP AS
WITH category_rows(parent_slug, name, slug, sort_order) AS (
    VALUES

    -- FOOTBALL & SOCCER
    ('football-soccer', 'Footballs', 'footballs', 1),
    ('football-soccer', 'Football Jerseys & Kits', 'football-jerseys-kits', 2),
    ('football-soccer', 'Football Training Equipment', 'football-training-equipment', 3),
    ('football-soccer', 'Goalposts & Nets', 'goalposts-nets', 4),
    ('football-soccer', 'Shin Guards & Protective Gear', 'shin-guards-protective-gear', 5),
    ('football-soccer', 'Goalkeeper Gloves & Equipment', 'goalkeeper-gloves-equipment', 6),
    ('football-soccer', 'Football Socks', 'football-socks', 7),
    ('football-soccer', 'Referee Equipment', 'referee-equipment', 8),
    ('football-soccer', 'Football Accessories', 'football-accessories', 9),

    -- BASKETBALL
    ('basketball', 'Basketballs', 'basketballs', 1),
    ('basketball', 'Basketball Hoops & Rims', 'basketball-hoops-rims', 2),
    ('basketball', 'Basketball Backboards', 'basketball-backboards', 3),
    ('basketball', 'Basketball Nets', 'basketball-nets', 4),
    ('basketball', 'Basketball Jerseys & Kits', 'basketball-jerseys-kits', 5),
    ('basketball', 'Basketball Training Equipment', 'basketball-training-equipment', 6),
    ('basketball', 'Protective Equipment', 'basketball-protective-equipment', 7),

    -- RACKET SPORTS
    ('racket-sports', 'Lawn Tennis', 'lawn-tennis', 1),
    ('racket-sports', 'Table Tennis', 'table-tennis', 2),
    ('racket-sports', 'Badminton', 'badminton', 3),
    ('racket-sports', 'Squash', 'squash', 4),
    ('racket-sports', 'Padel', 'padel', 5),
    ('racket-sports', 'Pickleball', 'pickleball', 6),
    ('racket-sports', 'Rackets & Bats', 'rackets-bats', 7),
    ('racket-sports', 'Balls & Shuttlecocks', 'balls-shuttlecocks', 8),
    ('racket-sports', 'Nets & Posts', 'nets-posts', 9),
    ('racket-sports', 'Grips, Strings & Accessories', 'grips-strings-accessories', 10),
    ('racket-sports', 'Racket Sport Bags', 'racket-sport-bags', 11),

    -- OTHER TEAM SPORTS
    ('other-team-sports', 'Volleyball', 'volleyball', 1),
    ('other-team-sports', 'Rugby', 'rugby', 2),
    ('other-team-sports', 'Handball', 'handball', 3),
    ('other-team-sports', 'Hockey', 'hockey', 4),
    ('other-team-sports', 'Cricket', 'cricket', 5),
    ('other-team-sports', 'Baseball & Softball', 'baseball-softball', 6),
    ('other-team-sports', 'American Football', 'american-football', 7),
    ('other-team-sports', 'Netball', 'netball', 8),
    ('other-team-sports', 'Team Sport Training Equipment', 'team-sport-training-equipment', 9),

    -- FITNESS & GYM EQUIPMENT
    ('fitness-gym-equipment', 'Treadmills', 'treadmills', 1),
    ('fitness-gym-equipment', 'Exercise Bikes', 'exercise-bikes', 2),
    ('fitness-gym-equipment', 'Elliptical Trainers', 'elliptical-trainers', 3),
    ('fitness-gym-equipment', 'Rowing Machines', 'rowing-machines', 4),
    ('fitness-gym-equipment', 'Multi-Gym Machines', 'multi-gym-machines', 5),
    ('fitness-gym-equipment', 'Weight Benches', 'weight-benches', 6),
    ('fitness-gym-equipment', 'Dumbbells & Barbells', 'dumbbells-barbells', 7),
    ('fitness-gym-equipment', 'Weight Plates & Kettlebells', 'weight-plates-kettlebells', 8),
    ('fitness-gym-equipment', 'Power Racks & Squat Racks', 'power-racks-squat-racks', 9),
    ('fitness-gym-equipment', 'Strength Training Machines', 'strength-training-machines', 10),
    ('fitness-gym-equipment', 'Cardio Equipment', 'cardio-equipment', 11),
    ('fitness-gym-equipment', 'Home Gym Systems', 'home-gym-systems', 12),

    -- EXERCISE & WORKOUT ACCESSORIES
    ('exercise-workout-accessories', 'Resistance Bands', 'resistance-bands', 1),
    ('exercise-workout-accessories', 'Skipping Ropes', 'skipping-ropes', 2),
    ('exercise-workout-accessories', 'Exercise Mats', 'exercise-mats', 3),
    ('exercise-workout-accessories', 'Yoga Mats & Blocks', 'yoga-mats-blocks', 4),
    ('exercise-workout-accessories', 'Gym Balls & Stability Balls', 'gym-balls-stability-balls', 5),
    ('exercise-workout-accessories', 'Push-Up Bars & Boards', 'push-up-bars-boards', 6),
    ('exercise-workout-accessories', 'Pull-Up Bars', 'pull-up-bars', 7),
    ('exercise-workout-accessories', 'Abdominal Trainers', 'abdominal-trainers', 8),
    ('exercise-workout-accessories', 'Hand Grippers', 'hand-grippers', 9),
    ('exercise-workout-accessories', 'Foam Rollers', 'foam-rollers', 10),
    ('exercise-workout-accessories', 'Workout Steps', 'workout-steps', 11),
    ('exercise-workout-accessories', 'Exercise Gloves & Belts', 'exercise-gloves-belts', 12),
    ('exercise-workout-accessories', 'Fitness Accessories Sets', 'fitness-accessories-sets', 13),

    -- RUNNING, WALKING & ATHLETICS
    ('running-walking-athletics', 'Running & Jogging Accessories', 'running-jogging-accessories', 1),
    ('running-walking-athletics', 'Track & Field Equipment', 'track-field-equipment', 2),
    ('running-walking-athletics', 'Athletics Training Equipment', 'athletics-training-equipment', 3),
    ('running-walking-athletics', 'Starting Blocks', 'starting-blocks', 4),
    ('running-walking-athletics', 'Hurdles & Training Cones', 'hurdles-training-cones', 5),
    ('running-walking-athletics', 'Relay Batons', 'relay-batons', 6),
    ('running-walking-athletics', 'Running Belts & Hydration Packs', 'running-belts-hydration-packs', 7),
    ('running-walking-athletics', 'Race Timing & Training Accessories', 'race-timing-training-accessories', 8),
    ('running-walking-athletics', 'Walking & Hiking Poles', 'walking-hiking-poles', 9),

    -- CYCLING
    ('cycling', 'Mountain Bikes', 'mountain-bikes', 1),
    ('cycling', 'Road Bikes', 'road-bikes', 2),
    ('cycling', 'Hybrid Bikes', 'hybrid-bikes', 3),
    ('cycling', 'BMX Bikes', 'bmx-bikes', 4),
    ('cycling', 'Children''s Bicycles', 'childrens-bicycles', 5),
    ('cycling', 'Folding Bicycles', 'folding-bicycles', 6),
    ('cycling', 'Bicycle Frames & Components', 'bicycle-frames-components', 7),
    ('cycling', 'Bicycle Helmets', 'bicycle-helmets', 8),
    ('cycling', 'Bicycle Lights & Reflectors', 'bicycle-lights-reflectors', 9),
    ('cycling', 'Bicycle Pumps & Repair Kits', 'bicycle-pumps-repair-kits', 10),
    ('cycling', 'Bicycle Locks & Security', 'bicycle-locks-security', 11),
    ('cycling', 'Cycling Accessories', 'cycling-accessories', 12),

    -- SWIMMING & WATER SPORTS
    ('swimming-water-sports', 'Swimming Goggles', 'swimming-goggles', 1),
    ('swimming-water-sports', 'Swimming Caps', 'swimming-caps', 2),
    ('swimming-water-sports', 'Swimming Costumes & Swimwear', 'swimming-costumes-swimwear', 3),
    ('swimming-water-sports', 'Swimming Training Equipment', 'swimming-training-equipment', 4),
    ('swimming-water-sports', 'Swimming Pools & Pool Accessories', 'swimming-pools-pool-accessories', 5),
    ('swimming-water-sports', 'Life Jackets & Buoyancy Aids', 'life-jackets-buoyancy-aids', 6),
    ('swimming-water-sports', 'Snorkelling Equipment', 'snorkelling-equipment', 7),
    ('swimming-water-sports', 'Diving Equipment', 'diving-equipment', 8),
    ('swimming-water-sports', 'Surfing Equipment', 'surfing-equipment', 9),
    ('swimming-water-sports', 'Kayaking & Canoeing', 'kayaking-canoeing', 10),
    ('swimming-water-sports', 'Paddleboarding', 'paddleboarding', 11),
    ('swimming-water-sports', 'Water Sport Accessories', 'water-sport-accessories', 12),

    -- BOXING & MARTIAL ARTS
    ('boxing-martial-arts', 'Boxing Gloves', 'boxing-gloves', 1),
    ('boxing-martial-arts', 'Punching Bags', 'punching-bags', 2),
    ('boxing-martial-arts', 'Boxing Pads & Targets', 'boxing-pads-targets', 3),
    ('boxing-martial-arts', 'Boxing Hand Wraps', 'boxing-hand-wraps', 4),
    ('boxing-martial-arts', 'Boxing Head Guards', 'boxing-head-guards', 5),
    ('boxing-martial-arts', 'Martial Arts Uniforms', 'martial-arts-uniforms', 6),
    ('boxing-martial-arts', 'Martial Arts Belts', 'martial-arts-belts', 7),
    ('boxing-martial-arts', 'Taekwondo Equipment', 'taekwondo-equipment', 8),
    ('boxing-martial-arts', 'Karate Equipment', 'karate-equipment', 9),
    ('boxing-martial-arts', 'Judo & Jiu-Jitsu Equipment', 'judo-jiu-jitsu-equipment', 10),
    ('boxing-martial-arts', 'Protective Body Gear', 'protective-body-gear', 11),
    ('boxing-martial-arts', 'Combat Sport Training Accessories', 'combat-sport-training-accessories', 12),

    -- GOLF
    ('golf', 'Golf Clubs', 'golf-clubs', 1),
    ('golf', 'Golf Club Sets', 'golf-club-sets', 2),
    ('golf', 'Golf Balls', 'golf-balls', 3),
    ('golf', 'Golf Bags', 'golf-bags', 4),
    ('golf', 'Golf Gloves', 'golf-gloves', 5),
    ('golf', 'Golf Tees', 'golf-tees', 6),
    ('golf', 'Golf Training Aids', 'golf-training-aids', 7),
    ('golf', 'Golf Nets & Mats', 'golf-nets-mats', 8),
    ('golf', 'Golf Trolleys', 'golf-trolleys', 9),
    ('golf', 'Golf Course Accessories', 'golf-course-accessories', 10),

    -- FISHING & ANGLING
    ('fishing-angling', 'Fishing Rods', 'fishing-rods', 1),
    ('fishing-angling', 'Fishing Reels', 'fishing-reels', 2),
    ('fishing-angling', 'Fishing Lines', 'fishing-lines', 3),
    ('fishing-angling', 'Fishing Hooks', 'fishing-hooks', 4),
    ('fishing-angling', 'Fishing Baits & Lures', 'fishing-baits-lures', 5),
    ('fishing-angling', 'Fishing Nets', 'fishing-nets', 6),
    ('fishing-angling', 'Fishing Tackle Boxes', 'fishing-tackle-boxes', 7),
    ('fishing-angling', 'Fishing Accessories', 'fishing-accessories', 8),
    ('fishing-angling', 'Fishing Clothing & Protective Gear', 'fishing-clothing-protective-gear', 9),
    ('fishing-angling', 'Fishing Tools & Equipment', 'fishing-tools-equipment', 10),
    ('fishing-angling', 'Fishing Safety Equipment', 'fishing-safety-equipment', 11),

    -- OUTDOOR & ADVENTURE SPORTS
    ('outdoor-adventure-sports', 'Hiking & Trekking Equipment', 'hiking-trekking-equipment', 1),
    ('outdoor-adventure-sports', 'Climbing Equipment', 'climbing-equipment', 2),
    ('outdoor-adventure-sports', 'Mountaineering Equipment', 'mountaineering-equipment', 3),
    ('outdoor-adventure-sports', 'Skateboarding', 'skateboarding', 4),
    ('outdoor-adventure-sports', 'Roller Skating & Inline Skates', 'roller-skating-inline-skates', 5),
    ('outdoor-adventure-sports', 'Scooters & Sporting Scooters', 'scooters-sporting-scooters', 6),
    ('outdoor-adventure-sports', 'Archery Equipment', 'archery-equipment', 7),
    ('outdoor-adventure-sports', 'Horse Riding Equipment', 'horse-riding-equipment', 8),
    ('outdoor-adventure-sports', 'Equestrian Accessories', 'equestrian-accessories', 9),
    ('outdoor-adventure-sports', 'Adventure Sport Protective Gear', 'adventure-sport-protective-gear', 10),
    ('outdoor-adventure-sports', 'Orienteering & Navigation Equipment', 'orienteering-navigation-equipment', 11),

    -- SPORTSWEAR & ACTIVEWEAR
    ('sportswear-activewear', 'Sports T-Shirts & Tops', 'sports-t-shirts-tops', 1),
    ('sportswear-activewear', 'Sports Shorts', 'sports-shorts', 2),
    ('sportswear-activewear', 'Tracksuits', 'tracksuits', 3),
    ('sportswear-activewear', 'Leggings & Sports Tights', 'leggings-sports-tights', 4),
    ('sportswear-activewear', 'Sports Socks', 'sports-socks', 5),

    -- SPORTS PROTECTIVE GEAR & ACCESSORIES
    ('sports-protective-gear-accessories', 'Knee & Elbow Pads', 'knee-elbow-pads', 1),
    ('sports-protective-gear-accessories', 'Ankle & Wrist Supports', 'ankle-wrist-supports', 2),
    ('sports-protective-gear-accessories', 'Mouthguards', 'mouthguards', 3),
    ('sports-protective-gear-accessories', 'Sports Helmets', 'sports-helmets', 4),
    ('sports-protective-gear-accessories', 'General Shin Guards', 'general-shin-guards', 5),
    ('sports-protective-gear-accessories', 'Protective Gloves', 'protective-gloves', 6),
    ('sports-protective-gear-accessories', 'Sports Safety Guards', 'sports-safety-guards', 7),
    ('sports-protective-gear-accessories', 'Sports Goggles & Eyewear', 'sports-goggles-eyewear', 8),
    ('sports-protective-gear-accessories', 'Sports Water Bottles', 'sports-water-bottles', 9),
    ('sports-protective-gear-accessories', 'Whistles & Stopwatches', 'whistles-stopwatches', 10),
    ('sports-protective-gear-accessories', 'Training Cones & Markers', 'training-cones-markers', 11),
    ('sports-protective-gear-accessories', 'Sports Equipment Bags & Storage', 'sports-equipment-bags-storage', 12),
    ('sports-protective-gear-accessories', 'Referee & Coaching Accessories', 'referee-coaching-accessories', 13),

    -- INDOOR & RECREATIONAL SPORTS
    ('indoor-recreational-sports', 'Table Football & Foosball', 'table-football-foosball', 1),
    ('indoor-recreational-sports', 'Billiards & Pool Tables', 'billiards-pool-tables', 2),
    ('indoor-recreational-sports', 'Snooker Equipment', 'snooker-equipment', 3),
    ('indoor-recreational-sports', 'Darts & Dartboards', 'darts-dartboards', 4),
    ('indoor-recreational-sports', 'Table Tennis Tables', 'table-tennis-tables', 5),
    ('indoor-recreational-sports', 'Chess & Sports Strategy Games', 'chess-sports-strategy-games', 6),
    ('indoor-recreational-sports', 'Trampolines', 'trampolines', 7),
    ('indoor-recreational-sports', 'Gymnastics Equipment', 'gymnastics-equipment', 8),
    ('indoor-recreational-sports', 'Dance & Aerobics Equipment', 'dance-aerobics-equipment', 9),
    ('indoor-recreational-sports', 'Recreational Game Equipment', 'recreational-game-equipment', 10)
)
SELECT
    p.id AS parent_id,
    c.name,
    c.slug,
    c.sort_order
FROM category_rows c
JOIN marketplace_product_categories p
  ON p.slug = c.parent_slug
 AND p.parent_id = '3ba26be4-d97a-4583-9dbc-338508756a69';

DO $$
DECLARE
    v_expected_count integer;
    v_duplicate_count integer;
    v_conflict_count integer;
    v_inserted_count integer;
BEGIN
    SELECT COUNT(*)
    INTO v_expected_count
    FROM _0082_expected_subcategories;

    IF v_expected_count <> 166 THEN
        RAISE EXCEPTION
            'Migration 0082: expected 166 resolvable subcategories, found %.',
            v_expected_count;
    END IF;

    SELECT COUNT(*)
    INTO v_duplicate_count
    FROM (
        SELECT slug
        FROM _0082_expected_subcategories
        GROUP BY slug
        HAVING COUNT(*) > 1
    ) duplicates;

    IF v_duplicate_count <> 0 THEN
        RAISE EXCEPTION
            'Migration 0082: duplicate slugs exist in the expected subcategory rows.';
    END IF;

    SELECT COUNT(*)
    INTO v_conflict_count
    FROM _0082_expected_subcategories expected
    JOIN marketplace_product_categories existing
      ON existing.slug = expected.slug;

    IF v_conflict_count <> 0 THEN
        RAISE EXCEPTION
            'Migration 0082: one or more expected subcategory slugs already exist.';
    END IF;

    INSERT INTO marketplace_product_categories (
        id,
        parent_id,
        slug,
        name,
        description,
        enabled,
        sort_order,
        created_at,
        updated_at
    )
    SELECT
        gen_random_uuid(),
        parent_id,
        slug,
        name,
        NULL,
        TRUE,
        sort_order,
        NOW(),
        NOW()
    FROM _0082_expected_subcategories;

    GET DIAGNOSTICS v_inserted_count = ROW_COUNT;

    IF v_inserted_count <> 166 THEN
        RAISE EXCEPTION
            'Migration 0082: expected to insert 166 subcategories, inserted %.',
            v_inserted_count;
    END IF;
END $$;

-- 8. VALIDATE THE RESULT BEFORE COMMITTING.
-- 0082_VALIDATE_ALL_166_SUBCATEGORIES
DO $$
DECLARE
    v_department_count integer;
    v_missing_department_count integer;
    v_expected_count integer;
    v_missing_subcategory_count integer;
    v_missing_reused_count integer;
    v_duplicate_count integer;
BEGIN
    SELECT COUNT(*)
    INTO v_department_count
    FROM marketplace_product_categories
    WHERE parent_id = '3ba26be4-d97a-4583-9dbc-338508756a69'
      AND enabled = TRUE;

    IF v_department_count <> 16 THEN
        RAISE EXCEPTION
            'Validation failed: expected 16 enabled Sports & Fitness departments, found %.',
            v_department_count;
    END IF;

    -- Validate all 16 department names and slugs.
    SELECT COUNT(*)
    INTO v_missing_department_count
    FROM (
        VALUES
            ('football-soccer', 'Football & Soccer'),
            ('basketball', 'Basketball'),
            ('racket-sports', 'Racket Sports'),
            ('other-team-sports', 'Other Team Sports'),
            ('fitness-gym-equipment', 'Fitness & Gym Equipment'),
            ('exercise-workout-accessories', 'Exercise & Workout Accessories'),
            ('running-walking-athletics', 'Running, Walking & Athletics'),
            ('cycling', 'Cycling'),
            ('swimming-water-sports', 'Swimming & Water Sports'),
            ('boxing-martial-arts', 'Boxing & Martial Arts'),
            ('golf', 'Golf'),
            ('fishing-angling', 'Fishing & Angling'),
            ('outdoor-adventure-sports', 'Outdoor & Adventure Sports'),
            ('sportswear-activewear', 'Sportswear & Activewear'),
            ('sports-protective-gear-accessories', 'Sports Protective Gear & Accessories'),
            ('indoor-recreational-sports', 'Indoor & Recreational Sports')
    ) expected(slug, name)
    WHERE NOT EXISTS (
        SELECT 1
        FROM marketplace_product_categories actual
        WHERE actual.slug = expected.slug
          AND actual.name = expected.name
          AND actual.parent_id = '3ba26be4-d97a-4583-9dbc-338508756a69'
          AND actual.enabled = TRUE
    );

    IF v_missing_department_count <> 0 THEN
        RAISE EXCEPTION
            'Validation failed: one or more of the 16 expected departments have the wrong name, slug, parent, or enabled state.';
    END IF;

    -- Confirm all 166 expected subcategories were inserted with exact values.
    SELECT COUNT(*)
    INTO v_expected_count
    FROM _0082_expected_subcategories;

    IF v_expected_count <> 166 THEN
        RAISE EXCEPTION
            'Validation failed: expected-subcategory reference table contains % rows, not 166.',
            v_expected_count;
    END IF;

    SELECT COUNT(*)
    INTO v_missing_subcategory_count
    FROM _0082_expected_subcategories expected
    WHERE NOT EXISTS (
        SELECT 1
        FROM marketplace_product_categories actual
        WHERE actual.parent_id = expected.parent_id
          AND actual.name = expected.name
          AND actual.slug = expected.slug
          AND actual.sort_order = expected.sort_order
          AND actual.enabled = TRUE
    );

    IF v_missing_subcategory_count <> 0 THEN
        RAISE EXCEPTION
            'Validation failed: % of the 166 expected subcategories are missing or have incorrect values.',
            v_missing_subcategory_count;
    END IF;

    -- Validate all eight reused categories by ID, name, slug, parent and enabled state.
    SELECT COUNT(*)
    INTO v_missing_reused_count
    FROM (
        VALUES
            (
                '8156f09a-d743-41ab-b03e-7591b12ef0c4'::uuid,
                'Compression Clothing',
                'compression-clothing',
                'sportswear-activewear'
            ),
            (
                '4eb63d09-ac16-4cbc-8921-4b85648cb188'::uuid,
                'Cycling Clothing',
                'cycling-clothing',
                'sportswear-activewear'
            ),
            (
                'e7d12b7b-609b-4ace-b3ca-3747e7da3da4'::uuid,
                'Running Clothing',
                'running-clothing',
                'sportswear-activewear'
            ),
            (
                '267c42bf-5727-457a-b050-be3e9e2eecf1'::uuid,
                'Sports Bras',
                'sports-bras',
                'sportswear-activewear'
            ),
            (
                'e796e27e-1328-4c5f-a7eb-31ee34c79d17'::uuid,
                'Gym & Workout Clothing',
                'gym-workout-clothing',
                'sportswear-activewear'
            ),
            (
                'c0c39a0f-56ac-4123-9d44-14361ec3b2ff'::uuid,
                'Team Sport Uniforms & Accessories',
                'team-sport-uniforms-accessories',
                'other-team-sports'
            ),
            (
                '1997f05c-c563-4f21-a5b4-dbbe9b33e749'::uuid,
                'Sports Clothing Sets',
                'sports-clothing-sets',
                'sportswear-activewear'
            ),
            (
                '898d04d7-75bb-4a3a-bd58-967431ea5d2e'::uuid,
                'Yoga & Training Clothing',
                'yoga-training-clothing',
                'sportswear-activewear'
            )
    ) expected(id, name, slug, parent_slug)
    WHERE NOT EXISTS (
        SELECT 1
        FROM marketplace_product_categories actual
        JOIN marketplace_product_categories parent
          ON parent.id = actual.parent_id
        WHERE actual.id = expected.id
          AND actual.name = expected.name
          AND actual.slug = expected.slug
          AND actual.enabled = TRUE
          AND parent.slug = expected.parent_slug
          AND parent.parent_id = '3ba26be4-d97a-4583-9dbc-338508756a69'
          AND parent.enabled = TRUE
    );

    IF v_missing_reused_count <> 0 THEN
        RAISE EXCEPTION
            'Validation failed: one or more of the eight reused categories have incorrect IDs, names, slugs, parents, or enabled states.';
    END IF;

    -- Confirm there are no duplicate category slugs anywhere.
    SELECT COUNT(*)
    INTO v_duplicate_count
    FROM (
        SELECT slug
        FROM marketplace_product_categories
        GROUP BY slug
        HAVING COUNT(*) > 1
    ) duplicates;

    IF v_duplicate_count <> 0 THEN
        RAISE EXCEPTION
            'Validation failed: duplicate category slugs detected.';
    END IF;

    -- Confirm obsolete categories are disabled.
    IF EXISTS (
        SELECT 1
        FROM marketplace_product_categories
        WHERE id IN (
            'a9b280e4-098e-486d-9639-48f2a9c17159',
            '19f3282a-5804-42df-a875-8e2d683ea018',
            '75966679-4cc3-4efb-89bf-b6e29b22d55b',
            'faf4e3d9-c3e6-48e6-abb5-e04b74e41db3',
            'd6bdda3b-0216-4afa-8f0b-b1156db1f0a9'
        )
        AND enabled = TRUE
    ) THEN
        RAISE EXCEPTION
            'Validation failed: an obsolete category remains enabled.';
    END IF;
END $$;
