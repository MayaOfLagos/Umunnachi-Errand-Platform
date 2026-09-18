import 'server-only';

/**
 * Which of the stall's wallet rows are a cancellation's share, not a sale.
 *
 * Owner decision, 2026-09-17: when a customer or Errand cancels a paid order after
 * the stall accepted it, the stall is paid for the food it prepared, as an `earning`
 * credit keyed `cancel-vendor:<order_id>`. `vendor_wallet_ledger` labels every
 * `earning` "Order earnings" and does not carry the key, so the wallet asks
 * `wallet_transactions` — `wallet_tx_self_read` scopes it to the owner's own wallet —
 * which of the rows it is showing carry that key. The key is the contract; nothing is
 * inferred from the amount or the note.
 */
import type { createServerClient } from '@errand/api-client/server';

type Client = Awaited<ReturnType<typeof createServerClient>>;

/** Ids among `ids` (or among all of the owner's rows, when omitted) that are cancel shares. */
export async function cancelShareIds(sb: Client, ids?: readonly string[]): Promise<Set<string>> {
  if (ids && ids.length === 0) return new Set();
  let q = sb.from('wallet_transactions').select('id').like('idempotency_key', 'cancel-vendor:%');
  if (ids) q = q.in('id', [...ids]);
  const { data } = await q.limit(20_000);
  return new Set((data ?? []).map((r) => r.id));
}

/**
 * The line a cancel share reads as, in the stall's own trade. On screen the row's
 * "Cancellation" badge says the rest (and at 360 the long form was cut off);
 * `long` is for the CSV, which has no badge.
 */
export function cancelShareLabel(isKitchen: boolean, long = false): string {
  const what = isKitchen ? 'Food prepared' : 'Order prepared';
  return long ? `${what}, cancelled order` : what;
}
