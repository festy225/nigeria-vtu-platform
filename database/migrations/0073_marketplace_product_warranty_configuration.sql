BEGIN;

DO $$
DECLARE
    electronics_id UUID := 'ff48e91f-f340-4609-be78-7d0d4ba3972e';
    mobile_id UUID := '1ad6efab-795e-430c-af1d-f857a3c43cd1';
    television_id UUID := '2be6c031-59a1-47b0-bf19-0cd5aa436eef';

    electronics_attribute_id UUID := '7f8e7589-7051-442b-a726-3014c02cb097';
    mobile_attribute_id UUID := 'ec867770-febe-4d24-b59b-b9c581b809d7';
    television_attribute_id UUID := '44bdd125-df60-4e92-88c2-f89444e0b89b';

    conflicting_count INTEGER;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM marketplace_product_categories
        WHERE id = electronics_id AND slug = 'electronics'
    ) OR NOT EXISTS (
        SELECT 1 FROM marketplace_product_categories
        WHERE id = mobile_id AND slug = 'mobile-phones'
    ) OR NOT EXISTS (
        SELECT 1 FROM marketplace_product_categories
        WHERE id = television_id AND slug = 'televisions'
    ) THEN
        RAISE EXCEPTION 'Warranty category verification failed.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM marketplace_product_attributes
        WHERE id = electronics_attribute_id
          AND code = 'warranty' AND lower(name) = 'warranty'
    ) OR NOT EXISTS (
        SELECT 1 FROM marketplace_product_attributes
        WHERE id = mobile_attribute_id
          AND code = 'warranty' AND lower(name) = 'warranty'
    ) OR NOT EXISTS (
        SELECT 1 FROM marketplace_product_attributes
        WHERE id = television_attribute_id
          AND code = 'warranty' AND lower(name) = 'warranty'
    ) THEN
        RAISE EXCEPTION 'Warranty attribute verification failed.';
    END IF;

    SELECT COUNT(*) INTO conflicting_count
    FROM (
        SELECT product_id, attribute_id
        FROM marketplace_product_attribute_assignment_values
        WHERE attribute_id IN (
            electronics_attribute_id,
            mobile_attribute_id,
            television_attribute_id
        )
        GROUP BY product_id, attribute_id
        HAVING COUNT(*) > 1
    ) conflicts;

    IF conflicting_count > 0 THEN
        RAISE EXCEPTION
            'Cannot convert warranty to SELECT: % products have multiple assigned warranty values.',
            conflicting_count;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM marketplace_product_attribute_values
        WHERE attribute_id = electronics_attribute_id
          AND lower(code) = 'no-warranty'
          AND lower(value) <> 'no warranty'
    ) THEN
        RAISE EXCEPTION 'Electronics warranty code no-warranty is already used.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM marketplace_product_attribute_values
        WHERE attribute_id = electronics_attribute_id
          AND lower(value) = 'no warranty'
    ) AND EXISTS (
        SELECT 1
        FROM marketplace_product_attribute_values
        WHERE attribute_id = electronics_attribute_id
          AND lower(value) = 'no warranty, 3 months, 6 months, 1 year'
    ) THEN
        RAISE EXCEPTION
            'Electronics contains both standalone and combined No Warranty options.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM (VALUES
            (electronics_attribute_id, '3-months', '3 Months'),
            (electronics_attribute_id, '6-months', '6 Months'),
            (electronics_attribute_id, '1-year', '1 Year'),
            (mobile_attribute_id, 'no-warranty', 'No Warranty'),
            (mobile_attribute_id, '3-months', '3 Months'),
            (mobile_attribute_id, '6-months', '6 Months'),
            (mobile_attribute_id, '1-year', '1 Year'),
            (mobile_attribute_id, '2-years', '2 Years'),
            (television_attribute_id, 'no-warranty', 'No Warranty'),
            (television_attribute_id, '3-months', '3 Months'),
            (television_attribute_id, '6-months', '6 Months'),
            (television_attribute_id, '1-year', '1 Year')
        ) AS desired(attribute_id, code, value)
        JOIN marketplace_product_attribute_values existing
          ON existing.attribute_id = desired.attribute_id
         AND lower(existing.code) = lower(desired.code)
         AND lower(existing.value) <> lower(desired.value)
        WHERE NOT EXISTS (
            SELECT 1
            FROM marketplace_product_attribute_values same_value
            WHERE same_value.attribute_id = desired.attribute_id
              AND lower(same_value.value) = lower(desired.value)
        )
    ) THEN
        RAISE EXCEPTION
            'A required warranty option code is already used by a different value.';
    END IF;
