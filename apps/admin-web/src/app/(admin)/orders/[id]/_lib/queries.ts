import 'server-only';

import { createServerClient } from '@errand/api-client/server';
import type {
  DispatchAttemptRow,
  DispatchOfferRow,
  OrderItemRow,
  OrderTimelineRow,
} from '@/components/orders/types';

export interface OrderDetailData {
  timeline: OrderTimelineRow[];
  items: OrderItemRow[];
  attempts: DispatchAttemptRow[];
  offers: DispatchOfferRow[];
  /** Non-fatal read failures — the page renders, the affected card says so. */
  errors: { timeline?: string; items?: string; dispatch?: string };
}

/**
 * Everything under the order header, in one round trip. Each piece degrades on its own:
 * a broken timeline read should not take the money breakdown down with it.
 */
export async function loadOrderDetail(orderId: string): Promise<OrderDetailData> {
  const sb = await createServerClient();

  const [timelineRes, itemsRes, attemptsRes, offersRes] = await Promise.all([
    sb
      .from('admin_order_timeline')
      .select('*')
      .eq('order_id', orderId)
      .order('created_at', { ascending: true })
      .limit(200),
    sb
      .from('order_items')
      .select('*')
      .eq('order_id', orderId)
      .order('created_at', { ascending: true }),
    sb
      .from('admin_dispatch_attempts')
      .select('*')
      .eq('order_id', orderId)
      .order('created_at', { ascending: false })
      .limit(20),
    sb
      .from('admin_dispatch_offers')
      .select('*')
      .eq('order_id', orderId)
      .order('offered_at', { ascending: false })
      .limit(50),
  ]);

  const errors: OrderDetailData['errors'] = {};
  if (timelineRes.error) errors.timeline = timelineRes.error.message;
  if (itemsRes.error) errors.items = itemsRes.error.message;
  if (attemptsRes.error || offersRes.error) {
    errors.dispatch = (attemptsRes.error ?? offersRes.error)?.message;
  }

  return {
    timeline: (timelineRes.data ?? []) as OrderTimelineRow[],
    items: (itemsRes.data ?? []) as OrderItemRow[],
    attempts: (attemptsRes.data ?? []) as DispatchAttemptRow[],
    offers: (offersRes.data ?? []) as DispatchOfferRow[],
    errors,
  };
}
