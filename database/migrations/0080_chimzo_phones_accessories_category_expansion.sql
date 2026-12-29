-- CHIMZO Migration 0080
-- Phones & Accessories category expansion.
-- The migration runner supplies the transaction.

CREATE TEMP TABLE chimzo_0080_expected_categories (
    parent_slug TEXT NOT NULL,
    slug TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    sort_order INTEGER NOT NULL,
    existing_id UUID NULL
) ON COMMIT DROP;

INSERT INTO chimzo_0080_expected_categories
    (parent_slug, slug, name, sort_order, existing_id)
VALUES
-- Mobile Phones: 4
('mobile-phones','smartphones','Smartphones',10,NULL),
('mobile-phones','feature-phones','Feature Phones',20,NULL),
('mobile-phones','rugged-phones','Rugged Phones',30,NULL),
('mobile-phones','foldable-phones','Foldable Phones',40,NULL),

-- Phone Cases & Protection: 8
('phone-cases-protection','phone-cases','Phone Cases',10,'045eded9-5a05-4745-ad5c-1b20cd0347a1'),
('phone-cases-protection','screen-protectors','Screen Protectors',20,'074cedc1-cb38-4a5b-815d-6af692ea1952'),
('phone-cases-protection','camera-lens-protectors','Camera Lens Protectors',30,NULL),
('phone-cases-protection','phone-skins-decals','Phone Skins & Decals',40,NULL),
('phone-cases-protection','wallet-flip-cases','Wallet & Flip Cases',50,NULL),
('phone-cases-protection','rugged-waterproof-cases','Rugged & Waterproof Cases',60,NULL),
('phone-cases-protection','phone-charms-straps-grips','Phone Charms, Straps & Grips',70,NULL),
('phone-cases-protection','dust-plugs-port-covers','Dust Plugs & Port Covers',80,NULL),

-- Chargers, Cables & Power: 8
('chargers-cables-power','chargers-adapters','Chargers & Adapters',10,'d2c33045-f369-43c2-9939-c00ff695409c'),
('chargers-cables-power','phone-cables','Phone Cables',20,'76187153-73f6-41a9-9d78-a0e79ce758e8'),
('chargers-cables-power','power-banks','Power Banks',30,'371198a6-be67-4feb-8de5-ac751e91fe3b'),
('chargers-cables-power','wireless-chargers','Wireless Chargers',40,NULL),
('chargers-cables-power','car-chargers','Car Chargers',50,NULL),
('chargers-cables-power','charging-docks-cradles','Charging Docks & Cradles',60,NULL),
('chargers-cables-power','battery-cases','Battery Cases',70,NULL),
('chargers-cables-power','replacement-batteries','Replacement Batteries',80,NULL),

-- Earphones, Headphones & Speakers: 8
('earphones-headphones-speakers','wireless-earbuds','Wireless Earbuds',10,NULL),
('earphones-headphones-speakers','bluetooth-headphones','Bluetooth Headphones',20,NULL),
('earphones-headphones-speakers','wired-earphones','Wired Earphones',30,NULL),
('earphones-headphones-speakers','wired-headphones','Wired Headphones',40,NULL),
('earphones-headphones-speakers','bluetooth-speakers','Bluetooth Speakers',50,NULL),
('earphones-headphones-speakers','portable-speakers-audio-docks','Portable Speakers & Audio Docks',60,NULL),
('earphones-headphones-speakers','lavalier-wireless-microphones','Lavalier & Wireless Microphones',70,NULL),
('earphones-headphones-speakers','audio-adapters','Audio Adapters',80,NULL),

-- Phone Mounts, Holders & Stands: 7
('phone-mounts-holders-stands','car-phone-holders','Car Phone Holders',10,NULL),
('phone-mounts-holders-stands','dashboard-mounts','Dashboard Mounts',20,NULL),
('phone-mounts-holders-stands','desk-phone-stands','Desk Phone Stands',30,NULL),
('phone-mounts-holders-stands','bike-motorcycle-mounts','Bike & Motorcycle Mounts',40,NULL),
('phone-mounts-holders-stands','magnetic-phone-holders','Magnetic Phone Holders',50,NULL),
('phone-mounts-holders-stands','tablet-phone-stands','Tablet & Phone Stands',60,NULL),
('phone-mounts-holders-stands','armbands-sports-holders','Armbands & Sports Holders',70,NULL),

