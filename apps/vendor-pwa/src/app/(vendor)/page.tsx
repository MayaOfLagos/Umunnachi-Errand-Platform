import type { Metadata } from 'next';
import type { Route } from 'next';
import Link from 'next/link';
import { ClipboardListIcon, StarIcon, TimerIcon, WalletIcon } from 'lucide-react';
import { createServerClient } from '@errand/api-client/server';
import { Button } from '@/components/ui/button';
import { Money } from '@/components/ahia/display';
import { RelativeTime } from '@/components/ahia/display-client';
import { MarketDayHero } from '@/components/ahia/market-day-hero';
import { StatCard } from '@/components/ahia/stat-card';
import { EmptyState } from '@/components/ahia/states';
import { StatusBadge } from '@/components/ahia/status-badge';
import {
  Card,
  CardActions,
  CardHeader,
  CardMeta,
  CardTitle,
  Rows,
} from '@/components/ahia/surface';
import { count, formatNaira, formatNumber, formatSeconds } from '@/lib/format';
import { getVendorContext } from '@/lib/vendor';

export const metadata: Metadata = { title: 'Today' };

/**
 * Placeholder Today page from the shell build — enough to make `/` look finished while
 * Tobi builds the real dashboard (hero, cards, charts, queue). Tobi: replace this file.
 */
export default async function TodayPage() {
  const ctx = await getVendorContext();
  const vendorId = ctx?.vendor?.id ?? '';
  const sb = await createServerClient();

  const [{ data: today }, { data: pending }] = await Promise.all([
    sb.from('vendor_dashboard_today').select('*').eq('vendor_id', vendorId).limit(1).maybeSingle(),
    sb
      .from('orders')
      .select('id, ref, total_kobo, placed_at, status')
      .eq('vendor_id', vendorId)
      .eq('status', 'vendor_pending')
      .order('placed_at', { ascending: true })
      .limit(6),
  ]);

  const waiting = today?.pending_count ?? pending?.length ?? 0;
  const attention =
    waiting > 0
      ? `${count(waiting, 'order')} waiting for you${today?.oldest_pending_at ? ' — the oldest is getting cold' : ''}.`
      : undefined;

  return (
    <div className="flex flex-col gap-6 pt-2 md:pt-4">
      <MarketDayHero marketDay={today?.market_day} attention={attention} />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          title="Orders today"
          value={formatNumber(today?.orders_today)}
          hint={
            today?.orders_yesterday != null
              ? `${formatNumber(today.orders_yesterday)} yesterday`
              : undefined
          }
          trend={
            today?.orders_today != null && today?.orders_yesterday != null
              ? today.orders_today >= today.orders_yesterday
                ? 'up'
                : 'down'
              : undefined
          }
          icon={ClipboardListIcon}
          href={'/orders' as Route}
          hrefLabel="Open orders"
        />
        <StatCard
          title="Sales today"
          value={formatNaira(today?.revenue_today_kobo)}
          hint={
            today?.revenue_yesterday_kobo != null
              ? `${formatNaira(today.revenue_yesterday_kobo)} yesterday`
              : 'Delivered orders only'
          }
          icon={WalletIcon}
          tone="good"
          href={'/wallet' as Route}
          hrefLabel="Open wallet"
        />
        <StatCard
          title="Waiting for you"
          value={formatNumber(waiting)}
          hint={
            today?.avg_accept_seconds_7d != null
              ? `You answer in ${formatSeconds(today.avg_accept_seconds_7d)} on average`
              : 'Accept within the timer'
          }
          icon={TimerIcon}
          tone={waiting > 0 ? 'warn' : 'accent'}
        />
        <StatCard
          title="Rating"
          value={today?.rating_avg != null ? today.rating_avg.toFixed(1) : '—'}
          hint={today?.rating_count ? `${count(today.rating_count, 'rating')}` : 'No ratings yet'}
          icon={StarIcon}
          href={'/ratings' as Route}
          hrefLabel="See ratings"
        />
      </div>

      <Card as="section">
        <CardHeader>
          <div>
            <CardTitle>Waiting for you</CardTitle>
            <CardMeta>Oldest first. Accept or decline before the timer runs out.</CardMeta>
          </div>
          <CardActions>
            <Button asChild variant="outline" size="sm">
              <Link href={'/orders' as Route}>All orders</Link>
            </Button>
          </CardActions>
        </CardHeader>
        {pending && pending.length > 0 ? (
          <Rows>
            {pending.map((o) => (
              <Link
                key={o.id}
                href={`/orders/${o.id}` as Route}
                className="rounded-control hover:bg-accent-soft/50 -mx-2 flex items-center gap-3 px-2 transition-colors"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-semibold">#{o.ref}</span>
                  <span className="text-text-muted block text-[12.5px]">
                    Placed <RelativeTime value={o.placed_at} />
                  </span>
                </span>
                <StatusBadge kind="order" value={o.status} size="sm" />
                <Money kobo={o.total_kobo} className="text-[14px] font-semibold" />
              </Link>
            ))}
          </Rows>
        ) : (
          <EmptyState
            variant="inline"
            size="sm"
            icon={ClipboardListIcon}
            title="No orders waiting"
            description={
              ctx?.vendor?.isOpen
                ? 'New orders land here the moment a customer places one.'
                : 'Open the stall and customers can start ordering.'
            }
          />
        )}
      </Card>
    </div>
  );
}
