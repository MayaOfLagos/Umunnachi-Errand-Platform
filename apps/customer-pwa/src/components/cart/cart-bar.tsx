'use client';

/**
 * The floating "View cart" bar.
 *
 * Mounted once in the customer layout rather than on the vendor page, for two
 * reasons. It keeps the cart reachable from anywhere the customer wanders off
 * to — category, search, home — which is where a cart is normally abandoned.
 * And it means the catalogue pages do not have to know the cart exists, so the
 * cart slice and the browsing slice do not have to edit the same files.
 *
 * It renders nothing at all when there is no cart, which is the common case, and
 * nothing on the pages that already show the cart.
 */

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ShoppingBag } from 'lucide-react';
import { useAllCarts, useCartReady } from '@/lib/use-cart';

/**
 * Where the bar does not belong.
 *
 * `/cart` and `/checkout` already show the cart. `/errand` is the important
 * one: the errand form pins its own "Place errand" button in exactly this slot
 * — `bottom-[calc(6rem+safe)]` — and this bar is `z-30` to that button's
 * `z-20`, so a customer with anything in a basket could not see, let alone
 * press, the only button on the screen. `/payment` is the answer the customer
 * came back from Paystack to read; a floating shortcut to a basket over it is
 * noise on the one screen that has to be read.
 */
const HIDE_ON = ['/cart', '/checkout', '/errand', '/payment', '/login'];

export function CartBar() {
  const pathname = usePathname();
  const carts = useAllCarts();
  const ready = useCartReady();

  if (!ready) return null;
  if (HIDE_ON.some((p) => pathname.startsWith(p))) return null;

  const items = carts.reduce((n, c) => n + c.lines.reduce((m, l) => m + l.qty, 0), 0);
  if (items === 0) return null;

  const single = carts.length === 1 ? carts[0]! : null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom,0px))] z-30 mx-auto max-w-lg px-5 md:bottom-6 md:max-w-md">
      <Link
        href={single ? `/cart?vendor=${single.vendorId}` : '/cart'}
        className="bg-ink shadow-float pointer-events-auto flex items-center justify-between gap-4 rounded-2xl px-4 py-3.5 text-white transition active:scale-[0.99]"
      >
        <span className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-full bg-white/15">
            <ShoppingBag className="h-4 w-4" />
          </span>
          <span className="text-body-sm font-semibold tabular-nums">
            {items} item{items === 1 ? '' : 's'}
            {carts.length > 1 ? ` · ${carts.length} carts` : ''}
          </span>
        </span>
        <span className="font-display text-body-sm font-bold">View cart</span>
      </Link>
    </div>
  );
}
