export const SELLER_WORKSPACE_BASE_PATH = '/dashboard/business/seller/dashboard';
export const SELLER_ORDERS_PATH = '/dashboard/business/seller/orders';

export type SellerWorkspaceNavigationItem = {
  label: string;
  href: string;
  icon?: 'store';
};

export const sellerWorkspaceNavigation = [
  { label: 'Overview', href: SELLER_WORKSPACE_BASE_PATH },
  { label: 'Inventory', href: `${SELLER_WORKSPACE_BASE_PATH}/inventory` },
  { label: 'Products', href: `${SELLER_WORKSPACE_BASE_PATH}/products` },
  { label: 'Add New Product', href: `${SELLER_WORKSPACE_BASE_PATH}/products/new` },
  { label: 'Customers', href: `${SELLER_WORKSPACE_BASE_PATH}/customers` },
  { label: 'Sales & Analytics', href: `${SELLER_WORKSPACE_BASE_PATH}/analytics` },
  { label: 'Earnings', href: `${SELLER_WORKSPACE_BASE_PATH}/earnings` },
  { label: 'Payouts', href: `${SELLER_WORKSPACE_BASE_PATH}/payouts` },
  { label: 'Promotions', href: `${SELLER_WORKSPACE_BASE_PATH}/promotions` },
  { label: 'Orders', href: SELLER_ORDERS_PATH },
  { label: 'Verification', href: `${SELLER_WORKSPACE_BASE_PATH}/verification` },
  { label: 'KYC / Business Information', href: `${SELLER_WORKSPACE_BASE_PATH}/information` },
  { label: 'Become a Wholesaler', href: `${SELLER_WORKSPACE_BASE_PATH}/wholesaler`, icon: 'store' },
  { label: 'Become a Distributor', href: `${SELLER_WORKSPACE_BASE_PATH}/distributor`, icon: 'store' },
  { label: 'Support', href: `${SELLER_WORKSPACE_BASE_PATH}/support` },
  { label: 'Settings', href: `${SELLER_WORKSPACE_BASE_PATH}/settings` },
] satisfies readonly SellerWorkspaceNavigationItem[];

export function isSellerWorkspacePath(pathname: string) {
  return (
    pathname === SELLER_WORKSPACE_BASE_PATH ||
    pathname.startsWith(`${SELLER_WORKSPACE_BASE_PATH}/`) ||
    pathname === SELLER_ORDERS_PATH ||
    pathname.startsWith(`${SELLER_ORDERS_PATH}/`)
  );
}

export function getAccountRoleLabel(
  roles: readonly string[],
  isSellerWorkspace: boolean,
) {
  if (roles.includes('SUPER_ADMIN')) return 'SUPER ADMIN';
  if (roles.includes('ADMIN')) return 'ADMIN';
  if (isSellerWorkspace && roles.includes('SELLER')) return 'SELLER';
  return roles[0] ?? 'CUSTOMER';
}
