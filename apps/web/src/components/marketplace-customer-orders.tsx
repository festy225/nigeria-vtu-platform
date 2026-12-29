'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/components/providers/auth-provider';
import {
  ApiError,
  api,
  type MarketplaceCustomerOrder,
  type MarketplaceCustomerOrderDetail,
  type MarketplaceCustomerOrderItem,
} from '@/lib/api';

type OrderFilter =
  | 'ALL'
  | 'PENDING'
  | 'PROCESSING'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'CANCELLED';

const panelClass = 'rounded-2xl border border-[#E8EEF6] bg-white p-5 shadow-sm';
const buttonClass =
  'inline-flex min-h-10 items-center justify-center rounded-xl bg-[#00D4A3] px-4 py-2 text-sm font-bold text-[#08205B] transition hover:bg-[#63F0CF] disabled:cursor-not-allowed disabled:opacity-50';
const secondaryButtonClass =
  'inline-flex min-h-10 items-center justify-center rounded-xl border border-[#D5DEEA] bg-white px-4 py-2 text-sm font-semibold text-[#08205B] transition hover:border-[#2F80ED]';

function formatMoney(minor: number, currency: string): string {
  const formatter = new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency,
  });
  const digits = formatter.resolvedOptions().maximumFractionDigits ?? 2;
  const amount = BigInt(minor);
  const scale = 10n ** BigInt(digits);
  const whole = formatter.formatToParts(amount / scale);
  const fraction = digits ? (amount % scale).toString().padStart(digits, '0') : '';
  return whole
    .map((part) => (part.type === 'fraction' ? fraction : part.value))
    .join('');
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('en-NG', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

function readableStatus(value: string | null | undefined): string {
  if (!value) return 'Not started';
  return value
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function orderStatusLabel(status: string): string {
  switch (status) {
    case 'DRAFT':
    case 'PENDING_PAYMENT':
      return 'Pending';
    case 'PLACED':
      return 'Confirmed';
    default:
      return readableStatus(status);
  }
}

function statusColor(status: string): string {
  if (['FULFILLED', 'DELIVERED', 'SUCCESSFUL'].includes(status)) {
    return 'bg-[#E6FAF4] text-[#087A61]';
  }
  if (['CANCELLED', 'FAILED', 'REFUNDED'].includes(status)) {
    return 'bg-rose-50 text-rose-700';
  }
  if (['IN_TRANSIT', 'PICKED_UP', 'BOOKED', 'PROCESSING'].includes(status)) {
    return 'bg-blue-50 text-[#1D4ED8]';
  }
  return 'bg-[#E8EEF6] text-[#08205B]';
}

function deliveryStatusLabel(status: string): string {
  if (['BOOKED', 'PICKED_UP', 'IN_TRANSIT'].includes(status)) return 'Shipped';
  if (status === 'READY_FOR_FULFILLMENT') return 'Processing';
  return readableStatus(status);
}

function matchesFilter(order: MarketplaceCustomerOrder, filter: OrderFilter): boolean {
  if (filter === 'ALL') return true;
  const deliveryStatuses = order.fulfillments.map((fulfillment) => fulfillment.status);
  switch (filter) {
    case 'PENDING':
      return ['DRAFT', 'PENDING_PAYMENT'].includes(order.status);
    case 'PROCESSING':
      return order.status === 'PROCESSING' || deliveryStatuses.includes('READY_FOR_FULFILLMENT');
    case 'SHIPPED':
      return deliveryStatuses.some((status) =>
        ['BOOKED', 'PICKED_UP', 'IN_TRANSIT'].includes(status),
      );
    case 'DELIVERED':
      return order.status === 'FULFILLED' || deliveryStatuses.includes('DELIVERED');
    case 'CANCELLED':
      return order.status === 'CANCELLED' || deliveryStatuses.includes('CANCELLED');
  }
}

function dateKey(value: string): string {
  const date = new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function OrderItemImage({
  item,
  className,
}: {
  item: MarketplaceCustomerOrderItem;
  className: string;
}) {
  const [failed, setFailed] = useState(false);
  if (!item.imageUrl || failed) {
    return (
      <div
        role="img"
        aria-label={`${item.productName} image unavailable`}
        className={`${className} grid shrink-0 place-items-center rounded-lg bg-[#F4F7FB] text-sm font-bold text-[#2F80ED]`}
      >
        {item.productName.charAt(0).toUpperCase()}
      </div>
    );
  }
  return (
    <img
      src={item.imageUrl}
      alt={item.productName}
      loading="lazy"
      className={`${className} shrink-0 rounded-lg bg-[#F4F7FB] object-contain`}
      onError={() => setFailed(true)}
    />
  );
}

function OrderItems({
  items,
  compact = false,
}: {
  items: MarketplaceCustomerOrderItem[];
  compact?: boolean;
}) {
  return (
    <div className={compact ? 'mt-4 space-y-3' : 'space-y-4'}>
      {items.map((item, index) => (
        <div
          key={`${item.productId}-${index}`}
          className={`flex min-w-0 items-center gap-3 ${compact ? '' : 'rounded-xl border border-[#E8EEF6] p-3 sm:p-4'}`}
        >
          <OrderItemImage
            item={item}
            className={compact ? 'h-12 w-12' : 'h-16 w-16'}
          />
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold text-[#08205B]">{item.productName}</p>
            <p className="mt-1 text-xs text-slate-500">{item.sellerName}</p>
            {item.variantAttributes.length > 0 && (
              <p className="mt-1 text-xs text-slate-500">
                {item.variantAttributes
                  .map((attribute) => `${attribute.attributeName}: ${attribute.value}`)
                  .join(' · ')}
              </p>
            )}
            {item.productAttributeSelections.length > 0 && (
              <p className="mt-1 text-xs text-slate-500">
                Selected options: {item.productAttributeSelections
                  .map((attribute) => `${attribute.attributeName}: ${attribute.values.map((value) => value.value).join(', ')}`)
                  .join(' · ')}
              </p>
            )}
            <p className="mt-1 text-xs text-slate-600">
              Qty {item.quantity} · {formatMoney(item.unitPriceMinor, item.currency)} each
            </p>
          </div>
          <p className="shrink-0 text-right text-sm font-bold text-[#08205B]">
            {formatMoney(item.lineTotalMinor, item.currency)}
          </p>
        </div>
      ))}
    </div>
  );
}

function ErrorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return 'Unable to load your orders. Please try again.';
}

export function MarketplaceCustomerOrders({
  ordersPath,
}: {
  ordersPath: string;
}) {
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const [orders, setOrders] = useState<MarketplaceCustomerOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<OrderFilter>('ALL');
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setOrders(await api.getMarketplaceCustomerOrders());
    } catch (caught) {
      setError(ErrorMessage(caught));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated) {
      setOrders([]);
      setLoading(false);
      return;
    }
    void loadOrders();
  }, [authLoading, isAuthenticated, loadOrders]);

  const visibleOrders = useMemo(() => {
    const query = search.trim().toLowerCase();
    return orders.filter((order) => {
      const day = dateKey(order.createdAt);
      return (
        matchesFilter(order, filter) &&
        (!query || order.orderNumber.toLowerCase().includes(query)) &&
        (!dateFrom || day >= dateFrom) &&
        (!dateTo || day <= dateTo)
      );
    });
  }, [dateFrom, dateTo, filter, orders, search]);

  const filters: Array<{ value: OrderFilter; label: string }> = [
    { value: 'ALL', label: 'All Orders' },
    { value: 'PENDING', label: 'Pending' },
    { value: 'PROCESSING', label: 'Processing' },
    { value: 'SHIPPED', label: 'Shipped' },
    { value: 'DELIVERED', label: 'Delivered' },
    { value: 'CANCELLED', label: 'Cancelled' },
  ];

  return (
    <section className="mx-auto max-w-5xl">
      <nav className="mb-6 flex gap-3 text-sm font-semibold" aria-label="Breadcrumb">
        <Link href="/marketplace" className="text-[#2F80ED] hover:underline">Marketplace</Link>
        <span aria-hidden="true">/</span>
        <span>My Orders</span>
      </nav>
      <header className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#2F80ED]">Your purchases</p>
          <h1 className="mt-2 text-3xl font-extrabold text-[#08205B] sm:text-4xl">My Orders</h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            Review your purchases, payment status, and delivery progress.
          </p>
        </div>
        <Link href="/marketplace" className={buttonClass}>Continue shopping</Link>
      </header>

      {authLoading || loading ? (
        <div className="space-y-4" role="status" aria-label="Loading orders">
          {[0, 1, 2].map((item) => (
            <div key={item} className={`${panelClass} animate-pulse`}>
              <div className="h-4 w-40 rounded bg-slate-200" />
              <div className="mt-4 h-6 w-56 rounded bg-slate-200" />
              <div className="mt-5 h-20 rounded bg-slate-100" />
            </div>
          ))}
        </div>
      ) : !isAuthenticated ? (
        <section className={panelClass}>
          <h2 className="text-xl font-bold text-[#08205B]">Sign in to view your orders</h2>
          <p className="mt-2 text-sm text-slate-600">Your order history is private to your account.</p>
          <Link href="/login" className={`${buttonClass} mt-5`}>Sign in</Link>
        </section>
      ) : error ? (
        <section className={panelClass} role="alert">
          <p className="font-semibold text-rose-700">{error}</p>
          <button type="button" onClick={() => void loadOrders()} className={`${buttonClass} mt-4`}>
            Try again
          </button>
        </section>
      ) : orders.length === 0 ? (
        <section className={`${panelClass} py-12 text-center`}>
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-[#E8F8F4] text-2xl font-bold text-[#087A61]" aria-hidden="true">
            ✓
          </div>
          <h2 className="mt-4 text-xl font-bold text-[#08205B]">No orders yet</h2>
          <p className="mt-2 text-sm text-slate-600">Your marketplace orders will appear here after checkout.</p>
          <Link href="/marketplace" className={`${buttonClass} mt-5`}>Explore products</Link>
        </section>
      ) : (
        <>
          <section className={`${panelClass} mb-5`} aria-label="Order filters">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by order status">
              {filters.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={filter === option.value}
                  onClick={() => setFilter(option.value)}
                  className={`min-h-10 rounded-full px-4 py-2 text-sm font-semibold transition ${
                    filter === option.value
                      ? 'bg-[#08205B] text-white'
                      : 'border border-[#D5DEEA] bg-white text-[#334155] hover:border-[#2F80ED]'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <label className="text-sm font-semibold text-[#334155]">
                Search order number
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="e.g. 1000123"
                  className="mt-1 min-h-10 w-full rounded-lg border border-[#CBD5E1] px-3 text-sm outline-none focus:border-[#2F80ED]"
                />
              </label>
              <label className="text-sm font-semibold text-[#334155]">
                From date
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(event) => setDateFrom(event.target.value)}
                  className="mt-1 min-h-10 w-full rounded-lg border border-[#CBD5E1] px-3 text-sm outline-none focus:border-[#2F80ED]"
                />
              </label>
              <label className="text-sm font-semibold text-[#334155]">
                To date
                <input
                  type="date"
                  value={dateTo}
                  onChange={(event) => setDateTo(event.target.value)}
                  className="mt-1 min-h-10 w-full rounded-lg border border-[#CBD5E1] px-3 text-sm outline-none focus:border-[#2F80ED]"
                />
              </label>
            </div>
          </section>

          {visibleOrders.length === 0 ? (
            <section className={`${panelClass} py-10 text-center`}>
              <h2 className="text-lg font-bold text-[#08205B]">No matching orders</h2>
              <p className="mt-2 text-sm text-slate-600">Adjust your filters or date range.</p>
              <button
                type="button"
                onClick={() => {
                  setFilter('ALL');
                  setSearch('');
                  setDateFrom('');
                  setDateTo('');
                }}
                className={`${secondaryButtonClass} mt-4`}
              >
                Clear filters
              </button>
            </section>
          ) : (
            <section className="space-y-4" aria-label="Your marketplace orders">
              {visibleOrders.map((order) => (
                <article key={order.id} className={panelClass}>
                  <div className="flex flex-col justify-between gap-4 border-b border-[#E8EEF6] pb-4 sm:flex-row sm:items-start">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Order number</p>
                      <h2 className="mt-1 break-all text-lg font-extrabold text-[#08205B]">{order.orderNumber}</h2>
                      <p className="mt-1 text-sm text-slate-500">Placed {formatDate(order.createdAt)}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusColor(order.status)}`}>
                        Order: {orderStatusLabel(order.status)}
                      </span>
                      <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusColor(order.payment?.state ?? '')}`}>
                        Payment: {readableStatus(order.payment?.state ?? order.payment?.providerStatus)}
                      </span>
                      {Array.from(new Set(order.fulfillments.map((fulfillment) => fulfillment.status))).map((status) => (
                        <span key={status} className={`rounded-full px-3 py-1 text-xs font-semibold ${statusColor(status)}`}>
                          Delivery: {deliveryStatusLabel(status)}
                        </span>
                      ))}
                    </div>
                  </div>
                  <OrderItems items={order.items} compact />
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-[#E8EEF6] pt-4">
                    <p className="text-lg font-extrabold text-[#08205B]">
                      Total {formatMoney(order.totalMinor, order.currency)}
                    </p>
                    <Link href={`${ordersPath}/${encodeURIComponent(order.id)}`} className={buttonClass}>
                      View Details
                    </Link>
                  </div>
                </article>
              ))}
            </section>
          )}
        </>
      )}
    </section>
  );
}

function addressText(address: Record<string, unknown> | null, key: string): string | null {
  const value = address?.[key];
  return typeof value === 'string' && value.trim() ? value : null;
}

export function MarketplaceCustomerOrderDetails({
  orderId,
  ordersPath,
}: {
  orderId: string;
  ordersPath: string;
}) {
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const [order, setOrder] = useState<MarketplaceCustomerOrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [caseReason, setCaseReason] = useState<
    'NOT_AS_DESCRIBED' | 'DAMAGED' | 'MISSING_ITEMS' | 'WRONG_ITEM' | 'OTHER'
  >('NOT_AS_DESCRIBED');
  const [caseDescription, setCaseDescription] = useState('');
  const [returnRequested, setReturnRequested] = useState(false);

  const loadOrder = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setOrder(await api.getMarketplaceCustomerOrderDetails(orderId));
    } catch (caught) {
      setError(ErrorMessage(caught));
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated) {
      setOrder(null);
      setLoading(false);
      return;
    }
    void loadOrder();
  }, [authLoading, isAuthenticated, loadOrder]);

  const confirmReceipt = async (fulfillmentId: string) => {
    const busyKey = `receipt:${fulfillmentId}`;
    setActionBusy(busyKey);
    setActionMessage(null);
    setActionError(null);

    try {
      await api.confirmMarketplaceCustomerFulfillmentReceipt(
        orderId,
        fulfillmentId,
      );
      setOrder(await api.getMarketplaceCustomerOrderDetails(orderId));
      setActionMessage('Receipt confirmed successfully.');
    } catch (caught) {
      setActionError(
        caught instanceof ApiError ? caught.message : 'Unable to confirm receipt.',
      );
    } finally {
      setActionBusy(null);
    }
  };

  const submitFulfillmentCase = async (fulfillmentId: string) => {
    if (!caseDescription.trim()) {
      setActionError('Please describe the issue before submitting.');
      return;
    }

    const busyKey = `case:${fulfillmentId}`;
    setActionBusy(busyKey);
    setActionMessage(null);
    setActionError(null);

    try {
      await api.createMarketplaceCustomerFulfillmentCase(
        orderId,
        fulfillmentId,
        {
          reason: caseReason,
          description: caseDescription.trim(),
          returnRequested,
        },
      );
      setOrder(await api.getMarketplaceCustomerOrderDetails(orderId));
      setCaseDescription('');
      setReturnRequested(false);
      setActionMessage('Your complaint has been submitted for review.');
    } catch (caught) {
      setActionError(
        caught instanceof ApiError ? caught.message : 'Unable to submit your complaint.',
      );
    } finally {
      setActionBusy(null);
    }
  };

  return (
    <section className="mx-auto max-w-5xl">
      <nav className="mb-6 flex flex-wrap gap-3 text-sm font-semibold" aria-label="Breadcrumb">
        <Link href="/marketplace" className="text-[#2F80ED] hover:underline">Marketplace</Link>
        <span aria-hidden="true">/</span>
        <Link href={ordersPath} className="text-[#2F80ED] hover:underline">My Orders</Link>
        <span aria-hidden="true">/</span>
        <span>Order Details</span>
      </nav>
      {authLoading || loading ? (
        <div className={`${panelClass} animate-pulse`} role="status" aria-label="Loading order">
          <div className="h-6 w-56 rounded bg-slate-200" />
          <div className="mt-5 h-32 rounded bg-slate-100" />
        </div>
      ) : !isAuthenticated ? (
        <section className={panelClass}>
          <h1 className="text-xl font-bold text-[#08205B]">Sign in to view this order</h1>
          <p className="mt-2 text-sm text-slate-600">Order details are private to the customer account.</p>
          <Link href="/login" className={`${buttonClass} mt-5`}>Sign in</Link>
        </section>
      ) : error ? (
        <section className={panelClass} role="alert">
          <h1 className="text-lg font-bold text-rose-700">Could not load this order</h1>
          <p className="mt-2 text-sm text-slate-600">{error}</p>
          <button type="button" onClick={() => void loadOrder()} className={`${buttonClass} mt-5`}>
            Try again
          </button>
        </section>
      ) : order ? (
        <>
          <header className={`${panelClass} mb-5`}>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Order number</p>
            <h1 className="mt-1 break-all text-2xl font-extrabold text-[#08205B]">{order.orderNumber}</h1>
            <p className="mt-2 text-sm text-slate-500">Placed {formatDate(order.createdAt)}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusColor(order.status)}`}>
                Order: {orderStatusLabel(order.status)}
              </span>
              <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusColor(order.payment?.state ?? '')}`}>
                Payment: {readableStatus(order.payment?.state ?? order.payment?.providerStatus)}
              </span>
              {Array.from(new Set(order.fulfillments.map((fulfillment) => fulfillment.status))).map((status) => (
                <span key={status} className={`rounded-full px-3 py-1 text-xs font-semibold ${statusColor(status)}`}>
                  Delivery: {deliveryStatusLabel(status)}
                </span>
              ))}
            </div>
          </header>

          <div className="grid gap-5 lg:grid-cols-[1.4fr_0.8fr]">
            <div className="space-y-5">
              <section className={panelClass} aria-labelledby="purchased-products-heading">
                <h2 id="purchased-products-heading" className="text-lg font-bold text-[#08205B]">Purchased products</h2>
                <OrderItems items={order.items} />
              </section>
              <section className={panelClass} aria-labelledby="order-history-heading">
                <h2 id="order-history-heading" className="text-lg font-bold text-[#08205B]">Order status history</h2>
                {order.statusHistory.length > 0 ? (
                  <ol className="mt-4 space-y-4">
                    {order.statusHistory.map((entry, index) => (
                      <li key={`${entry.changedAt}-${index}`} className="flex gap-3">
                        <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-[#00D4A3]" aria-hidden="true" />
                        <div>
                          <p className="font-semibold text-[#08205B]">{orderStatusLabel(entry.status)}</p>
                          <p className="mt-1 text-xs text-slate-500">{formatDate(entry.changedAt)}</p>
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="mt-3 text-sm text-slate-600">No status history is available for this order yet.</p>
                )}
              </section>
              {order.fulfillments.length > 0 && (
                <section className={panelClass} aria-labelledby="tracking-heading">
                  <h2 id="tracking-heading" className="text-lg font-bold text-[#08205B]">Delivery and tracking</h2>
                  <div className="mt-4 space-y-5">
                    {order.fulfillments.map((fulfillment, index) => (
                      <div key={fulfillment.sellerId} className="border-t border-[#E8EEF6] pt-4 first:border-0 first:pt-0">
                        <p className="font-semibold text-[#08205B]">
                          Seller shipment {index + 1} · {deliveryStatusLabel(fulfillment.status)}
                        </p>
                        <p className="mt-1 break-all text-xs text-slate-500">
                          Seller ID: {fulfillment.sellerId}
                        </p>
                        {fulfillment.trackingReference && (
                          <p className="mt-1 break-all text-sm text-slate-600">
                            Tracking reference: {fulfillment.trackingReference}
                          </p>
                        )}
                        {fulfillment.providerName && (
                          <p className="mt-1 text-sm text-slate-600">
                            Logistics provider: {fulfillment.providerName}
                          </p>
                        )}
                        {fulfillment.deliveryFeeMinor !== null &&
                          fulfillment.deliveryFeeMinor !== undefined &&
                          fulfillment.currency && (
                            <p className="mt-1 text-sm text-slate-600">
                              Delivery fee: {formatMoney(
                                fulfillment.deliveryFeeMinor,
                                fulfillment.currency,
                              )}
                            </p>
                          )}
                        {fulfillment.events && fulfillment.events.length > 0 ? (
                          <ol className="mt-3 space-y-3">
                            {fulfillment.events.map((event, eventIndex) => (
                              <li key={`${event.occurredAt}-${eventIndex}`} className="text-sm">
                                <p className="font-medium text-[#334155]">
                                  {event.description || readableStatus(event.status)}
                                </p>
                                <p className="mt-1 text-xs text-slate-500">
                                  {[event.location, formatDate(event.occurredAt)].filter(Boolean).join(' · ')}
                                </p>
                              </li>
                            ))}
                          </ol>
                        ) : (
                          <p className="mt-2 text-sm text-slate-600">No tracking events have been recorded.</p>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>

            <aside className="space-y-5">
              <section className={panelClass} aria-labelledby="order-total-heading">
                <h2 id="order-total-heading" className="text-lg font-bold text-[#08205B]">Order summary</h2>
                <dl className="mt-4 space-y-3 text-sm">
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-600">Subtotal</dt>
                    <dd className="font-semibold text-[#08205B]">{formatMoney(order.subtotalMinor, order.currency)}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-600">Delivery fee</dt>
                    <dd className="font-semibold text-[#08205B]">{formatMoney(order.deliveryFeeMinor, order.currency)}</dd>
                  </div>
                  <div className="flex justify-between gap-3 border-t border-[#E8EEF6] pt-3">
                    <dt className="font-bold text-[#08205B]">Total paid or payable</dt>
                    <dd className="font-extrabold text-[#08205B]">{formatMoney(order.totalMinor, order.currency)}</dd>
                  </div>
                </dl>
                <p className="mt-3 text-xs leading-5 text-slate-500">
                  Delivery is quoted for each seller shipment and included in the server-calculated order total.
                </p>
              </section>
              <section className={panelClass} aria-labelledby="payment-heading">
                <h2 id="payment-heading" className="text-lg font-bold text-[#08205B]">Payment</h2>
                <dl className="mt-3 space-y-3 text-sm">
                  <div className="flex justify-between gap-3">
                    <dt className="text-slate-600">Status</dt>
                    <dd className="text-right font-semibold text-[#08205B]">
                      {readableStatus(order.payment?.state ?? order.payment?.providerStatus)}
                    </dd>
                  </div>
                  {order.payment?.providerName && (
                    <div className="flex justify-between gap-3">
                      <dt className="text-slate-600">Payment provider</dt>
                      <dd className="text-right font-semibold text-[#08205B]">{order.payment.providerName}</dd>
                    </div>
                  )}
                  {order.payment?.reference && (
                    <div className="flex justify-between gap-3">
                      <dt className="text-slate-600">Reference</dt>
                      <dd className="break-all text-right font-semibold text-[#08205B]">{order.payment.reference}</dd>
                    </div>
                  )}
                </dl>
              </section>
              <section className={panelClass} aria-labelledby="delivery-address-heading">
                <h2 id="delivery-address-heading" className="text-lg font-bold text-[#08205B]">Delivery address</h2>
                {order.deliveryAddress ? (
                  <address className="mt-3 space-y-1 text-sm not-italic text-slate-600">
                    {addressText(order.deliveryAddress, 'recipientName') && (
                      <p className="font-semibold text-[#08205B]">{addressText(order.deliveryAddress, 'recipientName')}</p>
                    )}
                    {addressText(order.deliveryAddress, 'recipientPhone') && <p>{addressText(order.deliveryAddress, 'recipientPhone')}</p>}
                    {addressText(order.deliveryAddress, 'addressLine1') && <p>{addressText(order.deliveryAddress, 'addressLine1')}</p>}
                    {addressText(order.deliveryAddress, 'addressLine2') && <p>{addressText(order.deliveryAddress, 'addressLine2')}</p>}
                    <p>
                      {[
                        addressText(order.deliveryAddress, 'city'),
                        addressText(order.deliveryAddress, 'stateProvince'),
                        addressText(order.deliveryAddress, 'postalCode'),
                      ].filter(Boolean).join(', ')}
                    </p>
                    {addressText(order.deliveryAddress, 'countryCode') && <p>{addressText(order.deliveryAddress, 'countryCode')}</p>}
                  </address>
                ) : (
                  <p className="mt-3 text-sm text-slate-600">No delivery address was saved with this order.</p>
                )}
              </section>
            </aside>
          </div>

          {order.fulfillments.length > 0 && (
            <section className={`${panelClass} mt-5`} aria-labelledby="customer-fulfillment-actions">
              <h2 id="customer-fulfillment-actions" className="text-lg font-bold text-[#08205B]">
                Delivery confirmation and complaints
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                Confirm receipt after checking your delivery. If there is a problem,
                submit a complaint within the inspection period.
              </p>

              {actionMessage && (
                <p role="status" className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
                  {actionMessage}
                </p>
              )}
              {actionError && (
                <p role="alert" className="mt-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">
                  {actionError}
                </p>
              )}

              <div className="mt-5 space-y-5">
                {order.fulfillments.map((fulfillment, index) => {
                  const delivered = Boolean(fulfillment.deliveredAt);
                  const deadlinePassed =
                    !fulfillment.complaintDeadlineAt ||
                    new Date(fulfillment.complaintDeadlineAt).getTime() < Date.now();
                  const existingCase = fulfillment.customerCase;
                  const openCase = existingCase &&
                    ['SUBMITTED', 'UNDER_REVIEW', 'RETURN_AUTHORIZED'].includes(existingCase.status);

                  return (
                    <div key={fulfillment.id} className="border-t border-[#E8EEF6] pt-4 first:border-0 first:pt-0">
                      <h3 className="font-semibold text-[#08205B]">
                        Seller shipment {index + 1}
                      </h3>

                      <div className="mt-2 space-y-1 text-sm text-slate-600">
                        <p>
                          Delivery recorded:{' '}
                          {fulfillment.deliveredAt
                            ? formatDate(fulfillment.deliveredAt)
                            : 'Not yet delivered'}
                        </p>
                        <p>
                          Inspection deadline:{' '}
                          {fulfillment.complaintDeadlineAt
                            ? formatDate(fulfillment.complaintDeadlineAt)
                            : 'Not available'}
                        </p>
                        <p>
                          Receipt confirmation:{' '}
                          {fulfillment.receiptConfirmedAt
                            ? `Confirmed ${formatDate(fulfillment.receiptConfirmedAt)}`
                            : 'Not confirmed'}
                        </p>
                      </div>

                      {delivered && !fulfillment.receiptConfirmedAt && (
                        <button
                          type="button"
                          onClick={() => void confirmReceipt(fulfillment.id)}
                          disabled={actionBusy !== null}
                          className={`${buttonClass} mt-3`}
                        >
                          {actionBusy === `receipt:${fulfillment.id}`
                            ? 'Confirming...'
                            : 'Confirm receipt'}
                        </button>
                      )}

                      {existingCase && (
                        <div className="mt-3 rounded-lg border border-[#D5DEEA] bg-[#F8FAFC] p-3">
                          <p className="text-sm font-semibold text-[#08205B]">
                            Complaint status: {readableStatus(existingCase.status)}
                          </p>
                          <p className="mt-1 text-sm text-slate-600">
                            Reason: {readableStatus(existingCase.reason)}
                          </p>
                          {existingCase.returnRequested && (
                            <p className="mt-1 text-sm text-slate-600">
                              Return requested: Yes
                            </p>
                          )}
                          {existingCase.returnAuthorizedAt && (
                            <p className="mt-1 text-sm text-slate-600">
                              Return authorized: {formatDate(existingCase.returnAuthorizedAt)}
                            </p>
                          )}
                          {existingCase.returnDispatchDeadlineAt && (
                            <p className="mt-1 text-sm font-semibold text-[#08205B]">
                              Return dispatch deadline: {formatDate(existingCase.returnDispatchDeadlineAt)}
                            </p>
                          )}
                          <p className="mt-2 text-xs text-slate-500">
                            Complaint submitted {formatDate(existingCase.submittedAt)}.
                            CHIMZO must review the case before a return is authorized.
                          </p>
                        </div>
                      )}

                      {delivered && !deadlinePassed && !openCase && (
                        <div className="mt-4 rounded-xl border border-[#E8EEF6] p-4">
                          <h4 className="font-semibold text-[#08205B]">
                            Report a problem with this shipment
                          </h4>

                          <label className="mt-3 block text-sm font-semibold text-[#334155]">
                            Reason
                            <select
                              value={caseReason}
                              onChange={(event) => setCaseReason(event.target.value as typeof caseReason)}
                              disabled={actionBusy !== null}
                              className="mt-1 min-h-10 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm"
                            >
                              <option value="NOT_AS_DESCRIBED">Item not as described</option>
                              <option value="DAMAGED">Item damaged</option>
                              <option value="MISSING_ITEMS">Missing items</option>
                              <option value="WRONG_ITEM">Wrong item received</option>
                              <option value="OTHER">Other</option>
                            </select>
                          </label>

                          <label className="mt-3 block text-sm font-semibold text-[#334155]">
                            Describe the problem
                            <textarea
                              value={caseDescription}
                              onChange={(event) => setCaseDescription(event.target.value)}
                              maxLength={2000}
                              rows={4}
                              disabled={actionBusy !== null}
                              placeholder="Explain what happened with this delivery..."
                              className="mt-1 w-full rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm"
                            />
                          </label>

                          <label className="mt-3 flex items-start gap-2 text-sm text-[#334155]">
                            <input
                              type="checkbox"
                              checked={returnRequested}
                              onChange={(event) => setReturnRequested(event.target.checked)}
                              disabled={actionBusy !== null}
                              className="mt-1"
                            />
                            I am requesting a return of the item.
                          </label>

                          <button
                            type="button"
                            onClick={() => void submitFulfillmentCase(fulfillment.id)}
                            disabled={actionBusy !== null || !caseDescription.trim()}
                            className={`${buttonClass} mt-4`}
                          >
                            {actionBusy === `case:${fulfillment.id}`
                              ? 'Submitting...'
                              : 'Submit complaint'}
                          </button>
                        </div>
                      )}

                      {delivered && deadlinePassed && !existingCase && (
                        <p className="mt-3 text-sm text-slate-500">
                          The complaint inspection period has ended. Contact CHIMZO support
                          if you need further assistance.
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <div className="mt-6 flex flex-wrap gap-3">
            <Link href={ordersPath} className={buttonClass}>Back to My Orders</Link>
            <Link href="/marketplace" className={secondaryButtonClass}>Continue shopping</Link>
          </div>
        </>
      ) : null}
    </section>
  );
}
