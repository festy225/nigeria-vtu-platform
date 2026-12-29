-- CHIMZO Fashion category expansion.
-- Migration: 0076
--
-- Preserves all existing Fashion category IDs, slugs,
-- product assignments, seller data, variants and attributes.
-- Adds eight new departments and category-specific leaf rows.
--
-- Casual Wear and Formal Wear remain unchanged as legacy
-- categories. Product reclassification is deliberately excluded.

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM marketplace_product_categories
        WHERE id = '13293f20-59d2-49da-b4ca-bfc49847b465'
          AND slug = 'fashion'
          AND parent_id IS NULL
    ) THEN
        RAISE EXCEPTION 'Expected Fashion root category was not found.';
    END IF;

    IF (
        SELECT COUNT(*)
        FROM marketplace_product_categories
        WHERE parent_id = '13293f20-59d2-49da-b4ca-bfc49847b465'
          AND slug IN (
            'mens-clothing','womens-clothing','childrens-clothing',
            'traditional-wear','casual-wear','formal-wear'
          )
    ) <> 6 THEN
        RAISE EXCEPTION 'Expected existing Fashion categories are missing or moved.';
    END IF;
END $$;

CREATE TEMP TABLE chimzo_fashion_expected (
    parent_slug varchar(255) NOT NULL,
    slug varchar(255) PRIMARY KEY,
    name varchar(255) NOT NULL,
    sort_order integer NOT NULL,
    depth integer NOT NULL
) ON COMMIT DROP;

INSERT INTO chimzo_fashion_expected
(parent_slug, slug, name, sort_order, depth)
VALUES
-- Eight new departments
('fashion','footwear','Footwear',50,1),
('fashion','bags-luggage','Bags & Luggage',60,1),
('fashion','jewellery','Jewellery',70,1),
('fashion','watches','Watches',80,1),
('fashion','sunglasses-eyewear','Sunglasses & Eyewear',90,1),
('fashion','fashion-accessories','Fashion Accessories',100,1),
('fashion','sportswear-activewear','Sportswear & Activewear',110,1),
('fashion','fabrics-sewing-materials','Fabrics & Sewing Materials',120,1),

-- Men's Clothing
('mens-clothing','mens-tshirts-polos','T-Shirts & Polos',10,2),
('mens-clothing','mens-shirts','Shirts',20,2),
('mens-clothing','mens-trousers','Trousers',30,2),
('mens-clothing','mens-jeans','Jeans',40,2),
('mens-clothing','mens-shorts','Shorts',50,2),
('mens-clothing','mens-suits-blazers','Suits & Blazers',60,2),
('mens-clothing','mens-native-wear','Native Wear',70,2),
('mens-clothing','mens-agbada-senator','Agbada & Senator Wear',80,2),
('mens-clothing','mens-kaftans-tunics','Kaftans & Tunics',90,2),
('mens-clothing','mens-hoodies-sweatshirts','Hoodies & Sweatshirts',100,2),
('mens-clothing','mens-jackets-coats','Jackets & Coats',110,2),
('mens-clothing','mens-joggers-tracksuits','Joggers & Tracksuits',120,2),
('mens-clothing','mens-underwear-singlets','Underwear & Singlets',130,2),
('mens-clothing','mens-sleepwear','Sleepwear & Loungewear',140,2),
('mens-clothing','mens-swimwear','Swimwear',150,2),
('mens-clothing','mens-workwear','Men''s Workwear',160,2),

