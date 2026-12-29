-- CHIMZO Smart Home & Security category expansion.
-- Migration 0078. Adds 35 categories.
-- Existing category IDs and product assignments are preserved.

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM marketplace_product_categories
        WHERE id = 'f56305fb-dbef-475f-92c8-231b76f47c5e'
          AND slug = 'smart-home-security'
          AND parent_id IS NOT NULL
    ) THEN
        RAISE EXCEPTION 'Expected Smart Home & Security root not found.';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM marketplace_product_categories
        WHERE id = '9f9234ae-1e7d-4897-a185-d0149b7ee9a6'
          AND slug = 'smart-home-devices'
          AND parent_id = 'f56305fb-dbef-475f-92c8-231b76f47c5e'
    ) OR NOT EXISTS (
        SELECT 1 FROM marketplace_product_categories
        WHERE id = '75596c0a-8117-4ebf-a12f-d385ea1d9e3f'
          AND slug = 'cctv-security-cameras'
          AND parent_id = 'f56305fb-dbef-475f-92c8-231b76f47c5e'
    ) OR NOT EXISTS (
        SELECT 1 FROM marketplace_product_categories
        WHERE id = '08e9f6a6-c4b9-4a9b-bc73-15c4fb577a1c'
          AND slug = 'security-alarm-systems'
          AND parent_id = 'f56305fb-dbef-475f-92c8-231b76f47c5e'
    ) OR NOT EXISTS (
        SELECT 1 FROM marketplace_product_categories
        WHERE id = '13adfec2-b7ca-4e8a-b84a-6b9442ddbae0'
          AND slug = 'video-doorbells'
          AND parent_id = 'f56305fb-dbef-475f-92c8-231b76f47c5e'
    ) OR NOT EXISTS (
        SELECT 1 FROM marketplace_product_categories
        WHERE id = '23e28cd4-5ae8-4de7-973b-89ef21e136ad'
          AND slug = 'smart-lighting'
          AND parent_id = 'f56305fb-dbef-475f-92c8-231b76f47c5e'
    ) THEN
        RAISE EXCEPTION 'An existing Smart Home department is missing or moved.';
    END IF;
END $$;

CREATE TEMP TABLE chimzo_smart_home_expected (
    parent_slug varchar(255) NOT NULL,
    slug varchar(255) PRIMARY KEY,
    name varchar(255) NOT NULL,
    sort_order integer NOT NULL,
    depth integer NOT NULL
);

INSERT INTO chimzo_smart_home_expected
    (parent_slug, slug, name, sort_order, depth)
VALUES
('cctv-security-cameras','indoor-security-cameras','Indoor Security Cameras',10,2),
('cctv-security-cameras','outdoor-security-cameras','Outdoor Security Cameras',20,2),
('cctv-security-cameras','cctv-camera-systems-kits','CCTV Camera Systems & Kits',30,2),
('cctv-security-cameras','dvr-nvr-recorders','DVR & NVR Recorders',40,2),
('cctv-security-cameras','cctv-monitors','CCTV Monitors',50,2),
('cctv-security-cameras','cctv-accessories-cables','CCTV Accessories & Cables',60,2),

('security-alarm-systems','intruder-alarm-systems','Intruder Alarm Systems',10,2),
('security-alarm-systems','fire-alarm-systems','Fire Alarm Systems',20,2),
('security-alarm-systems','motion-detectors','Motion Detectors',30,2),
('security-alarm-systems','door-window-sensors','Door & Window Sensors',40,2),
('security-alarm-systems','glass-break-sensors','Glass Break Sensors',50,2),
('security-alarm-systems','alarm-control-panels','Alarm Control Panels',60,2),
('security-alarm-systems','sirens-alarm-accessories','Sirens & Alarm Accessories',70,2),

