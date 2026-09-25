/**
 * Reading the customer's own orders.
 *
 * Everything here goes through `customer_orders` / `customer_order_detail`
 * (`20260912000005_order_tracking.sql`), which are `security_invoker` views
 * over `orders`. RLS is what scopes them: `orders_customer_read` is
 * `customer_id = auth.uid()`, so an order that is not yours does not come back
 * as forbidden — it does not come back at all. There is no customer id
 * parameter anywhere in this file on purpose.
 *
 * CACHING. `cache()` from React collapses the layout's call and the page's call
 * into one per request and dies with the request, so there is nothing to
 * invalidate and nothing can go stale. There is deliberately **no** data cache
 * on top of it (no `unstable_cache`, no `revalidate`): an order in flight
 * changes every couple of minutes and a customer looking at a stale status is
 * the one thing this screen must never do. Freshness comes from realtime —
 * `orders` and `order_events` are both in the `supabase_realtime` publication —
 * not from a shorter TTL. The same reasoning is written down for the admin and
 * vendor apps.
 *
 * THE ROW TYPES. `pnpm db:types` knows both views, so the queries below are
 * checked against the real schema — a renamed column is a compile error. The
 * interfaces are still written out by hand because a generated view row types
 * every column `| null`: Postgres cannot prove non-nullness through a view, so
 * `ref`, `total_kobo` and `stage` all arrive as maybe-null and every render site
 * would have to defend against a null it can never receive. The view's own
 * definition is the guarantee, and the cast at each query is where that
 * guarantee is asserted once instead of forty times.
 */
import { cache } from 'react';
import { createServerClient } from '@errand/api-client/server';

export type OrderStage =
  | 'awaiting_payment'
  | 'placed'
  | 'preparing'
  | 'finding_rider'
  | 'delivering'
  | 'delivered'
  | 'disputed'
  | 'no_rider'
  | 'cancelled';

export type OrderStatus =
  | 'created'
  | 'vendor_pending'
  | 'vendor_accepted'
  | 'preparing'
  | 'ready_for_pickup'
  | 'runner_offered'
  | 'runner_accepted'
  | 'picked_up'
  | 'en_route'
  | 'delivered'
  | 'cancelled_by_customer'
  | 'cancelled_by_vendor'
  | 'cancelled_by_admin'
  | 'failed_no_runner'
  | 'disputed';

export type OrderType = 'vendor_order' | 'custom_errand' | 'diaspora';

/** One row of `public.customer_orders`. */
export interface OrderRow {
  id: string;
  ref: string;
  type: OrderType;
  status: OrderStatus;
  stage: OrderStage;
  currency: string;
  vendor_id: string | null;
  vendor_name: string | null;
  vendor_slug: string | null;
  vendor_category: 'food' | 'groceries' | 'pharmacy' | 'other' | null;
  vendor_logo_url: string | null;
  runner_id: string | null;
  items_count: number;
  units_count: number;
  items_summary: string | null;
  subtotal_kobo: number;
  delivery_fee_kobo: number;
  service_fee_kobo: number;
  tip_kobo: number;
  total_kobo: number;
  refunded_kobo: number;
  dropoff_label: string | null;
  dropoff_address: string | null;
  distance_meters: number | null;
  eta_minutes: number | null;
  placed_at: string;
  accepted_at: string | null;
  ready_at: string | null;
  picked_up_at: string | null;
  delivered_at: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  updated_at: string;
  is_active: boolean;
  last_event_type: string | null;
  last_event_at: string | null;
  my_runner_stars: number | null;
  can_rate: boolean;
  can_tip: boolean;
}

/** One line of the order, snapshotted when it was placed. */
export interface OrderLine {
  id: string;
  name: string;
  qty: number;
  unit: string | null;
  unit_price_kobo: number;
  subtotal_kobo: number;
  notes: string | null;
  source_type: 'menu_item' | 'inventory_item' | 'custom';
}

/** One entry of the timeline, from `order_events`. */
export interface OrderEvent {
  id: string;
  type: string;
  created_at: string;
  actor_role: 'system' | 'customer' | 'runner' | 'vendor';
  eta_minutes: number | null;
  reason: string | null;
}

