DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM marketplace_product_categories
        WHERE id = 'ff48e91f-f340-4609-be78-7d0d4ba3972e'
          AND slug = 'electronics'
    ) THEN
        RAISE EXCEPTION 'Expected Electronics root category was not found';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM marketplace_product_categories
        WHERE id = 'b4dc369b-1a93-4734-b80f-46a61f75da2b'
          AND slug = 'phones-accessories'
    ) THEN
        RAISE EXCEPTION 'Expected Phones & Accessories category was not found';
    END IF;
END $$;

-- Rename the existing Electronics root without changing its ID or slug.
UPDATE marketplace_product_categories
SET
    name = 'Electronics & Appliances',
    updated_at = NOW()
WHERE id = 'ff48e91f-f340-4609-be78-7d0d4ba3972e'
  AND slug = 'electronics';

-- Move the existing Phones & Accessories category beneath Electronics.
-- Its ID, slug, products and existing children remain unchanged.
UPDATE marketplace_product_categories
SET
    parent_id = 'ff48e91f-f340-4609-be78-7d0d4ba3972e',
    sort_order = 60,
    updated_at = NOW()
WHERE id = 'b4dc369b-1a93-4734-b80f-46a61f75da2b'
  AND slug = 'phones-accessories';

-- Phase 1: insert new Electronics departments.
WITH category_rows(parent_slug, slug, name, sort_order) AS (
    VALUES
    ('electronics', 'cameras-photography', 'Cameras & Photography', 70),
('electronics', 'gaming-consoles', 'Gaming & Consoles', 80),
('electronics', 'wearable-technology', 'Wearable Technology', 90),
('electronics', 'major-home-appliances', 'Major Home Appliances', 100),
('electronics', 'small-kitchen-appliances', 'Small Kitchen Appliances', 110),
('electronics', 'cleaning-appliances', 'Cleaning Appliances', 120),
('electronics', 'cooling-heating-air-quality', 'Cooling, Heating & Air Quality', 130),
('electronics', 'power-solar-electrical', 'Power, Solar & Electrical', 140),
('electronics', 'smart-home-security', 'Smart Home & Security', 150),
('electronics', 'office-electronics', 'Office Electronics', 160),
('electronics', 'networking-communication', 'Networking & Communication', 170),
('electronics', 'electronics-parts-accessories', 'Electronics Parts & Accessories', 180)
),
resolved AS (
    SELECT
        parent.id AS parent_id,
        category_rows.slug,
        category_rows.name,
        category_rows.sort_order
    FROM category_rows
    JOIN marketplace_product_categories parent
      ON parent.slug = category_rows.parent_slug
)
INSERT INTO marketplace_product_categories (
    parent_id,
    slug,
    name,
    enabled,
    sort_order
)
SELECT
    parent_id,
    slug,
    name,
    TRUE,
    sort_order
