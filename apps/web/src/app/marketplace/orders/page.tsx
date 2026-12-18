'use client';

import { MarketplaceCustomerOrders } from '@/components/marketplace-customer-orders';

export default function MarketplaceOrdersPage() {
  return (
    <main className="min-h-screen bg-[#F5F7FB] px-4 py-8 text-[#334155] sm:px-8 sm:py-12">
      <MarketplaceCustomerOrders ordersPath="/marketplace/orders" />
    </main>
  );
}
