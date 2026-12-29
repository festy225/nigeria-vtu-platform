-- CHIMZO Home & Living category expansion.
-- Migration: 0075
--
-- Preserves existing category IDs, slugs, product assignments,
-- seller data, variants and product attribute assignments.
-- This migration only adds category rows.
--
-- Home & Living includes indoor home products, bathroom products,
-- household cleaning tools, home improvement, textiles, decor,
-- kitchenware and outdoor furniture.
--
-- Electrical appliances remain under Electronics & Appliances.
-- Gardening, landscaping and outdoor equipment are reserved for
-- a separate future Garden & Outdoors department.

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM marketplace_product_categories
        WHERE id = 'a7206372-e66f-482f-8918-f531d6c428c4'
          AND slug = 'home-living'
          AND parent_id IS NULL
    ) THEN
        RAISE EXCEPTION 'Expected Home & Living root category was not found.';
    END IF;

    IF (
        SELECT COUNT(*)
        FROM marketplace_product_categories
        WHERE parent_id = 'a7206372-e66f-482f-8918-f531d6c428c4'
          AND slug IN ('furniture','kitchenware','home-decor','bedding','lighting','storage')
    ) <> 6 THEN
        RAISE EXCEPTION 'Existing Home & Living departments are missing or have moved.';
    END IF;
END $$;

CREATE TEMP TABLE chimzo_home_living_expected (
    parent_slug varchar(255) NOT NULL,
    slug varchar(255) PRIMARY KEY,
    name varchar(255) NOT NULL,
    sort_order integer NOT NULL,
    depth integer NOT NULL
) ON COMMIT DROP;

INSERT INTO chimzo_home_living_expected
    (parent_slug, slug, name, sort_order, depth)
VALUES
-- New departments
('home-living','bath-bathroom-accessories','Bath & Bathroom Accessories',70,1),
('home-living','curtains-window-treatments','Curtains & Window Treatments',80,1),
('home-living','laundry-cleaning-supplies','Laundry & Cleaning Supplies',90,1),
('home-living','home-improvement-fixtures','Home Improvement & Fixtures',100,1),
('home-living','home-textiles-soft-furnishings','Home Textiles & Soft Furnishings',110,1),
('home-living','party-seasonal-home-supplies','Party & Seasonal Home Supplies',120,1),

-- Furniture
('furniture','living-room-furniture','Living Room Furniture',10,2),
('furniture','bedroom-furniture','Bedroom Furniture',20,2),
('furniture','dining-room-furniture','Dining Room Furniture',30,2),
('furniture','home-office-furniture','Home Office Furniture',40,2),
('furniture','childrens-furniture','Children''s Furniture',50,2),
('furniture','hallway-entryway-furniture','Hallway & Entryway Furniture',60,2),
('furniture','outdoor-furniture','Outdoor Furniture',70,2),
('furniture','shelving-display-furniture','Shelving & Display Furniture',80,2),

-- Kitchenware
('kitchenware','cookware','Cookware',10,2),
('kitchenware','bakeware','Bakeware',20,2),
('kitchenware','kitchen-utensils','Kitchen Utensils',30,2),
('kitchenware','knives-cutting-boards','Knives & Cutting Boards',40,2),
('kitchenware','dinnerware','Dinnerware',50,2),
('kitchenware','drinkware','Drinkware',60,2),
('kitchenware','cutlery-flatware','Cutlery & Flatware',70,2),
('kitchenware','serveware','Serveware',80,2),
('kitchenware','food-storage','Food Storage',90,2),
('kitchenware','kitchen-organizers','Kitchen Organizers',100,2),
('kitchenware','kitchen-sinks-accessories','Kitchen Sinks & Accessories',110,2),