FROM resolved
ON CONFLICT (slug) DO NOTHING;
-- Phase 2: insert product categories under those departments.
WITH category_rows(parent_slug, slug, name, sort_order) AS (
    VALUES
    ('cameras-photography', 'digital-cameras', 'Digital Cameras', 10),
('cameras-photography', 'camera-lenses', 'Camera Lenses', 20),
('cameras-photography', 'camera-accessories', 'Camera Accessories', 30),
('cameras-photography', 'camcorders-video-cameras', 'Camcorders & Video Cameras', 40),
('cameras-photography', 'drones', 'Drones', 50),
('gaming-consoles', 'game-consoles', 'Game Consoles', 10),
('gaming-consoles', 'gaming-controllers', 'Gaming Controllers', 20),
('gaming-consoles', 'gaming-accessories', 'Gaming Accessories', 30),
('gaming-consoles', 'virtual-reality-headsets', 'Virtual Reality Headsets', 40),
('wearable-technology', 'smartwatches', 'Smartwatches', 10),
('wearable-technology', 'fitness-trackers', 'Fitness Trackers', 20),
('wearable-technology', 'wearable-accessories', 'Wearable Accessories', 30),
('major-home-appliances', 'refrigerators', 'Refrigerators', 10),
('major-home-appliances', 'freezers', 'Freezers', 20),
('major-home-appliances', 'washing-machines', 'Washing Machines', 30),
('major-home-appliances', 'clothes-dryers', 'Clothes Dryers', 40),
('major-home-appliances', 'dishwashers', 'Dishwashers', 50),
('major-home-appliances', 'cookers-ovens', 'Cookers & Ovens', 60),
('major-home-appliances', 'water-heaters', 'Water Heaters', 70),
('small-kitchen-appliances', 'microwaves', 'Microwaves', 10),
('small-kitchen-appliances', 'air-fryers', 'Air Fryers', 20),
('small-kitchen-appliances', 'blenders-juicers', 'Blenders & Juicers', 30),
('small-kitchen-appliances', 'food-processors', 'Food Processors', 40),
('small-kitchen-appliances', 'rice-cookers', 'Rice Cookers', 50),
('small-kitchen-appliances', 'electric-kettles', 'Electric Kettles', 60),
('small-kitchen-appliances', 'toasters-sandwich-makers', 'Toasters & Sandwich Makers', 70),
('small-kitchen-appliances', 'coffee-makers', 'Coffee Makers', 80),
('small-kitchen-appliances', 'mixers', 'Mixers', 90),
('cleaning-appliances', 'vacuum-cleaners', 'Vacuum Cleaners', 10),
('cleaning-appliances', 'steam-cleaners', 'Steam Cleaners', 20),
('cleaning-appliances', 'pressure-washers', 'Pressure Washers', 30),
('cooling-heating-air-quality', 'air-conditioners', 'Air Conditioners', 10),
('cooling-heating-air-quality', 'electric-fans', 'Electric Fans', 20),
('cooling-heating-air-quality', 'air-purifiers', 'Air Purifiers', 30),
('cooling-heating-air-quality', 'dehumidifiers', 'Dehumidifiers', 40),
('cooling-heating-air-quality', 'electric-heaters', 'Electric Heaters', 50),
('power-solar-electrical', 'generators', 'Generators', 10),
('power-solar-electrical', 'inverters', 'Inverters', 20),
('power-solar-electrical', 'solar-panels', 'Solar Panels', 30),
('power-solar-electrical', 'solar-batteries', 'Solar Batteries', 40),
('power-solar-electrical', 'ups-surge-protectors', 'UPS & Surge Protectors', 50),
('power-solar-electrical', 'voltage-stabilizers', 'Voltage Stabilizers', 60),
('smart-home-security', 'smart-home-devices', 'Smart Home Devices', 10),
('smart-home-security', 'cctv-security-cameras', 'CCTV & Security Cameras', 20),
('smart-home-security', 'security-alarm-systems', 'Security Alarm Systems', 30),
('smart-home-security', 'video-doorbells', 'Video Doorbells', 40),
('smart-home-security', 'smart-lighting', 'Smart Lighting', 50),
('office-electronics', 'printers', 'Printers', 10),
('office-electronics', 'scanners', 'Scanners', 20),
('office-electronics', 'projectors', 'Projectors', 30),
('office-electronics', 'photocopiers', 'Photocopiers', 40),
('office-electronics', 'paper-shredders', 'Paper Shredders', 50),
('networking-communication', 'routers', 'Routers', 10),
('networking-communication', 'modems', 'Modems', 20),
('networking-communication', 'network-switches', 'Network Switches', 30),
('networking-communication', 'wifi-extenders', 'Wi-Fi Extenders', 40),
('electronics-parts-accessories', 'electronic-components', 'Electronic Components', 10),
('electronics-parts-accessories', 'remote-controls', 'Remote Controls', 20),
('electronics-parts-accessories', 'electronic-cables-connectors', 'Electronic Cables & Connectors', 30),
('electronics-parts-accessories', 'electronic-adapters-converters', 'Electronic Adapters & Converters', 40)
),
resolved AS (
    SELECT
        parent.id AS parent_id,
        category_rows.slug,
        category_rows.name,
        category_rows.sort_order
    FROM category_rows
    JOIN marketplace_product_categories parent
      ON parent.slug = category_rows.parent_slug
)
INSERT INTO marketplace_product_categories (
    parent_id,
    slug,
    name,
    enabled,
    sort_order
)
SELECT
    parent_id,
    slug,
    name,
    TRUE,
    sort_order
