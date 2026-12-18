'use client';

import { MarketplaceCustomerOrders } from '@/components/marketplace-customer-orders';

export default function CustomerOrdersPage() {
  return (
    <div className="space-y-6 pb-8">
      <MarketplaceCustomerOrders ordersPath="/dashboard/customer/orders" />
    </div>
  );
}
