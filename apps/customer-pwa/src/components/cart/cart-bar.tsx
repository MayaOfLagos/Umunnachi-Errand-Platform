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

const HIDE_ON = ['/cart', '/checkout', '/login'];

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
          <span className="text-sm font-semibold">
            {items} item{items === 1 ? '' : 's'}
            {carts.length > 1 ? ` · ${carts.length} carts` : ''}
          </span>
        </span>
        <span className="font-display text-sm font-bold">View cart</span>
      </Link>
    </div>
  );
}
