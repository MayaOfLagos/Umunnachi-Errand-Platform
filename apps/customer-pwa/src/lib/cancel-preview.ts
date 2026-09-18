import 'server-only';

/**
 * What cancelling this order would pay, and to whom — asked of the server.
 *
 * `customer_cancel_preview(_order_id)` (cancel-split build D3,
 * `20260917000010`) is the only source. It runs `order__cancel_split`, the same
 * function `customer_cancel_order` pays with, and `order__cancel_refusal`, the
 * same rule it refuses with, so the drawer quotes exactly what the tap will do.
 * The customer is resolved from the JWT and an order that is not theirs is
 * refused. Nothing is computed here: an error means no preview, and no preview
 * means the page offers no drawer rather than one quoting a number nobody
 * decided.
 */
import { createServerClient } from '@errand/api-client/server';
import { parseCancelPreview, type CancelPreview } from '@/lib/order-care';

export async function getCancelPreview(orderId: string): Promise<CancelPreview | null> {
  const sb = await createServerClient();
  const { data, error } = await sb.rpc('customer_cancel_preview', { _order_id: orderId });
  if (error) return null;
  return parseCancelPreview(data);
}