-- Home decor
('home-decor','wall-art-paintings','Wall Art & Paintings',10,2),
('home-decor','mirrors','Mirrors',20,2),
('home-decor','clocks','Clocks',30,2),
('home-decor','vases-decorative-accessories','Vases & Decorative Accessories',40,2),
('home-decor','artificial-plants-flowers','Artificial Plants & Flowers',50,2),
('home-decor','indoor-planters','Indoor Planters',60,2),
('home-decor','candles-candle-holders','Candles & Candle Holders',70,2),
('home-decor','home-fragrance-diffusers','Home Fragrance & Diffusers',80,2),
('home-decor','sculptures-figurines','Sculptures & Figurines',90,2),
('home-decor','area-rugs-runners','Area Rugs & Runners',100,2),
('home-decor','door-mats','Door Mats',110,2),
('home-decor','decorative-cushions','Decorative Cushions',120,2),
('home-decor','seasonal-holiday-decorations','Seasonal & Holiday Decorations',130,2),
('home-decor','wallpaper-wall-stickers','Wallpaper & Wall Stickers',140,2),

-- Bedding
('bedding','bedsheets-pillowcases','Bedsheets & Pillowcases',10,2),
('bedding','duvets-comforters','Duvets & Comforters',20,2),
('bedding','bedding-sets','Bedding Sets',30,2),
('bedding','pillows-pillow-protectors','Pillows & Pillow Protectors',40,2),
('bedding','blankets-throws','Blankets & Throws',50,2),
('bedding','mattress-protectors-toppers','Mattress Protectors & Toppers',60,2),
('bedding','bed-skirts-bedspreads','Bed Skirts & Bedspreads',70,2),
('bedding','mosquito-nets','Mosquito Nets',80,2),
('bedding','bed-canopies','Bed Canopies',90,2),

-- Lighting
('lighting','chandeliers','Chandeliers',10,2),
('lighting','pendant-lights','Pendant Lights',20,2),
('lighting','ceiling-lights','Ceiling Lights',30,2),
('lighting','wall-lights','Wall Lights',40,2),
('lighting','table-lamps','Table Lamps',50,2),
('lighting','floor-lamps','Floor Lamps',60,2),
('lighting','decorative-lighting','Decorative Lighting',70,2),
('lighting','lamp-shades','Lamp Shades',80,2),
('lighting','light-fixtures-fittings','Light Fixtures & Fittings',90,2),
('lighting','lighting-accessories','Lighting Accessories',100,2),

-- Storage
('storage','storage-boxes-containers','Storage Boxes & Containers',10,2),
('storage','baskets-hampers','Baskets & Hampers',20,2),
('storage','wardrobe-closet-organizers','Wardrobe & Closet Organizers',30,2),
('storage','shoe-racks-organizers','Shoe Racks & Organizers',40,2),
('storage','shelves-storage-racks','Shelves & Storage Racks',50,2),
('storage','drawer-organizers','Drawer Organizers',60,2),
('storage','kitchen-storage','Kitchen Storage',70,2),
('storage','bathroom-storage','Bathroom Storage',80,2),
('storage','laundry-storage','Laundry Storage',90,2),
('storage','waste-bins-recycling-bins','Waste Bins & Recycling Bins',100,2),
('storage','hangers-hooks','Hangers & Hooks',110,2),
('storage','utility-carts','Utility Carts',120,2),
('storage','garage-storage','Garage Storage',130,2),

-- Bath & Bathroom Accessories
('bath-bathroom-accessories','bath-towels-face-towels','Bath Towels & Face Towels',10,2),
('bath-bathroom-accessories','bath-mats-rugs','Bath Mats & Rugs',20,2),
('bath-bathroom-accessories','bathrobes','Bathrobes',30,2),
('bath-bathroom-accessories','shower-curtains-accessories','Shower Curtains & Accessories',40,2),
('bath-bathroom-accessories','soap-dispensers-dishes','Soap Dispensers & Soap Dishes',50,2),
('bath-bathroom-accessories','toothbrush-holders-bathroom-sets','Toothbrush Holders & Bathroom Sets',60,2),
('bath-bathroom-accessories','bathroom-shelves-racks','Bathroom Shelves & Racks',70,2),
('bath-bathroom-accessories','bathroom-mirrors-cabinets','Bathroom Mirrors & Cabinets',80,2),
('bath-bathroom-accessories','toilet-accessories','Toilet Accessories',90,2),
('bath-bathroom-accessories','bathroom-organizers','Bathroom Organizers',100,2),
('bath-bathroom-accessories','bathroom-fixtures-fittings','Bathroom Fixtures & Fittings',110,2),