FROM resolved
ON CONFLICT (slug) DO NOTHING;
-- Fail the migration if any requested category slug already existed
-- under a different parent or with a conflicting name.
DO $$
DECLARE
    invalid_count INTEGER;
BEGIN
    WITH expected(parent_slug, slug, name) AS (
        VALUES
        ('electronics', 'cameras-photography', 'Cameras & Photography'),
        ('electronics', 'gaming-consoles', 'Gaming & Consoles'),
        ('electronics', 'wearable-technology', 'Wearable Technology'),
        ('electronics', 'major-home-appliances', 'Major Home Appliances'),
        ('electronics', 'small-kitchen-appliances', 'Small Kitchen Appliances'),
        ('electronics', 'cleaning-appliances', 'Cleaning Appliances'),
        ('electronics', 'cooling-heating-air-quality', 'Cooling, Heating & Air Quality'),
        ('electronics', 'power-solar-electrical', 'Power, Solar & Electrical'),
        ('electronics', 'smart-home-security', 'Smart Home & Security'),
        ('electronics', 'office-electronics', 'Office Electronics'),
        ('electronics', 'networking-communication', 'Networking & Communication'),
        ('electronics', 'electronics-parts-accessories', 'Electronics Parts & Accessories'),

        ('cameras-photography', 'digital-cameras', 'Digital Cameras'),
        ('cameras-photography', 'camera-lenses', 'Camera Lenses'),
        ('cameras-photography', 'camera-accessories', 'Camera Accessories'),
        ('cameras-photography', 'camcorders-video-cameras', 'Camcorders & Video Cameras'),
        ('cameras-photography', 'drones', 'Drones'),
        ('gaming-consoles', 'game-consoles', 'Game Consoles'),
        ('gaming-consoles', 'gaming-controllers', 'Gaming Controllers'),
        ('gaming-consoles', 'gaming-accessories', 'Gaming Accessories'),
        ('gaming-consoles', 'virtual-reality-headsets', 'Virtual Reality Headsets'),
        ('wearable-technology', 'smartwatches', 'Smartwatches'),
        ('wearable-technology', 'fitness-trackers', 'Fitness Trackers'),
        ('wearable-technology', 'wearable-accessories', 'Wearable Accessories'),
        ('major-home-appliances', 'refrigerators', 'Refrigerators'),
        ('major-home-appliances', 'freezers', 'Freezers'),
        ('major-home-appliances', 'washing-machines', 'Washing Machines'),
        ('major-home-appliances', 'clothes-dryers', 'Clothes Dryers'),
        ('major-home-appliances', 'dishwashers', 'Dishwashers'),
        ('major-home-appliances', 'cookers-ovens', 'Cookers & Ovens'),
        ('major-home-appliances', 'water-heaters', 'Water Heaters'),
        ('small-kitchen-appliances', 'microwaves', 'Microwaves'),
        ('small-kitchen-appliances', 'air-fryers', 'Air Fryers'),
        ('small-kitchen-appliances', 'blenders-juicers', 'Blenders & Juicers'),
        ('small-kitchen-appliances', 'food-processors', 'Food Processors'),
        ('small-kitchen-appliances', 'rice-cookers', 'Rice Cookers'),
        ('small-kitchen-appliances', 'electric-kettles', 'Electric Kettles'),
        ('small-kitchen-appliances', 'toasters-sandwich-makers', 'Toasters & Sandwich Makers'),
        ('small-kitchen-appliances', 'coffee-makers', 'Coffee Makers'),
        ('small-kitchen-appliances', 'mixers', 'Mixers'),
        ('cleaning-appliances', 'vacuum-cleaners', 'Vacuum Cleaners'),
        ('cleaning-appliances', 'steam-cleaners', 'Steam Cleaners'),
        ('cleaning-appliances', 'pressure-washers', 'Pressure Washers'),
        ('cooling-heating-air-quality', 'air-conditioners', 'Air Conditioners'),
        ('cooling-heating-air-quality', 'electric-fans', 'Electric Fans'),
        ('cooling-heating-air-quality', 'air-purifiers', 'Air Purifiers'),
        ('cooling-heating-air-quality', 'dehumidifiers', 'Dehumidifiers'),
        ('cooling-heating-air-quality', 'electric-heaters', 'Electric Heaters'),
        ('power-solar-electrical', 'generators', 'Generators'),
        ('power-solar-electrical', 'inverters', 'Inverters'),
        ('power-solar-electrical', 'solar-panels', 'Solar Panels'),
        ('power-solar-electrical', 'solar-batteries', 'Solar Batteries'),
        ('power-solar-electrical', 'ups-surge-protectors', 'UPS & Surge Protectors'),
        ('power-solar-electrical', 'voltage-stabilizers', 'Voltage Stabilizers'),
        ('smart-home-security', 'smart-home-devices', 'Smart Home Devices'),
        ('smart-home-security', 'cctv-security-cameras', 'CCTV & Security Cameras'),
        ('smart-home-security', 'security-alarm-systems', 'Security Alarm Systems'),
        ('smart-home-security', 'video-doorbells', 'Video Doorbells'),
        ('smart-home-security', 'smart-lighting', 'Smart Lighting'),
        ('office-electronics', 'printers', 'Printers'),
        ('office-electronics', 'scanners', 'Scanners'),
        ('office-electronics', 'projectors', 'Projectors'),
        ('office-electronics', 'photocopiers', 'Photocopiers'),
        ('office-electronics', 'paper-shredders', 'Paper Shredders'),
        ('networking-communication', 'routers', 'Routers'),
        ('networking-communication', 'modems', 'Modems'),
        ('networking-communication', 'network-switches', 'Network Switches'),
        ('networking-communication', 'wifi-extenders', 'Wi-Fi Extenders'),
        ('electronics-parts-accessories', 'electronic-components', 'Electronic Components'),
        ('electronics-parts-accessories', 'remote-controls', 'Remote Controls'),
        ('electronics-parts-accessories', 'electronic-cables-connectors', 'Electronic Cables & Connectors'),
        ('electronics-parts-accessories', 'electronic-adapters-converters', 'Electronic Adapters & Converters')
    )
    SELECT COUNT(*)
    INTO invalid_count
    FROM expected e
    LEFT JOIN marketplace_product_categories parent
      ON parent.slug = e.parent_slug
    LEFT JOIN marketplace_product_categories child
      ON child.slug = e.slug
    WHERE parent.id IS NULL
       OR child.id IS NULL
       OR child.parent_id IS DISTINCT FROM parent.id
       OR child.name IS DISTINCT FROM e.name;

    IF invalid_count > 0 THEN
        RAISE EXCEPTION
            'Electronics category expansion validation failed for % categories',
            invalid_count;
    END IF;
END $$;

-- Verify that the existing Phones & Accessories children remain intact.
DO $$
DECLARE
    expected_child_count INTEGER;
    actual_child_count INTEGER;
BEGIN
    SELECT COUNT(*)
    INTO expected_child_count
    FROM marketplace_product_categories
    WHERE parent_id = 'b4dc369b-1a93-4734-b80f-46a61f75da2b'
      AND slug IN (
          'mobile-phones',
          'phone-cases',
          'chargers-adapters',
          'power-banks',
          'phone-cables',
          'screen-protectors'
      );

    SELECT COUNT(*)
    INTO actual_child_count
    FROM marketplace_product_categories
    WHERE parent_id = 'b4dc369b-1a93-4734-b80f-46a61f75da2b';

    IF expected_child_count <> 6 OR actual_child_count <> 6 THEN
        RAISE EXCEPTION
            'Phones & Accessories child preservation validation failed: expected 6 known children, found % known and % total',
            expected_child_count,
            actual_child_count;
    END IF;
END $$;