-- Mobile Photography & Video: 8
('mobile-photography-video','selfie-sticks','Selfie Sticks',10,NULL),
('mobile-photography-video','tripods','Tripods',20,NULL),
('mobile-photography-video','gimbals-stabilizers','Gimbals & Stabilizers',30,NULL),
('mobile-photography-video','ring-lights-selfie-lights','Ring Lights & Selfie Lights',40,NULL),
('mobile-photography-video','camera-lens-attachments','Camera Lens Attachments',50,NULL),
('mobile-photography-video','mobile-photography-kits','Mobile Photography Kits',60,NULL),
('mobile-photography-video','external-camera-flashes','External Camera Flashes',70,NULL),
('mobile-photography-video','video-recording-accessories','Video Recording Accessories',80,NULL),

-- Memory, Storage & Connectivity: 9
('memory-storage-connectivity','microsd-memory-cards','MicroSD Memory Cards',10,NULL),
('memory-storage-connectivity','usb-flash-drives','USB Flash Drives',20,NULL),
('memory-storage-connectivity','usb-c-flash-drives','USB-C Flash Drives',30,NULL),
('memory-storage-connectivity','card-readers','Card Readers',40,NULL),
('memory-storage-connectivity','otg-adapters','OTG Adapters',50,NULL),
('memory-storage-connectivity','usb-hubs','USB Hubs',60,NULL),
('memory-storage-connectivity','sim-cards-accessories','SIM Cards & SIM Accessories',70,NULL),
('memory-storage-connectivity','signal-boosters','Signal Boosters',80,NULL),
('memory-storage-connectivity','mobile-hotspots','Mobile Hotspots',90,NULL),

-- Phone Parts & Repair: 8
('phone-parts-repair','replacement-screens','Replacement Screens',10,NULL),
('phone-parts-repair','touchscreens-digitizers','Touchscreens & Digitizers',20,NULL),
('phone-parts-repair','charging-ports','Charging Ports',30,NULL),
('phone-parts-repair','replacement-cameras','Replacement Cameras',40,NULL),
('phone-parts-repair','flex-cables','Flex Cables',50,NULL),
('phone-parts-repair','back-covers-housings','Back Covers & Housings',60,NULL),
('phone-parts-repair','sim-trays','SIM Trays',70,NULL),
('phone-parts-repair','repair-tools-kits','Repair Tools & Kits',80,NULL),

-- Mobile Gaming & Input Accessories: 6
('mobile-gaming-input-accessories','mobile-game-controllers','Mobile Game Controllers',10,NULL),
('mobile-gaming-input-accessories','gaming-triggers','Gaming Triggers',20,NULL),
('mobile-gaming-input-accessories','phone-cooling-fans','Phone Cooling Fans',30,NULL),
('mobile-gaming-input-accessories','styluses-touch-pens','Styluses & Touch Pens',40,NULL),
('mobile-gaming-input-accessories','smartphone-keyboards','Smartphone Keyboards',50,NULL),
('mobile-gaming-input-accessories','mobile-gaming-accessories','Mobile Gaming Accessories',60,NULL),

-- Smartwatches & Wearable Accessories: 8 total
('smartwatches-wearables','smartwatches','Smartwatches',10,'2a7f2583-6806-4e7b-aeb1-b1caaed739ad'),
('smartwatches-wearables','fitness-trackers','Fitness Trackers',20,'c50c3cc3-abdc-4202-91ec-3fa27cb8ebdf'),
('smartwatches-wearables','wearable-accessories','Wearable Accessories',30,'a3ead4f5-cde9-4744-8acc-6018bc87c0e6'),
('wearable-accessories','smartwatch-straps','Smartwatch Straps',40,NULL),
('wearable-accessories','smartwatch-chargers','Smartwatch Chargers',50,NULL),
('wearable-accessories','smartwatch-screen-protectors','Smartwatch Screen Protectors',60,NULL),
('wearable-accessories','smartwatch-cases','Smartwatch Cases',70,NULL),
('wearable-accessories','smartwatch-accessories','Smartwatch Accessories',80,NULL);