-- Women's Clothing
('womens-clothing','womens-dresses','Dresses',10,2),
('womens-clothing','womens-tops-blouses','Tops & Blouses',20,2),
('womens-clothing','womens-tshirts','T-Shirts',30,2),
('womens-clothing','womens-shirts','Shirts',40,2),
('womens-clothing','womens-skirts','Skirts',50,2),
('womens-clothing','womens-trousers','Trousers',60,2),
('womens-clothing','womens-jeans','Jeans',70,2),
('womens-clothing','womens-shorts','Shorts',80,2),
('womens-clothing','womens-jumpsuits-playsuits','Jumpsuits & Playsuits',90,2),
('womens-clothing','womens-two-piece-sets','Two-Piece Sets & Co-ords',100,2),
('womens-clothing','womens-suits-blazers','Suits & Blazers',110,2),
('womens-clothing','womens-jackets-coats','Jackets & Coats',120,2),
('womens-clothing','womens-hoodies-sweatshirts','Hoodies & Sweatshirts',130,2),
('womens-clothing','womens-leggings','Leggings',140,2),
('womens-clothing','womens-lingerie-bras','Lingerie & Bras',150,2),
('womens-clothing','womens-underwear','Women''s Underwear',160,2),
('womens-clothing','womens-sleepwear','Sleepwear & Nightwear',170,2),
('womens-clothing','womens-maternity','Maternity Clothing',180,2),
('womens-clothing','womens-swimwear','Swimwear & Beachwear',190,2),
('womens-clothing','womens-workwear','Women''s Workwear',200,2),
('womens-clothing','womens-plus-size','Plus-Size Clothing',210,2),

-- Children's Clothing
('childrens-clothing','boys-clothing','Boys'' Clothing',20,2),
('childrens-clothing','girls-clothing','Girls'' Clothing',30,2),
('childrens-clothing','kids-tshirts-tops','Children''s T-Shirts & Tops',40,2),
('childrens-clothing','kids-shirts-blouses','Shirts & Blouses',50,2),
('childrens-clothing','kids-trousers-jeans','Trousers & Jeans',60,2),
('childrens-clothing','kids-shorts-skirts','Shorts & Skirts',70,2),
('childrens-clothing','kids-dresses','Dresses',80,2),
('childrens-clothing','school-uniforms','School Uniforms',90,2),
('childrens-clothing','kids-native-wear','Children''s Native Wear',100,2),
('childrens-clothing','kids-underwear','Children''s Underwear',110,2),
('childrens-clothing','kids-sleepwear','Sleepwear',120,2),
('childrens-clothing','kids-sportswear','Children''s Sportswear',130,2),
('childrens-clothing','baby-bodysuits-rompers','Baby Bodysuits & Rompers',140,2),
('childrens-clothing','kids-jackets-coats','Children''s Jackets & Coats',150,2),

-- Traditional & Cultural Wear
('traditional-wear','mens-traditional-clothing','Men''s Traditional Clothing',10,2),
('traditional-wear','womens-traditional-clothing','Women''s Traditional Clothing',20,2),
('traditional-wear','childrens-traditional-clothing','Children''s Traditional Clothing',30,2),
('traditional-wear','traditional-agbada-senator','Agbada & Senator Sets',40,2),
('traditional-wear','ankara-clothing','Ankara Clothing',50,2),
('traditional-wear','aso-oke-clothing','Aso-Oke Clothing',60,2),
('traditional-wear','kaftans-boubous','Kaftans & Boubous',70,2),
('traditional-wear','traditional-blouses-wrappers','Traditional Blouses & Wrappers',80,2),
('traditional-wear','gele-headwear','Traditional Headwear & Gele',90,2),
('traditional-wear','traditional-accessories','Traditional Accessories',100,2),
('traditional-wear','cultural-ceremonial-outfits','Cultural & Ceremonial Outfits',110,2),

-- Footwear
('footwear','mens-sneakers','Men''s Sneakers',10,2),
('footwear','womens-sneakers','Women''s Sneakers',20,2),
('footwear','kids-sneakers','Children''s Sneakers',30,2),
('footwear','mens-formal-shoes','Men''s Formal Shoes',40,2),
('footwear','womens-heels','Women''s Heels',50,2),
('footwear','womens-flats','Women''s Flats',60,2),
('footwear','sandals','Sandals',70,2),
('footwear','slippers-slides','Slippers & Slides',80,2),
('footwear','boots','Boots',90,2),
('footwear','loafers','Loafers',100,2),
('footwear','oxford-brogue-shoes','Oxford & Brogue Shoes',110,2),
('footwear','sports-running-shoes','Sports & Running Shoes',120,2),
('footwear','school-shoes','School Shoes',130,2),
('footwear','safety-work-shoes','Safety & Work Shoes',140,2),
('footwear','baby-toddler-shoes','Baby & Toddler Shoes',150,2),

