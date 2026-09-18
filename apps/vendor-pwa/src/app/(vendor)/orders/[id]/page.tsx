import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { createServerClient } from '@errand/api-client/server';
import { LockedState } from '@/components/ahia/gate';
import { OrderDetailView } from '@/components/orders/order-detail-view';
import { featureLock, getVendorContext } from '@/lib/vendor';

interface PageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const sb = await createServerClient();
  const { data } = await sb.from('vendor_order_detail').select('ref').eq('id', id).maybeSingle();
  return { title: data?.ref ? `Order #${data.ref}` : 'Order' };
}

export default async function OrderDetailPage({ params }: PageProps) {
  const lock = await featureLock('orders');
  if (lock) return <LockedState feature="orders" reason={lock.reason} />;

  const { id } = await params;
  const ctx = await getVendorContext();
  const sb = await createServerClient();

  const { data: order } = await sb
    .from('vendor_order_detail')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (!order?.id) notFound();

  const cancelCreditKobo = (order.status ?? '').startsWith('cancelled')
    ? await stallCancelCredit(sb, order.id)
    : null;

  return (
    <OrderDetailView
      order={order}
      feePct={ctx?.entitlements?.fee_pct ?? null}
      cancelCreditKobo={cancelCreditKobo}
      isKitchen={(ctx?.vendor?.category ?? 'food') === 'food'}
    />
  );
}

/**
 * What a cancellation paid this stall, read from the stall's own wallet.
 *
 * Owner decision, 2026-09-17: when a customer (or Errand) cancels a paid order
 * the stall had already started, the stall is paid for the food it prepared,
 * as one `earning` credit keyed `cancel-vendor:<order_id>`. The key is the
 * contract, so this reads that one row and nothing else — no arithmetic, and no
 * guessing from the refund. `wallet_tx_self_read` scopes it to the signed-in
 * owner's wallet, so a staff member who is not the owner reads nothing and the
 * card says nothing about money it cannot see. Null: no credit was written.
 */
async function stallCancelCredit(
  sb: Awaited<ReturnType<typeof createServerClient>>,
  orderId: string,
): Promise<number | null> {
  const { data } = await sb
    .from('wallet_transactions')
    .select('amount_kobo, direction')
    .eq('related_order_id', orderId)
    .eq('idempotency_key', `cancel-vendor:${orderId}`)
    .eq('status', 'completed')
    .maybeSingle();
  if (!data) return null;
  return data.direction === '-' ? -data.amount_kobo : data.amount_kobo;
}