-- Baseline guards.
DO $$
DECLARE
    v_count INTEGER;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM marketplace_product_categories
        WHERE id = 'b4dc369b-1a93-4734-b80f-46a61f75da2b'
          AND slug = 'phones-accessories'
    ) THEN
        RAISE EXCEPTION 'Phones & Accessories root ID/slug mismatch.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM marketplace_product_categories
        WHERE id = '1ad6efab-795e-430c-af1d-f857a3c43cd1'
          AND slug = 'mobile-phones'
          AND parent_id = 'b4dc369b-1a93-4734-b80f-46a61f75da2b'
    ) THEN
        RAISE EXCEPTION 'Mobile Phones baseline mismatch.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM marketplace_product_categories
        WHERE id = '841b9d63-26f8-4349-8c2e-070e5a64af4c'
          AND slug = 'wearable-technology'
    ) THEN
        RAISE EXCEPTION 'Wearable Technology baseline mismatch.';
    END IF;

    SELECT COUNT(*) INTO v_count
    FROM marketplace_product_categories
    WHERE parent_id = 'b4dc369b-1a93-4734-b80f-46a61f75da2b'
      AND slug IN (
        'mobile-phones','phone-cases','chargers-adapters',
        'power-banks','phone-cables','screen-protectors'
      );

    IF v_count <> 6 THEN
        RAISE EXCEPTION 'Expected six existing direct phone categories; found %.', v_count;
    END IF;

    SELECT COUNT(*) INTO v_count
    FROM marketplace_product_categories
    WHERE id IN (
        '045eded9-5a05-4745-ad5c-1b20cd0347a1',
        'd2c33045-f369-43c2-9939-c00ff695409c',
        '371198a6-be67-4feb-8de5-ac751e91fe3b',
        '76187153-73f6-41a9-9d78-a0e79ce758e8',
        '074cedc1-cb38-4a5b-815d-6af692ea1952',
        '2a7f2583-6806-4e7b-aeb1-b1caaed739ad',
        'c50c3cc3-abdc-4202-91ec-3fa27cb8ebdf',
        'a3ead4f5-cde9-4744-8acc-6018bc87c0e6'
    );

    IF v_count <> 8 THEN
        RAISE EXCEPTION 'One or more existing category IDs are missing.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM chimzo_0080_expected_categories e
        WHERE e.existing_id IS NOT NULL
          AND NOT EXISTS (
              SELECT 1
              FROM marketplace_product_categories c
              WHERE c.id = e.existing_id
                AND c.slug = e.slug
          )
    ) THEN
        RAISE EXCEPTION 'An existing category ID does not match its expected slug.';
    END IF;
    SELECT COUNT(*) INTO v_count
    FROM chimzo_0080_expected_categories;

    IF v_count <> 74 THEN
        RAISE EXCEPTION 'Expected 74 subcategory definitions; found %.', v_count;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM marketplace_product_categories
        WHERE slug IN (
            'phone-cases-protection',
            'chargers-cables-power',
            'earphones-headphones-speakers',
            'phone-mounts-holders-stands',
            'mobile-photography-video',
            'memory-storage-connectivity',
            'phone-parts-repair',
            'mobile-gaming-input-accessories',
            'smartwatches-wearables'
        )
    ) THEN
        RAISE EXCEPTION 'A new department slug already exists.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM chimzo_0080_expected_categories e
        JOIN marketplace_product_categories c ON c.slug = e.slug
        WHERE (e.existing_id IS NULL)
           OR (e.existing_id IS NOT NULL AND c.id <> e.existing_id)
    ) THEN
        RAISE EXCEPTION 'A target subcategory slug already exists or an existing ID does not match.';
    END IF;

    IF (
        SELECT COUNT(*) FROM marketplace_products
        WHERE category_id = '1ad6efab-795e-430c-af1d-f857a3c43cd1'
    ) <> 1 THEN
        RAISE EXCEPTION 'Mobile Phones product baseline changed.';
    END IF;

    IF (
        SELECT COUNT(*) FROM marketplace_product_attributes
        WHERE category_id = '1ad6efab-795e-430c-af1d-f857a3c43cd1'
    ) <> 14 THEN
        RAISE EXCEPTION 'Mobile Phones attribute baseline changed.';
    END IF;
END $$;

-- Rename and move the existing wearable department.
UPDATE marketplace_product_categories
SET name = 'Smartwatches & Wearable Accessories',
    slug = 'smartwatches-wearables',
    parent_id = 'b4dc369b-1a93-4734-b80f-46a61f75da2b',
    sort_order = 100,
    updated_at = NOW()
WHERE id = '841b9d63-26f8-4349-8c2e-070e5a64af4c';

-- Create the eight new departments before reparenting existing phone categories.
INSERT INTO marketplace_product_categories
    (parent_id, slug, name, enabled, sort_order)
VALUES
('b4dc369b-1a93-4734-b80f-46a61f75da2b','phone-cases-protection','Phone Cases & Protection',TRUE,20),
('b4dc369b-1a93-4734-b80f-46a61f75da2b','chargers-cables-power','Chargers, Cables & Power',TRUE,30),
('b4dc369b-1a93-4734-b80f-46a61f75da2b','earphones-headphones-speakers','Earphones, Headphones & Speakers',TRUE,40),
('b4dc369b-1a93-4734-b80f-46a61f75da2b','phone-mounts-holders-stands','Phone Mounts, Holders & Stands',TRUE,50),
('b4dc369b-1a93-4734-b80f-46a61f75da2b','mobile-photography-video','Mobile Photography & Video',TRUE,60),
('b4dc369b-1a93-4734-b80f-46a61f75da2b','memory-storage-connectivity','Memory, Storage & Connectivity',TRUE,70),
('b4dc369b-1a93-4734-b80f-46a61f75da2b','phone-parts-repair','Phone Parts & Repair',TRUE,80),
('b4dc369b-1a93-4734-b80f-46a61f75da2b','mobile-gaming-input-accessories','Mobile Gaming & Input Accessories',TRUE,90);

