import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { OrderIssueBadge } from '@/components/orders/order-issue-badge';
import { loadOrder, loadRefundPolicy } from '@/components/orders/queries';
import {
  OrderDispatchCard,
  OrderItemsCard,
  OrderMoneyCard,
  OrderPartiesCard,
  OrderPlaceCard,
} from './_components/order-cards';
import { OrderHeaderActions } from './_components/order-header-actions';
import { OrderTimeline } from './_components/order-timeline';
import { NotesThread } from './_components/notes-thread';
import { loadOrderDetail } from './_lib/queries';

interface PageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const order = await loadOrder(id);
  return { title: order?.ref ? `#${order.ref}` : 'Order' };
}

export default async function OrderDetailPage({ params }: PageProps) {
  const { id } = await params;
  const order = await loadOrder(id);
  if (!order?.id) notFound();

  const [detail, refundPolicy] = await Promise.all([loadOrderDetail(order.id), loadRefundPolicy()]);

  return (
    <PageShell
      crumbs={[
        { label: 'Operations' },
        { label: 'Live orders', href: '/orders' },
        { label: order.ref ? `#${order.ref}` : 'Order' },
      ]}
    >
      <PageHeader
        backHref="/orders"
        backLabel="Live orders"
        title={<span className="font-mono">#{order.ref}</span>}
        badge={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge kind="order" value={order.status} dot />
            <StatusBadge kind="orderType" value={order.type} />
            <OrderIssueBadge issue={order.issue} hideWhenNone />
          </span>
        }
        meta={
          <>
            <span>
              Placed <RelativeTime value={order.placed_at} />
            </span>
            {order.village_name && <span>{order.village_name}</span>}
            {order.items_count != null && (
              <span>
                {order.items_count} item{order.items_count === 1 ? '' : 's'}
              </span>
            )}
          </>
        }
        actions={<OrderHeaderActions order={order} refundPolicy={refundPolicy} />}
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <OrderTimeline events={detail.timeline} error={detail.errors.timeline} />
          <OrderItemsCard items={detail.items} order={order} error={detail.errors.items} />
          <NotesThread orderId={order.id} orderRef={order.ref} events={detail.timeline} />
        </div>

        <div className="flex flex-col gap-4">
          <OrderPartiesCard order={order} />
          <OrderMoneyCard order={order} />
          <OrderPlaceCard order={order} />
          <OrderDispatchCard
            order={order}
            attempts={detail.attempts}
            offers={detail.offers}
            error={detail.errors.dispatch}
          />
        </div>
      </div>
    </PageShell>
  );
}
