import { Suspense } from 'react';
import type { Metadata } from 'next';
import { CheckoutView } from './_components/checkout-view';
import CheckoutLoading from './loading';

export const metadata: Metadata = { title: 'Checkout — Errand' };

/**
 * The cart lives in localStorage and the vendor arrives as `?vendor=`, so
 * everything here is client side and the server has nothing to render but the
 * shell. `CheckoutView` reads `useSearchParams`, which Next requires inside a
 * Suspense boundary — the fallback is the same skeleton the route shows, so the
 * page settles once rather than twice.
 */
export default function CheckoutPage() {
  return (
    <Suspense fallback={<CheckoutLoading />}>
      <CheckoutView />
    </Suspense>
  );
}