-- Curtains & Window Treatments
('curtains-window-treatments','curtains-drapes','Curtains & Drapes',10,2),
('curtains-window-treatments','window-blinds','Window Blinds',20,2),
('curtains-window-treatments','roller-blinds','Roller Blinds',30,2),
('curtains-window-treatments','curtain-rods-rails','Curtain Rods & Rails',40,2),
('curtains-window-treatments','curtain-rings-hooks','Curtain Rings & Hooks',50,2),
('curtains-window-treatments','curtain-tiebacks','Curtain Tiebacks',60,2),
('curtains-window-treatments','window-screens-films','Window Screens & Films',70,2),
('curtains-window-treatments','curtain-accessories','Curtain Accessories',80,2),

-- Laundry & Cleaning Supplies (manual tools only)
('laundry-cleaning-supplies','mops-buckets','Mops & Buckets',10,2),
('laundry-cleaning-supplies','brooms-dustpans','Brooms & Dustpans',20,2),
('laundry-cleaning-supplies','cleaning-brushes-scrubbers','Cleaning Brushes & Scrubbers',30,2),
('laundry-cleaning-supplies','cleaning-cloths-sponges','Cleaning Cloths & Sponges',40,2),
('laundry-cleaning-supplies','squeegees-wipers','Squeegees & Wipers',50,2),
('laundry-cleaning-supplies','laundry-baskets','Laundry Baskets',60,2),
('laundry-cleaning-supplies','drying-racks-clothes-lines','Drying Racks & Clothes Lines',70,2),
('laundry-cleaning-supplies','clothes-pegs-accessories','Clothes Pegs & Accessories',80,2),
('laundry-cleaning-supplies','ironing-boards-covers','Ironing Boards & Covers',90,2),
('laundry-cleaning-supplies','manual-cleaning-accessories','Manual Cleaning Accessories',100,2),

-- Home Improvement & Fixtures
('home-improvement-fixtures','hand-tools-home-repair','Hand Tools & Home Repair Accessories',10,2),
('home-improvement-fixtures','nails-screws-fasteners','Nails, Screws & Fasteners',20,2),
('home-improvement-fixtures','door-handles-locks-hinges','Door Handles, Locks & Hinges',30,2),
('home-improvement-fixtures','plumbing-fixtures-accessories','Plumbing Fixtures & Accessories',40,2),
('home-improvement-fixtures','taps-faucets','Taps & Faucets',50,2),
('home-improvement-fixtures','sealants-adhesives-tapes','Sealants, Adhesives & Tapes',60,2),
('home-improvement-fixtures','paint-accessories-tools','Paint Accessories & Painting Tools',70,2),
('home-improvement-fixtures','wall-panels-decorative-finishes','Wall Panels & Decorative Finishes',80,2),
('home-improvement-fixtures','shelving-hardware','Shelving Hardware',90,2),
('home-improvement-fixtures','home-safety-accessories','Home Safety Accessories',100,2),

-- Home Textiles & Soft Furnishings
('home-textiles-soft-furnishings','cushion-covers-inserts','Cushion Covers & Inserts',10,2),
('home-textiles-soft-furnishings','sofa-covers-slipcovers','Sofa Covers & Slipcovers',20,2),
('home-textiles-soft-furnishings','tablecloths','Tablecloths',30,2),
('home-textiles-soft-furnishings','table-runners-placemats','Table Runners & Placemats',40,2),
('home-textiles-soft-furnishings','napkins-table-linen','Napkins & Table Linen',50,2),
('home-textiles-soft-furnishings','kitchen-towels-dish-cloths','Kitchen Towels & Dish Cloths',60,2),
('home-textiles-soft-furnishings','upholstery-fabrics','Upholstery Fabrics',70,2),
('home-textiles-soft-furnishings','decorative-throws','Decorative Throws',80,2),