/** One row of `public.customer_order_detail`. */
export interface OrderDetailRow extends OrderRow {
  notes_for_vendor: string | null;
  notes_for_runner: string | null;
  dropoff_address_line1: string | null;
  dropoff_address_line2: string | null;
  pickup_lat: number | null;
  pickup_lng: number | null;
  dropoff_lat: number | null;
  dropoff_lng: number | null;
  pickup_code: string | null;
  paid_with: string;
  payment_status: string | null;
  runner_name: string | null;
  runner_phone: string | null;
  runner_vehicle: 'motorcycle' | 'bicycle' | 'car' | 'foot' | null;
  runner_plate: string | null;
  runner_rating: number | null;
  runner_trips: number | null;
  errand_description: string | null;
  errand_photo_urls: string[] | null;
  errand_budget_kobo: number | null;
  errand_reimbursement_kobo: number | null;
  items: OrderLine[];
  events: OrderEvent[];
  rating_stars: number | null;
  rating_tags: string[] | null;
  rating_comment: string | null;
  rated_at: string | null;
  tip_paid_kobo: number | null;
  tipped_at: string | null;
}

/**
 * Every order this customer has ever placed, newest first.
 *
 * Not paginated, and that is a decision rather than an omission: the busiest
 * seeded customer has twenty orders and a market town's heaviest user will have
 * a few hundred after a year. A cursor here would be machinery in front of a
 * problem nobody has. Revisit it when somebody crosses a few hundred.
 */
export const getOrders = cache(async function getOrders(): Promise<OrderRow[]> {
  const sb = await createServerClient();
  const { data, error } = await sb
    .from('customer_orders')
    .select('*')
    .order('placed_at', { ascending: false });
  if (error) throw new Error(`customer_orders: ${error.message}`);
  // See the header: the view guarantees what a generated view row cannot.
  return (data ?? []) as unknown as OrderRow[];
});

export const getOrder = cache(async function getOrder(id: string): Promise<OrderDetailRow | null> {
  const sb = await createServerClient();
  const { data, error } = await sb
    .from('customer_order_detail')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(`customer_order_detail: ${error.message}`);
  return (data as unknown as OrderDetailRow | null) ?? null;
});

/** The one order in flight, if there is one — for the home screen's banner. */
export const getActiveOrder = cache(async function getActiveOrder(): Promise<OrderRow | null> {
  const orders = await getOrders();
  return orders.find((o) => o.is_active) ?? null;
});

export interface TipSettings {
  presetsKobo: number[];
  maxKobo: number;
  defaultKobo: number;
}

/**
 * What ships in `admin_settings`, for the one case where the rows cannot be
 * read at all. NOT a floor: an admin's `[]` and an admin's 0 are honoured.
 */
const TIP_FALLBACK: TipSettings = {
  presetsKobo: [10_000, 20_000, 50_000],
  maxKobo: 2_000_000,
  defaultKobo: 0,
};

/**
 * `orders.tip_presets_kobo`, `orders.max_tip_kobo` and `orders.tip_default_kobo`
 * from `admin_settings`, through the `admin_settings_public` view that anon and
 * authenticated may read. Falls back to the shipped defaults rather than throwing:
 * a settings read that fails should cost the customer a differently-sized tip button,
 * not the whole receipt.
 *
 * AN ADMIN'S EMPTY LIST IS AN EMPTY LIST (A-M3). `presets.length ? … : FALLBACK`
 * meant ops who cleared the presets to stop suggesting amounts got the three
 * shipped chips back instead, for ever, with no way to tell. The fallback now
 * applies only when the query itself failed — when we do not know what the
 * admin set, not when we know they set nothing.
 */
export const getTipSettings = cache(async function getTipSettings(): Promise<TipSettings> {
  const sb = await createServerClient();
  const { data, error } = await sb
    .from('admin_settings_public')
    .select('key, value')
    .in('key', ['orders.tip_presets_kobo', 'orders.max_tip_kobo', 'orders.tip_default_kobo']);
  if (error || !data) return TIP_FALLBACK;

  const byKey = new Map(data.map((r) => [r.key as string, r.value]));
  const rawPresets = byKey.get('orders.tip_presets_kobo');
  const rawMax = byKey.get('orders.max_tip_kobo');
  const rawDefault = byKey.get('orders.tip_default_kobo');

  return {
    presetsKobo: Array.isArray(rawPresets)
      ? rawPresets.filter((n): n is number => typeof n === 'number' && n > 0)
      : TIP_FALLBACK.presetsKobo,
    // 0 is a ceiling of nothing — "tipping is off" — and it is honoured; only a
    // value that is not a number means the row could not be read.
    maxKobo: typeof rawMax === 'number' && rawMax >= 0 ? rawMax : TIP_FALLBACK.maxKobo,
    defaultKobo: typeof rawDefault === 'number' && rawDefault >= 0 ? rawDefault : 0,
  };
});
