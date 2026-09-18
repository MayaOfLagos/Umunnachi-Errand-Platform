import 'server-only';

/**
 * What cancelling this order would pay, and to whom — asked of the server.
 *
 * `customer_cancel_preview(_order_id)` (cancel-split build D3) is the only
 * source. It runs `order__cancel_split`, the same function
 * `customer_cancel_order` pays with, so the drawer quotes exactly what the tap
 * will do; the customer is resolved from the JWT and an order that is not
 * theirs is refused. Nothing is computed here.
 */
import { createServerClient } from '@errand/api-client/server';
import { parseCancelPreview, type CancelPreview } from '@/lib/order-care';
import type { OrderDetailRow } from '@/lib/orders';
import { stubCancelPreview } from '@/lib/cancel-preview.stub';

/** PostgREST's "no such function" — the preview is not on the database yet. */
function isMissingFunction(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === 'PGRST202' || error.code === '42883';
}

export async function getCancelPreview(order: OrderDetailRow): Promise<CancelPreview | null> {
  const sb = await createServerClient();
  // Cast until `pnpm db:types` knows the function; the parser owns the shape.
  const rpc = sb.rpc as unknown as (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
  const { data, error } = await rpc('customer_cancel_preview', { _order_id: order.id });
  if (isMissingFunction(error)) return stubCancelPreview(order);
  if (error) return null;
  return parseCancelPreview(data);
}
