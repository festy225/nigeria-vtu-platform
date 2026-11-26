-- CHIMZO marketplace category expansion.
-- Preserve existing categories and product assignments.
-- Safe to rerun: category slugs are unique.

-- 1. Add missing root categories.
INSERT INTO marketplace_product_categories
    (slug, name, description, enabled, sort_order)
VALUES
    ('shoes', 'Shoes', 'Footwear for men, women and children.', true, 70),
    ('books', 'Books', 'Educational, professional and recreational books.', true, 80),
    ('jewellery', 'Jewellery', 'Jewellery, watches and fashion ornaments.', true, 90),
    ('sports-fitness', 'Sports & Fitness', 'Sportswear, fitness equipment and outdoor products.', true, 100),
    ('bags-accessories', 'Bags & Accessories', 'Bags, wallets, belts and travel accessories.', true, 110),
    ('baby-kids', 'Baby & Kids', 'Baby products, children''s clothing, toys and accessories.', true, 120)
ON CONFLICT (slug) DO NOTHING;

-- 2. Add subcategories to existing and new roots.
INSERT INTO marketplace_product_categories
    (parent_id, slug, name, description, enabled, sort_order)
SELECT
    parent.id,
    child.slug,
    child.name,
    child.description,
    true,
    child.sort_order
