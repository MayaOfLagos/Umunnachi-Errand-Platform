import 'server-only';

/**
 * STUB — DELETE WHEN `customer_cancel_preview` IS ON THE DATABASE.
 *
 * Used only while the RPC answers "no such function" (PGRST202), so the drawer
 * can be built and screenshotted before the Split-DB agent's migrations land.
 * It is the brief's table (`docs/cancel-split-build/00-BRIEF.md`) typed out
 * once, returning the RPC's own JSON shape through the same parser. It reads
 * the delivery fee as the rider's trip share (the customer view carries no
 * `runner_fee_kobo`) and assumes no earlier refund. Never trusted for money:
 * `customer_cancel_order` pays whatever the server decides.
 */
import { getPublicSettings } from '@/lib/catalogue/queries';
import { parseCancelPreview, type CancelPreview } from '@/lib/order-care';
import type { OrderDetailRow } from '@/lib/orders';

export async function stubCancelPreview(order: OrderDetailRow): Promise<CancelPreview | null> {
  const settings = await getPublicSettings();
  const policy = (settings['cancellation.refund_pct'] ?? {}) as Record<string, unknown>;
  const key =
    order.status === 'runner_offered' || order.status === 'runner_accepted'
      ? 'ready_for_pickup'
      : order.status;
  const g = Math.min(100, Math.max(0, Number(policy[key] ?? 0) || 0));

  const S = order.subtotal_kobo;
  const D = order.delivery_fee_kobo;
  const F = order.service_fee_kobo;
  const R = D;
  const paid = order.status === 'created' || order.paid_with === 'cash' ? 0 : order.total_kobo;
  const errand = order.type === 'custom_errand';
  const foodBack = errand ? S : Math.floor((S * g) / 100);

  let refund = paid;
  let vendor = 0;
  let runner = 0;
  if (paid > 0 && !['created', 'vendor_pending'].includes(order.status)) {
    if (order.status === 'runner_accepted') {
      refund = foodBack;
      runner = R;
    } else {
      refund = D + F + foodBack;
    }
    vendor = S - foodBack;
  }
  const platform = paid - refund - vendor - runner;

  return parseCancelPreview({
    stage: order.status,
    allowed: true,
    refusal: null,
    paid_kobo: paid,
    already_refunded_kobo: 0,
    refund_kobo: refund,
    vendor_kobo: vendor,
    runner_kobo: runner,
    platform_kobo: platform,
    rule: 'stub',
  });
}
