'use client';

import { useParams } from 'next/navigation';
import { MarketplaceCustomerOrderDetails } from '@/components/marketplace-customer-orders';

export default function CustomerOrderDetailsPage() {
  const { orderId } = useParams<{ orderId: string }>();

  return (
    <div className="space-y-6 pb-8">
      <MarketplaceCustomerOrderDetails
        orderId={orderId}
        ordersPath="/dashboard/customer/orders"
      />
    </div>
  );
}
