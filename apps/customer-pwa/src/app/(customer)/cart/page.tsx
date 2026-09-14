import { Suspense } from 'react';
import type { Metadata } from 'next';
import { CartSkeleton, CartView } from '@/components/cart/cart-view';

export const metadata: Metadata = { title: 'Your cart · Errand' };

/**
 * The cart lives in localStorage (contract §3.2), so everything here is client
 * side and the server has nothing to render but the shell. `CartView` reads
 * `useSearchParams`, which Next requires to sit inside a Suspense boundary —
 * the fallback is the same skeleton the view shows while it reads prices from
 * the database, so the page settles once rather than twice.
 */
export default function CartPage() {
  return (
    <Suspense fallback={<CartSkeleton />}>
      <CartView />
    </Suspense>
  );
}
