'use client';

import { useParams } from 'next/navigation';
import { MarketplaceCustomerOrderDetails } from '@/components/marketplace-customer-orders';

export default function MarketplaceOrderDetailsPage() {
  const { orderId } = useParams<{ orderId: string }>();

  return (
    <main className="min-h-screen bg-[#F5F7FB] px-4 py-8 text-[#334155] sm:px-8 sm:py-12">
      <MarketplaceCustomerOrderDetails
        orderId={orderId}
        ordersPath="/marketplace/orders"
      />
    </main>
  );
}