FROM (
    VALUES
    -- Fashion
    ('fashion', 'mens-clothing', 'Men''s Clothing', 'Clothing for men.', 10),
    ('fashion', 'womens-clothing', 'Women''s Clothing', 'Clothing for women.', 20),
    ('fashion', 'childrens-clothing', 'Children''s Clothing', 'Clothing for children.', 30),
    ('fashion', 'traditional-wear', 'Traditional Wear', 'Traditional and cultural clothing.', 40),
    ('fashion', 'casual-wear', 'Casual Wear', 'Everyday casual clothing.', 50),
    ('fashion', 'formal-wear', 'Formal Wear', 'Formal and business clothing.', 60),

    -- Shoes
    ('shoes', 'mens-shoes', 'Men''s Shoes', 'Footwear for men.', 10),
    ('shoes', 'womens-shoes', 'Women''s Shoes', 'Footwear for women.', 20),
    ('shoes', 'childrens-shoes', 'Children''s Shoes', 'Footwear for children.', 30),
    ('shoes', 'sneakers', 'Sneakers', 'Casual and athletic sneakers.', 40),
    ('shoes', 'sandals', 'Sandals', 'Open footwear and sandals.', 50),
    ('shoes', 'boots', 'Boots', 'Boots and high-top footwear.', 60),
    ('shoes', 'formal-shoes', 'Formal Shoes', 'Formal and office footwear.', 70),

    -- Electronics
    ('electronics', 'laptops', 'Laptops', 'Laptop computers.', 10),
    ('electronics', 'tablets', 'Tablets', 'Tablet computers and devices.', 20),
    ('electronics', 'televisions', 'Televisions', 'Television sets and displays.', 30),
    ('electronics', 'audio-devices', 'Audio Devices', 'Speakers, headphones and audio equipment.', 40),
    ('electronics', 'computer-accessories', 'Computer Accessories', 'Computer peripherals and accessories.', 50),

    -- Existing Phones & Accessories root
    ('phones-accessories', 'mobile-phones', 'Mobile Phones', 'Smartphones and mobile handsets.', 10),
    ('phones-accessories', 'phone-cases', 'Phone Cases', 'Protective phone cases and covers.', 20),
    ('phones-accessories', 'chargers-adapters', 'Chargers & Adapters', 'Phone chargers and power adapters.', 30),
    ('phones-accessories', 'power-banks', 'Power Banks', 'Portable charging devices.', 40),
    ('phones-accessories', 'phone-cables', 'Phone Cables', 'Charging and data cables.', 50),
    ('phones-accessories', 'screen-protectors', 'Screen Protectors', 'Protective screen films and glass.', 60),

    -- Books
    ('books', 'textbooks', 'Textbooks', 'School and university textbooks.', 10),
    ('books', 'educational-books', 'Educational Books', 'Learning and educational materials.', 20),
    ('books', 'novels', 'Novels', 'Fiction and literary novels.', 30),
    ('books', 'religious-books', 'Religious Books', 'Religious and spiritual publications.', 40),
    ('books', 'childrens-books', 'Children''s Books', 'Books for children.', 50),
    ('books', 'business-books', 'Business Books', 'Entrepreneurship and business publications.', 60),
    ('books', 'professional-books', 'Professional Books', 'Technical and professional publications.', 70),

    -- Jewellery
    ('jewellery', 'necklaces', 'Necklaces', 'Necklaces and pendants.', 10),
    ('jewellery', 'rings', 'Rings', 'Fashion and jewellery rings.', 20),
    ('jewellery', 'bracelets', 'Bracelets', 'Bracelets and bangles.', 30),
    ('jewellery', 'earrings', 'Earrings', 'Earrings and ear jewellery.', 40),
    ('jewellery', 'watches', 'Watches', 'Wristwatches and fashion watches.', 50),

    -- Beauty & Personal Care
    ('beauty-personal-care', 'skincare', 'Skincare', 'Skincare products.', 10),
    ('beauty-personal-care', 'haircare', 'Haircare', 'Haircare and styling products.', 20),
    ('beauty-personal-care', 'makeup', 'Makeup', 'Cosmetics and makeup products.', 30),
    ('beauty-personal-care', 'fragrances', 'Fragrances', 'Perfumes and fragrances.', 40),
    ('beauty-personal-care', 'personal-care', 'Personal Care', 'Personal hygiene and grooming products.', 50),

    -- Home & Living
    ('home-living', 'furniture', 'Furniture', 'Household and office furniture.', 10),
    ('home-living', 'kitchenware', 'Kitchenware', 'Kitchen tools and equipment.', 20),
    ('home-living', 'home-decor', 'Home Decor', 'Decorative home products.', 30),
    ('home-living', 'bedding', 'Bedding', 'Bed sheets, pillows and bedding.', 40),
    ('home-living', 'lighting', 'Lighting', 'Home and decorative lighting.', 50),
    ('home-living', 'storage', 'Storage', 'Storage and organization products.', 60),

    -- Sports & Fitness
    ('sports-fitness', 'sportswear', 'Sportswear', 'Clothing for sports and exercise.', 10),
    ('sports-fitness', 'gym-equipment', 'Gym Equipment', 'Fitness and gym equipment.', 20),
    ('sports-fitness', 'sports-accessories', 'Sports Accessories', 'Sports equipment and accessories.', 30),
    ('sports-fitness', 'outdoor-equipment', 'Outdoor Equipment', 'Outdoor and recreational equipment.', 40),

    -- Bags & Accessories
    ('bags-accessories', 'handbags', 'Handbags', 'Handbags and purses.', 10),
    ('bags-accessories', 'backpacks', 'Backpacks', 'Backpacks and school bags.', 20),
    ('bags-accessories', 'wallets', 'Wallets', 'Wallets and card holders.', 30),
    ('bags-accessories', 'belts', 'Belts', 'Fashion and utility belts.', 40),
    ('bags-accessories', 'travel-bags', 'Travel Bags', 'Travel bags and luggage.', 50),

    -- Baby & Kids
    ('baby-kids', 'baby-clothing', 'Baby Clothing', 'Clothing for babies.', 10),
    ('baby-kids', 'baby-shoes', 'Baby Shoes', 'Footwear for babies.', 20),
    ('baby-kids', 'toys', 'Toys', 'Toys and play products.', 30),
    ('baby-kids', 'baby-care', 'Baby Care', 'Baby care and nursery products.', 40),
    ('baby-kids', 'childrens-accessories', 'Children''s Accessories', 'Accessories for children.', 50),

    -- Grocery & Essentials
    ('grocery-essentials', 'food-pantry', 'Food & Pantry', 'Packaged food and pantry essentials.', 10),
    ('grocery-essentials', 'beverages', 'Beverages', 'Drinks and beverage products.', 20),
    ('grocery-essentials', 'fresh-produce', 'Fresh Produce', 'Fresh fruits and vegetables.', 30),
    ('grocery-essentials', 'household-cleaning', 'Household Cleaning', 'Cleaning and household supplies.', 40)
) AS child(parent_slug, slug, name, description, sort_order)
JOIN marketplace_product_categories parent
    ON parent.slug = child.parent_slug
ON CONFLICT (slug) DO NOTHING;