-- Move the five existing phone categories to their new departments.
UPDATE marketplace_product_categories c
SET parent_id = p.id,
    sort_order = e.sort_order,
    updated_at = NOW()
FROM chimzo_0080_expected_categories e
JOIN marketplace_product_categories p ON p.slug = e.parent_slug
WHERE c.id = e.existing_id
  AND c.slug = e.slug;

-- Insert only genuinely new subcategories.
INSERT INTO marketplace_product_categories
    (parent_id, slug, name, enabled, sort_order)
SELECT p.id, e.slug, e.name, TRUE, e.sort_order
FROM chimzo_0080_expected_categories e
JOIN marketplace_product_categories p ON p.slug = e.parent_slug
WHERE e.existing_id IS NULL
ORDER BY e.parent_slug, e.sort_order;

-- Final structural and relationship validation.
DO $$
DECLARE
    v_count INTEGER;
BEGIN
    SELECT COUNT(*) INTO v_count
    FROM marketplace_product_categories
    WHERE parent_id = 'b4dc369b-1a93-4734-b80f-46a61f75da2b';

    IF v_count <> 10 THEN
        RAISE EXCEPTION 'Expected 10 direct departments; found %.', v_count;
    END IF;

    SELECT COUNT(*) INTO v_count
    FROM chimzo_0080_expected_categories e
    JOIN marketplace_product_categories c ON c.slug = e.slug
    JOIN marketplace_product_categories p
      ON p.id = c.parent_id AND p.slug = e.parent_slug;

    IF v_count <> 74 THEN
        RAISE EXCEPTION 'Expected 74 correctly placed subcategories; found %.', v_count;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM marketplace_product_categories
        WHERE id = '841b9d63-26f8-4349-8c2e-070e5a64af4c'
          AND slug = 'smartwatches-wearables'
          AND parent_id = 'b4dc369b-1a93-4734-b80f-46a61f75da2b'
          AND sort_order = 100
    ) THEN
        RAISE EXCEPTION 'Wearable department validation failed.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM marketplace_product_categories
        WHERE id = 'a3ead4f5-cde9-4744-8acc-6018bc87c0e6'
          AND slug = 'wearable-accessories'
          AND parent_id = '841b9d63-26f8-4349-8c2e-070e5a64af4c'
    ) THEN
        RAISE EXCEPTION 'Existing Wearable Accessories category relationship changed.';
    END IF;

    IF (
        SELECT COUNT(*) FROM marketplace_products
        WHERE category_id = '1ad6efab-795e-430c-af1d-f857a3c43cd1'
    ) <> 1 THEN
        RAISE EXCEPTION 'Mobile Phones product count changed.';
    END IF;

    IF (
        SELECT COUNT(*) FROM marketplace_product_attributes
        WHERE category_id = '1ad6efab-795e-430c-af1d-f857a3c43cd1'
    ) <> 14 THEN
        RAISE EXCEPTION 'Mobile Phones attribute count changed.';
    END IF;

    IF EXISTS (
        SELECT 1 FROM marketplace_product_categories
        WHERE slug = 'tablets'
          AND parent_id = 'b4dc369b-1a93-4734-b80f-46a61f75da2b'
    ) THEN
        RAISE EXCEPTION 'Tablets was incorrectly moved under Phones & Accessories.';
    END IF;
END $$;

-- Summary returned when the migration is executed.
SELECT p.name AS department,
       p.slug AS department_slug,
       COUNT(c.id)::INTEGER AS direct_subcategory_count
FROM marketplace_product_categories p
LEFT JOIN marketplace_product_categories c ON c.parent_id = p.id
WHERE p.parent_id = 'b4dc369b-1a93-4734-b80f-46a61f75da2b'
GROUP BY p.id, p.name, p.slug, p.sort_order
ORDER BY p.sort_order;

SELECT COUNT(*) AS total_departments
FROM marketplace_product_categories
WHERE parent_id = 'b4dc369b-1a93-4734-b80f-46a61f75da2b';

SELECT COUNT(*) AS total_expected_subcategories
FROM chimzo_0080_expected_categories e
JOIN marketplace_product_categories c ON c.slug = e.slug;