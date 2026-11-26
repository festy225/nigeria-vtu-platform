import {
  getAccountRoleLabel,
  isSellerWorkspacePath,
  SELLER_ORDERS_PATH,
  sellerWorkspaceNavigation,
} from '../../web/src/lib/seller-workspace';

describe('seller workspace navigation and role context', () => {
  it('identifies sellers while preserving ordinary customer roles', () => {
    const sellerRoles = ['CUSTOMER', 'SELLER'];
    const customerRoles = ['CUSTOMER'];

    expect(getAccountRoleLabel(sellerRoles, true)).toBe('SELLER');
    expect(getAccountRoleLabel(customerRoles, false)).toBe('CUSTOMER');
    expect(getAccountRoleLabel(customerRoles, true)).toBe('CUSTOMER');
  });

  it('exposes required seller navigation without sending Orders to customer history', () => {
    const links = new Map(
      sellerWorkspaceNavigation.map(({ label, href }) => [label, href]),
    );
    const expectedLabels = [
      'Overview',
      'Inventory',
      'Products',
      'Add New Product',
      'Customers',
      'Sales & Analytics',
      'Earnings',
      'Payouts',
      'Promotions',
      'Orders',
      'Verification',
      'KYC / Business Information',
      'Become a Wholesaler',
      'Support',
      'Settings',
    ];

    expect([...links.keys()]).toEqual(expect.arrayContaining(expectedLabels));
    expect(links.get('Products')).toBe(
      '/dashboard/business/seller/dashboard/products',
    );
    expect(links.get('Add New Product')).toBe(
      '/dashboard/business/seller/dashboard/products/new',
    );
    expect(links.get('Orders')).toBe(SELLER_ORDERS_PATH);
    expect([...links.values()].some((href) => href.startsWith('/marketplace'))).toBe(false);
    expect(isSellerWorkspacePath(SELLER_ORDERS_PATH)).toBe(true);
    expect(isSellerWorkspacePath('/dashboard/business/seller/dashboard')).toBe(true);
    expect(isSellerWorkspacePath('/marketplace/orders')).toBe(false);
  });
});