-- Bags & Luggage
('bags-luggage','handbags','Handbags',10,2),
('bags-luggage','mens-bags','Men''s Bags',20,2),
('bags-luggage','backpacks','Backpacks',30,2),
('bags-luggage','school-bags','School Bags',40,2),
('bags-luggage','laptop-bags','Laptop Bags',50,2),
('bags-luggage','crossbody-shoulder-bags','Crossbody & Shoulder Bags',60,2),
('bags-luggage','tote-bags','Tote Bags',70,2),
('bags-luggage','clutches-evening-bags','Clutches & Evening Bags',80,2),
('bags-luggage','wallets-card-holders','Wallets & Card Holders',90,2),
('bags-luggage','travel-bags','Travel Bags',100,2),
('bags-luggage','suitcases','Suitcases',110,2),
('bags-luggage','duffel-gym-bags','Duffel & Gym Bags',120,2),
('bags-luggage','briefcases','Briefcases',130,2),
('bags-luggage','childrens-bags','Children''s Bags',140,2),
('bags-luggage','luggage-accessories','Luggage Accessories',150,2),

-- Jewellery
('jewellery','earrings','Earrings',10,2),
('jewellery','necklaces','Necklaces',20,2),
('jewellery','bracelets','Bracelets',30,2),
('jewellery','rings','Rings',40,2),
('jewellery','anklets','Anklets',50,2),
('jewellery','brooches-pins','Brooches & Pins',60,2),
('jewellery','jewellery-sets','Jewellery Sets',70,2),
('jewellery','charms-pendants','Charms & Pendants',80,2),
('jewellery','body-jewellery','Body Jewellery',90,2),
('jewellery','mens-jewellery','Men''s Jewellery',100,2),

-- Watches
('watches','mens-watches','Men''s Watches',10,2),
('watches','womens-watches','Women''s Watches',20,2),
('watches','unisex-watches','Unisex Watches',30,2),
('watches','kids-watches','Children''s Watches',40,2),
('watches','smart-fashion-watches','Smart Fashion Watches',50,2),
('watches','watch-straps-bands','Watch Straps & Bands',60,2),
('watches','watch-accessories','Watch Accessories',70,2),

-- Sunglasses & Eyewear
('sunglasses-eyewear','mens-sunglasses','Men''s Sunglasses',10,2),
('sunglasses-eyewear','womens-sunglasses','Women''s Sunglasses',20,2),
('sunglasses-eyewear','unisex-sunglasses','Unisex Sunglasses',30,2),
('sunglasses-eyewear','kids-sunglasses','Children''s Sunglasses',40,2),
('sunglasses-eyewear','prescription-frames','Prescription Frames',50,2),
('sunglasses-eyewear','fashion-eyeglasses','Fashion Eyeglasses',60,2),
('sunglasses-eyewear','eyewear-accessories','Eyewear Accessories',70,2),

-- Fashion Accessories
('fashion-accessories','belts','Belts',10,2),
('fashion-accessories','ties-bow-ties','Ties & Bow Ties',20,2),
('fashion-accessories','hats-caps','Hats & Caps',30,2),
('fashion-accessories','headwear-headbands','Headwear & Headbands',40,2),
('fashion-accessories','scarves-shawls','Scarves & Shawls',50,2),
('fashion-accessories','socks-stockings','Socks & Stockings',60,2),
('fashion-accessories','gloves','Gloves',70,2),
('fashion-accessories','hair-accessories','Hair Accessories',80,2),
('fashion-accessories','cufflinks','Cufflinks',90,2),
('fashion-accessories','suspenders','Suspenders',100,2),
('fashion-accessories','fashion-accessory-sets','Fashion Accessories Sets',110,2),

-- Sportswear & Activewear
('sportswear-activewear','mens-sportswear','Men''s Sportswear',10,2),
('sportswear-activewear','womens-sportswear','Women''s Sportswear',20,2),
('sportswear-activewear','kids-sportswear-activewear','Children''s Sportswear',30,2),
('sportswear-activewear','jerseys-teamwear','Jerseys & Team Wear',40,2),
('sportswear-activewear','gym-fitness-clothing','Gym & Fitness Clothing',50,2),
('sportswear-activewear','yoga-training-wear','Yoga & Training Wear',60,2),
('sportswear-activewear','running-clothing','Running Clothing',70,2),
('sportswear-activewear','cycling-clothing','Cycling Clothing',80,2),
('sportswear-activewear','sports-bras','Sports Bras',90,2),
('sportswear-activewear','compression-clothing','Compression Clothing',100,2),
('sportswear-activewear','sportswear-sets','Sportswear Sets',110,2),

