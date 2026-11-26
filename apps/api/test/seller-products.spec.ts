import {
  filterSellerProducts,
  priceInputToMinorUnits,
} from '../../web/src/lib/seller-products';
import type { SellerProduct } from '../../web/src/lib/api';

const products: SellerProduct[] = [
  {
    id: 'p1',
    seller_id: 's1',
    category_id: 'c1',
    category_name: 'Electronics',
    name: 'Portable radio',
    description: 'Rechargeable AM/FM radio',
    image_url: null,
    price_minor: 12500,
    currency: 'NGN',
    status: 'DRAFT',
    enabled: false,
    created_at: '',
    updated_at: '',
  },
  {
    id: 'p2',
    seller_id: 's1',
    category_id: 'c2',
    category_name: 'Clothing',
    name: 'Cotton shirt',
    description: 'Blue cotton shirt',
    image_url: null,
    price_minor: 25000,
    currency: 'NGN',
    status: 'LIVE',
    enabled: true,
    created_at: '',
    updated_at: '',
  },
];

describe('seller product management helpers', () => {
  it('filters seller products by query, category, and status', () => {
    expect(
      filterSellerProducts(products, {
        query: 'radio',
        categoryId: '',
        status: '',
      }).map((product) => product.id),
    ).toEqual(['p1']);
    expect(
      filterSellerProducts(products, {
        query: '',
        categoryId: 'c2',
        status: 'LIVE',
      }).map((product) => product.id),
    ).toEqual(['p2']);
  });

  it('converts valid entered amounts to safe minor units', () => {
    expect(priceInputToMinorUnits('125.50')).toBe(12550);
    expect(priceInputToMinorUnits('')).toBeNull();
    expect(priceInputToMinorUnits('-1')).toBeNull();
    expect(priceInputToMinorUnits('not-a-price')).toBeNull();
    expect(priceInputToMinorUnits('90071992547410')).toBeNull();
  });
});
