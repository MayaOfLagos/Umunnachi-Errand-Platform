import { getActiveOrder } from '@/lib/orders';

/**
 * The dot on the Orders tab while an order is in flight.
 *
 * A server component on purpose: it reads through RLS like the home banner
 * does, and `getActiveOrder` is `cache()`d so the two share one query. It is
 * rendered inside a Suspense boundary by the layout, so the nav paints
 * immediately and the dot streams in — the nav never waits on the database.
 */
export async function OrdersLiveDot() {
  const order = await getActiveOrder().catch(() => null);
  if (!order) return null;
  return (
    <span
      aria-label="An order is in progress"
      className="absolute right-3.5 top-1 h-2 w-2 rounded-full bg-orange-500 ring-2 ring-white"
    />
  );
}
