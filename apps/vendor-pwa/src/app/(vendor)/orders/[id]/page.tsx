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

  return <OrderDetailView order={order} feePct={ctx?.entitlements?.fee_pct ?? null} />;
}