('smart-home-devices','smart-plugs-power-sockets','Smart Plugs & Power Sockets',10,2),
('smart-home-devices','smart-switches','Smart Switches',20,2),
('smart-home-devices','smart-hubs-controllers','Smart Hubs & Controllers',30,2),
('smart-home-devices','smart-locks','Smart Locks',40,2),
('smart-home-devices','smart-sensors','Smart Sensors',50,2),
('smart-home-devices','smart-thermostats','Smart Thermostats',60,2),
('smart-home-devices','smart-home-automation-kits','Smart Home Automation Kits',70,2),
('smart-home-devices','smart-home-accessories','Smart Home Accessories',80,2),

('smart-lighting','smart-led-bulbs','Smart LED Bulbs',10,2),
('smart-lighting','smart-led-light-strips','Smart LED Light Strips',20,2),
('smart-lighting','smart-ceiling-lights','Smart Ceiling Lights',30,2),
('smart-lighting','smart-outdoor-lighting','Smart Outdoor Lighting',40,2),
('smart-lighting','smart-lighting-controllers','Smart Lighting Controllers',50,2),
('smart-lighting','smart-lighting-accessories','Smart Lighting Accessories',60,2),

('video-doorbells','video-doorbell-chimes','Video Doorbell Chimes',10,2),
('video-doorbells','video-doorbell-accessories','Video Doorbell Accessories',20,2),

('smart-home-security','access-control-systems','Access Control Systems',60,1),

('access-control-systems','biometric-access-control','Biometric Access Control',10,2),
('access-control-systems','rfid-card-access-systems','RFID & Card Access Systems',20,2),
('access-control-systems','keypad-access-control','Keypad Access Control',30,2),
('access-control-systems','access-control-panels','Access Control Panels',40,2),
('access-control-systems','electronic-access-control-accessories','Electronic Access Control Accessories',50,2);

-- Insert Access Control Systems department first.
INSERT INTO marketplace_product_categories
    (parent_id, slug, name, enabled, sort_order)
SELECT parent.id, expected.slug, expected.name, TRUE, expected.sort_order
FROM chimzo_smart_home_expected expected
JOIN marketplace_product_categories parent
    ON parent.slug = expected.parent_slug
WHERE expected.depth = 1
ON CONFLICT (slug) DO NOTHING;

-- Insert all leaf categories.
INSERT INTO marketplace_product_categories
    (parent_id, slug, name, enabled, sort_order)
SELECT parent.id, expected.slug, expected.name, TRUE, expected.sort_order
FROM chimzo_smart_home_expected expected
JOIN marketplace_product_categories parent
    ON parent.slug = expected.parent_slug
WHERE expected.depth = 2
ON CONFLICT (slug) DO NOTHING;

-- Validate every expected category.
DO $$
DECLARE
    missing_count integer;
    invalid_count integer;
    total_count integer;
BEGIN
    SELECT COUNT(*) INTO missing_count
    FROM chimzo_smart_home_expected expected
    LEFT JOIN marketplace_product_categories parent
        ON parent.slug = expected.parent_slug
    LEFT JOIN marketplace_product_categories child
        ON child.slug = expected.slug
    WHERE parent.id IS NULL OR child.id IS NULL;

    IF missing_count <> 0 THEN
        RAISE EXCEPTION 'Missing categories or parents: %.', missing_count;
    END IF;

    SELECT COUNT(*) INTO invalid_count
    FROM chimzo_smart_home_expected expected
    JOIN marketplace_product_categories parent
        ON parent.slug = expected.parent_slug
    JOIN marketplace_product_categories child
        ON child.slug = expected.slug
    WHERE child.parent_id IS DISTINCT FROM parent.id
       OR child.name IS DISTINCT FROM expected.name
       OR child.enabled IS DISTINCT FROM TRUE
       OR child.sort_order IS DISTINCT FROM expected.sort_order;

    IF invalid_count <> 0 THEN
        RAISE EXCEPTION 'Conflicting category rows: %.', invalid_count;
    END IF;

    SELECT COUNT(*) INTO total_count
    FROM marketplace_product_categories
    WHERE slug IN (SELECT slug FROM chimzo_smart_home_expected);

    IF total_count <> 35 THEN
        RAISE EXCEPTION 'Expected 35 categories, found %.', total_count;
    END IF;
END $$;

DROP TABLE chimzo_smart_home_expected;