-- Fabrics & Sewing Materials
('fabrics-sewing-materials','ankara-fabrics','Ankara Fabrics',10,2),
('fabrics-sewing-materials','aso-oke-fabrics','Aso-Oke Fabrics',20,2),
('fabrics-sewing-materials','lace-fabrics','Lace Fabrics',30,2),
('fabrics-sewing-materials','adire-tie-dye-fabrics','Adire & Tie-Dye Fabrics',40,2),
('fabrics-sewing-materials','plain-patterned-fabrics','Plain & Patterned Fabrics',50,2),
('fabrics-sewing-materials','suiting-fabrics','Suiting Fabrics',60,2),
('fabrics-sewing-materials','cotton-fabrics','Cotton Fabrics',70,2),
('fabrics-sewing-materials','denim-fabrics','Denim Fabrics',80,2),
('fabrics-sewing-materials','chiffon-silk-fabrics','Chiffon & Silk Fabrics',90,2),
('fabrics-sewing-materials','upholstery-costume-fabrics','Upholstery & Costume Fabrics',100,2),
('fabrics-sewing-materials','sewing-threads','Sewing Threads',110,2),
('fabrics-sewing-materials','buttons-zips-fasteners','Buttons, Zips & Fasteners',120,2),
('fabrics-sewing-materials','sewing-trims-embellishments','Sewing Trims & Embellishments',130,2),
('fabrics-sewing-materials','sewing-patterns-accessories','Sewing Patterns & Accessories',140,2);

-- Insert the eight new departments.
INSERT INTO marketplace_product_categories
    (parent_id, slug, name, enabled, sort_order)
SELECT
    parent.id,
    expected.slug,
    expected.name,
    TRUE,
    expected.sort_order
FROM chimzo_fashion_expected expected
JOIN marketplace_product_categories parent
    ON parent.slug = expected.parent_slug
WHERE expected.depth = 1
ON CONFLICT (slug) DO NOTHING;

-- CHIMZO FASHION LEGACY CATEGORY REPARENTING.
-- Preserve existing category IDs and product/attribute relationships.
-- Baby Clothing and Baby Shoes remain under Baby & Kids.

DO $$
DECLARE
    source_count integer;
    invalid_parent_count integer;
    missing_destination_count integer;
    moved_count integer;
