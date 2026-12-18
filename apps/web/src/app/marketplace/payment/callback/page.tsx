'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';

function callbackErrorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error
    ? error.message
    : 'Unable to verify this payment.';
}

function MarketplacePaymentCallbackContent() {
  const searchParams = useSearchParams();
  const orderId = searchParams.get('orderId');
  const [status, setStatus] = useState<'LOADING' | 'SUCCESSFUL' | 'PENDING' | 'FAILED' | 'CANCELLED'>('LOADING');
  const [message, setMessage] = useState('Verifying your payment securely…');

  useEffect(() => {
    if (!orderId) {
      setStatus('FAILED');
      setMessage('The payment return link is missing the order reference.');
      return;
    }

    let active = true;
    api.verifyMarketplaceOrderPayment(orderId)
      .then((result) => {
        if (!active) return;
        const paymentStatus =
          result.payment?.state ??
          result.order.status;
        if (paymentStatus === 'SUCCESSFUL' || paymentStatus === 'PROCESSING') {
          setStatus('SUCCESSFUL');
          setMessage('Payment confirmed. Your order is now processing.');
        } else if (paymentStatus === 'FAILED' || paymentStatus === 'CANCELLED') {
          setStatus(paymentStatus);
          setMessage(
            paymentStatus === 'CANCELLED'
              ? 'Payment was cancelled. No payment was completed.'
              : 'Payment failed. Your cart and order have been preserved safely.',
          );
        } else {
          setStatus('PENDING');
          setMessage('Payment is pending confirmation. This page can be refreshed to verify again.');
        }
      })
      .catch((error: unknown) => {
        if (!active) return;
        setStatus('FAILED');
        setMessage(callbackErrorMessage(error));
      });

    return () => {
      active = false;
    };
  }, [orderId]);

  const successful = status === 'SUCCESSFUL';

  return (
    <main className="min-h-screen bg-[#F4F7FB] px-4 py-16 text-[#334155]">
      <section className="mx-auto max-w-xl rounded-2xl border border-[#E8EEF6] bg-white p-6 shadow-sm sm:p-8" role="status">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#087F70]">CHIMZO payment</p>
        <h1 className="mt-2 text-2xl font-extrabold text-[#08205B]">
          {status === 'LOADING'
            ? 'Checking payment'
            : successful
              ? 'Payment confirmed'
              : status === 'PENDING'
                ? 'Payment pending'
                : 'Payment not completed'}
        </h1>
        <p className="mt-3 text-sm text-[#64748B]">{message}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          {orderId && (
            <Link href={`/marketplace/orders/${encodeURIComponent(orderId)}`} className="inline-flex min-h-11 items-center rounded-xl bg-[#08205B] px-5 py-2.5 text-sm font-bold text-white">
              View order
            </Link>
          )}
          <Link href="/marketplace/cart" className="inline-flex min-h-11 items-center rounded-xl border border-[#CBD5E1] px-5 py-2.5 text-sm font-bold text-[#08205B]">
            Return to cart
          </Link>
        </div>
      </section>
    </main>
  );
}

export default function MarketplacePaymentCallbackPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-[#F4F7FB] px-4 py-16">
          <p className="text-center text-sm text-[#64748B]" role="status">
            Loading payment result…
          </p>
        </main>
      }
    >
      <MarketplacePaymentCallbackContent />
    </Suspense>
  );
}
