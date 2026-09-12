import Link from 'next/link';
import { ShoppingBag } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * The cart.
 *
 * This page used to render a basket assembled from `src/data/menu.ts` —
 * two jollof, a zobo and a peppered snail, for a customer who had never tapped
 * anything. Those fixtures are gone with the rest of the catalogue, and the
 * real cart is Nneka's slice: `01-CONTRACT.md` §3.2 puts it in `localStorage`,
 * keyed per vendor, priced by the server at checkout.
 *
 * So until that lands this page tells the truth, which is that the cart is
 * empty. See `05-REQUESTS.md` — [chinaza -> nneka].
 */
export default function CartPage() {
  return (
    <div className="mx-auto max-w-2xl px-5 py-16 text-center md:px-8">
      <div className="mx-auto grid h-20 w-20 place-items-center rounded-3xl bg-cream-100 text-ink-faint">
        <ShoppingBag className="h-9 w-9" strokeWidth={1.5} />
      </div>
      <h1 className="mt-4 font-display text-2xl font-bold text-ink">Your cart is empty</h1>
      <p className="mt-2 text-sm text-ink-muted">
        Browse the stalls open near you and add what you need.
      </p>
      <Link href="/" className="mt-6 inline-flex">
        <Button>Browse vendors</Button>
      </Link>
    </div>
  );
}