BEGIN
    WITH moves(slug, original_parent_slug, destination_slug) AS (
        VALUES
            ('backpacks', 'bags-accessories', 'bags-luggage'),
            ('handbags', 'bags-accessories', 'bags-luggage'),
            ('travel-bags', 'bags-accessories', 'bags-luggage'),
            ('wallets', 'bags-accessories', 'bags-luggage'),
            ('belts', 'bags-accessories', 'fashion-accessories'),
            ('boots', 'shoes', 'footwear'),
            ('sandals', 'shoes', 'footwear'),
            ('childrens-shoes', 'shoes', 'footwear'),
            ('formal-shoes', 'shoes', 'footwear'),
            ('mens-shoes', 'shoes', 'footwear'),
            ('sneakers', 'shoes', 'footwear'),
            ('womens-shoes', 'shoes', 'footwear'),
            ('jewellery', NULL, 'fashion'),
            ('watches', 'jewellery', 'fashion')
    )
    SELECT
        COUNT(category.id),
        COUNT(category.id) FILTER (
            WHERE current_parent.slug IS DISTINCT FROM moves.original_parent_slug
        ),
        COUNT(*) FILTER (
            WHERE destination.id IS NULL
        )
    INTO
        source_count,
        invalid_parent_count,
        missing_destination_count
    FROM moves
    LEFT JOIN marketplace_product_categories category
        ON category.slug = moves.slug
    LEFT JOIN marketplace_product_categories current_parent
        ON current_parent.id = category.parent_id
    LEFT JOIN marketplace_product_categories destination
        ON destination.slug = moves.destination_slug;

    IF source_count <> 14 THEN
        RAISE EXCEPTION
            'Fashion reconciliation expected 14 existing categories; found %.',
            source_count;
    END IF;

    IF invalid_parent_count <> 0 THEN
        RAISE EXCEPTION
            'Fashion reconciliation stopped: % categories have unexpected original parents.',
            invalid_parent_count;
    END IF;

    IF missing_destination_count <> 0 THEN
        RAISE EXCEPTION
            'Fashion reconciliation stopped: % destination departments are missing.',
            missing_destination_count;
    END IF;

    WITH moves(slug, original_parent_slug, destination_slug) AS (
        VALUES
            ('backpacks', 'bags-accessories', 'bags-luggage'),
            ('handbags', 'bags-accessories', 'bags-luggage'),
            ('travel-bags', 'bags-accessories', 'bags-luggage'),
            ('wallets', 'bags-accessories', 'bags-luggage'),
            ('belts', 'bags-accessories', 'fashion-accessories'),
            ('boots', 'shoes', 'footwear'),
            ('sandals', 'shoes', 'footwear'),
            ('childrens-shoes', 'shoes', 'footwear'),
            ('formal-shoes', 'shoes', 'footwear'),
            ('mens-shoes', 'shoes', 'footwear'),
            ('sneakers', 'shoes', 'footwear'),
            ('womens-shoes', 'shoes', 'footwear'),
            ('jewellery', NULL, 'fashion'),
            ('watches', 'jewellery', 'fashion')
    )
    UPDATE marketplace_product_categories category
    SET parent_id = destination.id
    FROM moves
    JOIN marketplace_product_categories destination
        ON destination.slug = moves.destination_slug
    WHERE category.slug = moves.slug;

    GET DIAGNOSTICS moved_count = ROW_COUNT;

    IF moved_count <> 14 THEN
        RAISE EXCEPTION
            'Fashion reconciliation expected 14 moved categories; moved %.',
            moved_count;
    END IF;
END $$;
-- Insert leaf categories.
INSERT INTO marketplace_product_categories
    (parent_id, slug, name, enabled, sort_order)
SELECT
    parent.id,
    expected.slug,
    expected.name,
    TRUE,
    expected.sort_order
FROM chimzo_fashion_expected expected
JOIN marketplace_product_categories parent
    ON parent.slug = expected.parent_slug
WHERE expected.depth = 2
ON CONFLICT (slug) DO NOTHING;

-- Validate every expected category.
DO $$
DECLARE
    missing_count integer;
    invalid_count integer;
    department_count integer;
BEGIN
    SELECT COUNT(*)
    INTO missing_count
    FROM chimzo_fashion_expected expected
    LEFT JOIN marketplace_product_categories parent
        ON parent.slug = expected.parent_slug
    LEFT JOIN marketplace_product_categories child
        ON child.slug = expected.slug
    WHERE parent.id IS NULL OR child.id IS NULL;

    IF missing_count > 0 THEN
        RAISE EXCEPTION 'Fashion expansion has % missing categories or parents.', missing_count;
    END IF;

    SELECT COUNT(*)
    INTO invalid_count
    FROM chimzo_fashion_expected expected
    JOIN marketplace_product_categories parent
        ON parent.slug = expected.parent_slug
    JOIN marketplace_product_categories child
        ON child.slug = expected.slug
    WHERE child.parent_id IS DISTINCT FROM parent.id
       OR child.name IS DISTINCT FROM expected.name
       OR child.enabled IS DISTINCT FROM TRUE;

    IF invalid_count > 0 THEN
        RAISE EXCEPTION 'Fashion expansion has % conflicting category rows.', invalid_count;
    END IF;

    SELECT COUNT(*)
    INTO department_count
    FROM marketplace_product_categories
    WHERE parent_id = '13293f20-59d2-49da-b4ca-bfc49847b465'
      AND slug IN (
        'mens-clothing','womens-clothing','childrens-clothing',
        'traditional-wear','footwear','bags-luggage','jewellery',
        'watches','sunglasses-eyewear','fashion-accessories',
        'sportswear-activewear','fabrics-sewing-materials'
      );

    IF department_count <> 12 THEN
        RAISE EXCEPTION 'Fashion department validation failed: expected 12, found %.', department_count;
    END IF;
END $$;
