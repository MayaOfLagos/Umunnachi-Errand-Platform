'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createBrowserClient } from '@errand/api-client/browser';
import type { Cart } from '@/lib/cart';

/**
 * What the cart costs — from the server, every time.
 *
 * `customer_price_cart` (Ifeoma, `20260912000001`) takes the `place_order`
 * payload without `payment_method` or `idempotency_key`, runs the *identical*
 * validation and pricing path, writes nothing, and returns the exact numbers
 * `place_order` is about to charge. Using it rather than adding menu prices up
 * in TypeScript is what makes the cart's total and the order's total the same
 * number by construction instead of by coincidence — and it means a cart that
 * cannot be placed cannot be shown a total either: `below_minimum_basket`,
 * `item_not_available` and `vendor_not_open` surface on the cart page rather
 * than at the Pay button.
 *
 * **It prices a delivery, so it needs a dropoff.** The cart page is reachable
 * long before a customer has saved an address, so `addressId` is allowed to be
 * null — and when it is, this hook returns no price at all rather than a
 * plausible-looking invention. The old fixture cart guessed with a hardcoded
 * service fee and the vendor's flat delivery fee; a customer who learns one
 * number on the cart page and meets a different one at checkout stops believing
 * either.
 */

export interface PricedLine {
  menu_item_id: string;
  name: string;
  qty: number;
  unit_price_kobo: number;
  line_total_kobo: number;
  note: string | null;
}

export interface CartPrice {
  lines: PricedLine[];
  lines_count: number;
  units: number;
  subtotal_kobo: number;
  delivery_fee_kobo: number;
  service_fee_kobo: number;
  tip_kobo: number;
  total_kobo: number;
  distance_meters: number | null;
  min_order_kobo: number | null;
}

export type CartPriceState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'priced'; price: CartPrice }
  | { status: 'rejected'; code: string; message: string };

/** Machine code → a sentence a customer can act on. */
export function cartPriceMessage(code: string, detail?: string | null): string {
  switch (code) {
    case 'below_minimum_basket':
      return detail
        ? `This vendor takes orders from a minimum basket — ${detail}.`
        : 'Your basket is below this vendor’s minimum.';
    case 'item_not_available':
      return 'Something in your cart has just gone off the menu.';
    case 'item_not_found':
      return 'Something in your cart is no longer on this menu.';
    case 'vendor_not_open':
      return 'This vendor is closed right now, so Errand cannot price the delivery yet.';
    case 'too_many_items':
      return detail
        ? `That is too many items for one order — ${detail}.`
        : 'That is too many items for one order.';
    case 'empty_cart':
      return 'Your cart is empty.';
    case 'dropoff_required':
    case 'address_not_found':
      return 'Pick a delivery address to see your total.';
    case 'vendor_has_no_location':
      return 'Errand does not know where this vendor is, so it cannot work out the delivery fee.';
    default:
      return 'Errand could not work out your total just now. Try again in a moment.';
  }
}

export function useCartPrice(cart: Cart | null, addressId: string | null): CartPriceState {
  const [state, setState] = useState<CartPriceState>({ status: 'idle' });
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // The lines, as a stable string. The cart object is rebuilt on every store
  // read, so depending on it directly would re-price on every render.
  const linesKey = cart
    ? JSON.stringify(cart.lines.map((l) => [l.menuItemId, l.qty, l.note ?? '']))
    : '';
  const vendorId = cart?.vendorId ?? '';

  const price = useCallback(async () => {
    if (!vendorId || !linesKey || !addressId) {
      setState({ status: 'idle' });
      return;
    }
    setState({ status: 'loading' });

    const sb = createBrowserClient();
    const items = (JSON.parse(linesKey) as [string, number, string][]).map(([id, qty, note]) => ({
      menu_item_id: id,
      qty,
      ...(note ? { note } : {}),
    }));

    const { data, error } = await sb.rpc('customer_price_cart', {
      _payload: {
        type: 'vendor_order',
        vendor_id: vendorId,
        items,
        dropoff: { address_id: addressId },
        tip_kobo: 0,
      },
    });
    if (!alive.current) return;

    if (error) {
      setState({
        status: 'rejected',
        code: error.message,
        message: cartPriceMessage(error.message, error.details),
      });
      return;
    }
    setState({ status: 'priced', price: data as unknown as CartPrice });
  }, [vendorId, linesKey, addressId]);

  useEffect(() => {
    void price();
  }, [price]);

  return state;
}
