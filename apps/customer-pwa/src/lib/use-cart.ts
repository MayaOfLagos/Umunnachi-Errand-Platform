'use client';

import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { readAllCarts, readCart, subscribe, type Cart } from '@/lib/cart';

/**
 * React's view of the cart.
 *
 * `useSyncExternalStore` needs a snapshot that is referentially stable between
 * unchanged reads, and `readCart` builds a fresh object every call — returning
 * it directly is an infinite render loop. So the snapshot is a **string**: a
 * cheap serialisation of the stored value, which React can compare with `===`,
 * and the object is rebuilt with `useMemo` only when that string moves.
 *
 * The server snapshot is a constant empty marker, because the server has no
 * localStorage and must render the same empty cart every time or hydration
 * mismatches. That is also the honest answer: on the server, this customer's
 * cart genuinely is unknown.
 */

const EMPTY = '';

function cartKeyOf(cart: Cart | null): string {
  return cart ? JSON.stringify(cart) : EMPTY;
}

function allCartsKey(): string {
  return JSON.stringify(readAllCarts());
}

function serverSnapshot(): string {
  return EMPTY;
}

/** The cart for one vendor, or null when there isn't one. */
export function useCart(vendorId: string): Cart | null {
  const getSnapshot = useCallback(() => cartKeyOf(readCart(vendorId)), [vendorId]);
  const raw = useSyncExternalStore(subscribe, getSnapshot, serverSnapshot);
  return useMemo<Cart | null>(() => {
    if (!raw) return null;
    try {
      return JSON.parse(raw) as Cart;
    } catch {
      return null;
    }
  }, [raw]);
}

/** Every cart the customer has, newest first. */
export function useAllCarts(): Cart[] {
  const raw = useSyncExternalStore(subscribe, allCartsKey, serverSnapshot);
  return useMemo<Cart[]>(() => {
    if (!raw) return [];
    try {
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as Cart[]) : [];
    } catch {
      return [];
    }
  }, [raw]);
}

/**
 * True once the browser has told us what is actually in storage.
 *
 * Everything above renders an empty cart during SSR and the first client paint,
 * so a page that shows "Your cart is empty" needs to know the difference
 * between "empty" and "not asked yet" — otherwise every customer sees the empty
 * state flash before their cart appears.
 */
export function useCartReady(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