END $$;

-- Normalize the Electronics combined option.
UPDATE marketplace_product_attribute_values
SET code = 'no-warranty',
    value = 'No Warranty',
    enabled = TRUE,
    updated_at = NOW()
WHERE attribute_id = '7f8e7589-7051-442b-a726-3014c02cb097'
  AND lower(value) = 'no warranty, 3 months, 6 months, 1 year';

-- Electronics: No Warranty, 3 Months, 6 Months, 1 Year.
INSERT INTO marketplace_product_attribute_values
    (attribute_id, code, value, enabled, sort_order)
SELECT
    '7f8e7589-7051-442b-a726-3014c02cb097',
    v.code, v.value, TRUE, v.sort_order
FROM (VALUES
    ('3-months', '3 Months', 2),
    ('6-months', '6 Months', 3),
    ('1-year', '1 Year', 4)
) AS v(code, value, sort_order)
WHERE NOT EXISTS (
    SELECT 1
    FROM marketplace_product_attribute_values x
    WHERE x.attribute_id = '7f8e7589-7051-442b-a726-3014c02cb097'
      AND lower(x.value) = lower(v.value)
);

INSERT INTO marketplace_product_attribute_values
    (attribute_id, code, value, enabled, sort_order)
SELECT
    '7f8e7589-7051-442b-a726-3014c02cb097',
    'no-warranty', 'No Warranty', TRUE, 1
WHERE NOT EXISTS (
    SELECT 1
    FROM marketplace_product_attribute_values
    WHERE attribute_id = '7f8e7589-7051-442b-a726-3014c02cb097'
      AND lower(value) = 'no warranty'
);

-- Mobile Phones: includes 2 Years.
INSERT INTO marketplace_product_attribute_values
    (attribute_id, code, value, enabled, sort_order)
SELECT
    'ec867770-febe-4d24-b59b-b9c581b809d7',
    v.code, v.value, TRUE, v.sort_order
FROM (VALUES
    ('no-warranty', 'No Warranty', 1),
    ('3-months', '3 Months', 2),
    ('6-months', '6 Months', 3),
    ('1-year', '1 Year', 4),
    ('2-years', '2 Years', 5)
) AS v(code, value, sort_order)
WHERE NOT EXISTS (
    SELECT 1
    FROM marketplace_product_attribute_values x
    WHERE x.attribute_id = 'ec867770-febe-4d24-b59b-b9c581b809d7'
      AND lower(x.value) = lower(v.value)
);

-- Televisions: No Warranty, 3 Months, 6 Months, 1 Year.
INSERT INTO marketplace_product_attribute_values
    (attribute_id, code, value, enabled, sort_order)
SELECT
    '44bdd125-df60-4e92-88c2-f89444e0b89b',
    v.code, v.value, TRUE, v.sort_order
FROM (VALUES
    ('no-warranty', 'No Warranty', 1),
    ('3-months', '3 Months', 2),
    ('6-months', '6 Months', 3),
    ('1-year', '1 Year', 4)
) AS v(code, value, sort_order)
WHERE NOT EXISTS (
    SELECT 1
    FROM marketplace_product_attribute_values x
    WHERE x.attribute_id = '44bdd125-df60-4e92-88c2-f89444e0b89b'
      AND lower(x.value) = lower(v.value)
);

-- Warranty is seller-provided information, not a variant.
UPDATE marketplace_product_attributes
SET attribute_type = 'SELECT',
    variant_defining = FALSE,
    required = TRUE,
    updated_at = NOW()
WHERE id IN (
    '7f8e7589-7051-442b-a726-3014c02cb097',
    'ec867770-febe-4d24-b59b-b9c581b809d7',
    '44bdd125-df60-4e92-88c2-f89444e0b89b'
);

-- Customer selection is opt-in. Warranty remains seller-provided.
UPDATE marketplace_product_attribute_assignments
SET customer_selectable = FALSE,
    customer_selection_required = FALSE
WHERE attribute_id IN (
    '7f8e7589-7051-442b-a726-3014c02cb097',
    'ec867770-febe-4d24-b59b-b9c581b809d7',
    '44bdd125-df60-4e92-88c2-f89444e0b89b'
);

COMMIT;