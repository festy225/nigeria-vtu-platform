-- CHIMZO Solar & Power category expansion.
-- Migration: 0077
--
-- Adds dedicated solar and power product categories under
-- Electronics & Appliances -> Power, Solar & Electrical.
--
-- Preserves all existing category IDs, product assignments,
-- seller data, variants and attribute assignments.
-- Product reclassification is deliberately excluded.

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM marketplace_product_categories
        WHERE id = 'bdeae836-5a6c-4de4-9ef2-556c8e961d16'
          AND slug = 'power-solar-electrical'
          AND parent_id = 'ff48e91f-f340-4609-be78-7d0d4ba3972e'
    ) THEN
        RAISE EXCEPTION
            'Expected Power, Solar & Electrical department was not found.';
    END IF;

    IF (
        SELECT COUNT(*)
        FROM marketplace_product_categories
        WHERE parent_id = 'bdeae836-5a6c-4de4-9ef2-556c8e961d16'
          AND slug IN (
            'generators',
            'inverters',
            'solar-panels',
            'solar-batteries',
            'ups-surge-protectors',
            'voltage-stabilizers'
          )
    ) <> 6 THEN
        RAISE EXCEPTION
            'Expected six existing Power, Solar & Electrical categories are missing or moved.';
    END IF;
END $$;

CREATE TEMP TABLE chimzo_solar_power_expected (
    parent_slug varchar(255) NOT NULL,
    slug varchar(255) PRIMARY KEY,
    name varchar(255) NOT NULL,
    sort_order integer NOT NULL
) ON COMMIT DROP;

INSERT INTO chimzo_solar_power_expected
(parent_slug, slug, name, sort_order)
VALUES
    ('power-solar-electrical', 'hybrid-inverters', 'Hybrid Inverters', 70),
    ('power-solar-electrical', 'off-grid-inverters', 'Off-Grid Inverters', 80),
    ('power-solar-electrical', 'grid-tied-inverters', 'Grid-Tied Inverters', 90),
    ('power-solar-electrical', 'solar-panel-kits', 'Solar Panel Kits', 100),
    ('power-solar-electrical', 'solar-charge-controllers', 'Solar Charge Controllers', 110),
    ('power-solar-electrical', 'solar-generators', 'Solar Generators', 120),
    ('power-solar-electrical', 'portable-power-stations', 'Portable Power Stations', 130),
    ('power-solar-electrical', 'solar-lighting', 'Solar Lighting', 140),
    ('power-solar-electrical', 'solar-cables-connectors', 'Solar Cables & Connectors', 150),
    ('power-solar-electrical', 'solar-mounting-structures', 'Solar Mounting Structures', 160),
    ('power-solar-electrical', 'solar-accessories', 'Solar Accessories', 170);

INSERT INTO marketplace_product_categories
    (parent_id, slug, name, enabled, sort_order)
SELECT
    parent.id,
    expected.slug,
    expected.name,
    TRUE,
    expected.sort_order
FROM chimzo_solar_power_expected expected
JOIN marketplace_product_categories parent
    ON parent.slug = expected.parent_slug
ON CONFLICT (slug) DO NOTHING;

-- Validate every expected category.
DO $$
DECLARE
    missing_count integer;
    invalid_count integer;
    added_count integer;
BEGIN
    SELECT COUNT(*)
    INTO missing_count
    FROM chimzo_solar_power_expected expected
    LEFT JOIN marketplace_product_categories parent
        ON parent.slug = expected.parent_slug
    LEFT JOIN marketplace_product_categories child
        ON child.slug = expected.slug
    WHERE parent.id IS NULL OR child.id IS NULL;

    IF missing_count > 0 THEN
        RAISE EXCEPTION
            'Solar & Power expansion has % missing categories or parents.',
            missing_count;
    END IF;

    SELECT COUNT(*)
    INTO invalid_count
    FROM chimzo_solar_power_expected expected
    JOIN marketplace_product_categories parent
        ON parent.slug = expected.parent_slug
    JOIN marketplace_product_categories child
        ON child.slug = expected.slug
    WHERE child.parent_id IS DISTINCT FROM parent.id
       OR child.name IS DISTINCT FROM expected.name
       OR child.enabled IS DISTINCT FROM TRUE;

    IF invalid_count > 0 THEN
        RAISE EXCEPTION
            'Solar & Power expansion has % conflicting category rows.',
            invalid_count;
    END IF;

    SELECT COUNT(*)
    INTO added_count
    FROM marketplace_product_categories
    WHERE parent_id = 'bdeae836-5a6c-4de4-9ef2-556c8e961d16'
      AND slug IN (
        'hybrid-inverters',
        'off-grid-inverters',
        'grid-tied-inverters',
        'solar-panel-kits',
        'solar-charge-controllers',
        'solar-generators',
        'portable-power-stations',
        'solar-lighting',
        'solar-cables-connectors',
        'solar-mounting-structures',
        'solar-accessories'
      );

    IF added_count <> 11 THEN
        RAISE EXCEPTION
            'Solar & Power expansion expected 11 categories, found %.',
            added_count;
    END IF;
END $$;