-- Party & Seasonal Home Supplies
('party-seasonal-home-supplies','party-decorations','Party Decorations',10,2),
('party-seasonal-home-supplies','balloons-banners','Balloons & Banners',20,2),
('party-seasonal-home-supplies','party-tableware','Party Tableware',30,2),
('party-seasonal-home-supplies','gift-wrapping-gift-bags','Gift Wrapping & Gift Bags',40,2),
('party-seasonal-home-supplies','christmas-decorations','Christmas Decorations',50,2),
('party-seasonal-home-supplies','seasonal-home-decorations','Seasonal Home Decorations',60,2),
('party-seasonal-home-supplies','event-table-decorations','Event Table Decorations',70,2);

-- Insert the six new departments first.
INSERT INTO marketplace_product_categories
    (parent_id, slug, name, enabled, sort_order)
SELECT
    parent.id,
    expected.slug,
    expected.name,
    TRUE,
    expected.sort_order
FROM chimzo_home_living_expected expected
JOIN marketplace_product_categories parent
  ON parent.slug = expected.parent_slug
WHERE expected.depth = 1
ON CONFLICT (slug) DO NOTHING;

-- Insert all new leaf categories beneath their departments.
INSERT INTO marketplace_product_categories
    (parent_id, slug, name, enabled, sort_order)
SELECT
    parent.id,
    expected.slug,
    expected.name,
    TRUE,
    expected.sort_order
FROM chimzo_home_living_expected expected
JOIN marketplace_product_categories parent
  ON parent.slug = expected.parent_slug
WHERE expected.depth = 2
ON CONFLICT (slug) DO NOTHING;

-- Validate every requested category has the exact expected parent and name.
DO $$
DECLARE
    invalid_count integer;
    missing_count integer;
BEGIN
    SELECT COUNT(*)
    INTO missing_count
    FROM chimzo_home_living_expected expected
    LEFT JOIN marketplace_product_categories parent
      ON parent.slug = expected.parent_slug
    LEFT JOIN marketplace_product_categories child
      ON child.slug = expected.slug
    WHERE parent.id IS NULL OR child.id IS NULL;

    IF missing_count > 0 THEN
        RAISE EXCEPTION 'Home & Living expansion has % missing category or parent rows.', missing_count;
    END IF;

    SELECT COUNT(*)
    INTO invalid_count
    FROM chimzo_home_living_expected expected
    JOIN marketplace_product_categories parent
      ON parent.slug = expected.parent_slug
    JOIN marketplace_product_categories child
      ON child.slug = expected.slug
    WHERE child.parent_id IS DISTINCT FROM parent.id
       OR child.name IS DISTINCT FROM expected.name
       OR child.enabled IS DISTINCT FROM TRUE;

    IF invalid_count > 0 THEN
        RAISE EXCEPTION 'Home & Living expansion has % conflicting category rows.', invalid_count;
    END IF;

    IF (
        SELECT COUNT(*)
        FROM marketplace_product_categories
        WHERE parent_id = 'a7206372-e66f-482f-8918-f531d6c428c4'
          AND slug IN (
              'furniture','kitchenware','home-decor','bedding','lighting','storage',
              'bath-bathroom-accessories','curtains-window-treatments',
              'laundry-cleaning-supplies','home-improvement-fixtures',
              'home-textiles-soft-furnishings','party-seasonal-home-supplies'
          )
    ) <> 12 THEN
        RAISE EXCEPTION 'Home & Living department count validation failed.';
    END IF;
END $$;