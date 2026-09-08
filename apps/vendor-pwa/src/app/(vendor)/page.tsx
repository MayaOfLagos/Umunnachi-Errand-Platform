import type { Metadata } from 'next';
import type { Route } from 'next';
import Link from 'next/link';
import {
  AlertTriangleIcon,
  BadgeCheckIcon,
  ClipboardListIcon,
  CreditCardIcon,
  PackageXIcon,
  StarIcon,
  TimerIcon,
  WalletIcon,
  type LucideIcon,
} from 'lucide-react';
import { createServerClient } from '@errand/api-client/server';
import { Button } from '@/components/ui/button';
import { BarsChart, TrendChart } from '@/components/ahia/chart';
import { Money } from '@/components/ahia/display';
import { RelativeTime } from '@/components/ahia/display-client';
import { Gate } from '@/components/ahia/gate';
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
import { compactNaira, count, formatNaira, formatNumber } from '@/lib/format';
import { humanize } from '@/lib/status';
import { getVendorContext } from '@/lib/vendor';

export const metadata: Metadata = { title: 'Today' };

interface Notice {
  key: string;
  icon: LucideIcon;
  tone: 'warn' | 'danger';
  text: string;
  href: Route;
}

/** `YYYY-MM-DD` (a Lagos calendar date) → the UTC instants bounding that day. Lagos runs a
 * fixed UTC+1 year-round (WAT, no DST), so a literal offset is exact — no timezone library. */
function lagosDayBounds(dateStr: string): { start: string; end: string } {
  const start = `${dateStr}T00:00:00+01:00`;
  const next = new Date(`${dateStr}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return { start, end: `${next.toISOString().slice(0, 10)}T00:00:00+01:00` };
}

const HOUR_IN_LAGOS = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  hour12: false,
  timeZone: 'Africa/Lagos',
});

export default async function TodayPage() {
  const ctx = await getVendorContext();
  const vendorId = ctx?.vendor?.id ?? '';
  const sb = await createServerClient();

  const { data: today } = await sb
    .from('vendor_dashboard_today')
    .select('*')
    .eq('vendor_id', vendorId)
    .limit(1)
    .maybeSingle();

  const dayBounds = lagosDayBounds(today?.market_date ?? new Date().toISOString().slice(0, 10));

  const [
    { data: revenue7 },
    { data: todaysOrders },
    { data: attentionOrders },
    { data: recentOrders },
  ] = await Promise.all([
    sb
      .from('vendor_revenue_last_7_days')
      .select('*')
      .eq('vendor_id', vendorId)
      .order('day', { ascending: true }),
    sb
      .from('orders')
      .select('placed_at')
      .eq('vendor_id', vendorId)
      .gte('placed_at', dayBounds.start)
      .lt('placed_at', dayBounds.end),
    sb
      .from('vendor_orders_queue')
      .select('id, ref, issue, total_kobo')
      .eq('vendor_id', vendorId)
      .eq('has_issue', true)
      .order('placed_at', { ascending: true })
      .limit(8),
    sb
      .from('vendor_orders_queue')
      .select('id, ref, status, customer_name, items_summary, total_kobo, placed_at')
      .eq('vendor_id', vendorId)
      .order('placed_at', { ascending: false })
      .limit(8),
  ]);

  const waiting = today?.pending_count ?? 0;
  const preparing = today?.preparing_count ?? 0;
  const ready = today?.ready_count ?? 0;
  const activeNow = today?.active_count ?? waiting + preparing + ready;
  const attention =
    waiting > 0
      ? `${count(waiting, 'order')} waiting for you${today?.oldest_pending_at ? ' — the oldest is getting cold' : ''}.`
      : undefined;

  // Orders by hour, today, Lagos local time.
  const hourCounts = new Array<number>(24).fill(0);
  for (const o of todaysOrders ?? []) {
    const h = Number(HOUR_IN_LAGOS.format(new Date(o.placed_at)));
    if (Number.isFinite(h)) hourCounts[h] = (hourCounts[h] ?? 0) + 1;
  }
  const firstHour = hourCounts.findIndex((n) => n > 0);
  const lastHour = hourCounts.length - 1 - [...hourCounts].reverse().findIndex((n) => n > 0);
  const hasHourlyData = firstHour !== -1;
  const hourlyRange = hasHourlyData
    ? { from: Math.max(0, firstHour - 1), to: Math.min(23, lastHour + 1) }
    : { from: 7, to: 20 };
  const hourlyData = Array.from({ length: hourlyRange.to - hourlyRange.from + 1 }, (_, i) => {
    const h = hourlyRange.from + i;
    return { label: `${h}h`, value: hourCounts[h] ?? 0 };
  });

  const revenueData = (revenue7 ?? []).map((d) => ({
    label: d.market_day ?? d.day ?? '',
    value: d.revenue_kobo ?? 0,
  }));

  const notices: Notice[] = [];
  for (const o of attentionOrders ?? []) {
    if (!o.issue) continue;
    notices.push({
      key: `order-${o.id}`,
      icon: o.issue === 'accept_overdue' || o.issue === 'disputed' ? AlertTriangleIcon : TimerIcon,
      tone: o.issue === 'accept_soon' ? 'warn' : 'danger',
      text: `Order #${o.ref} — ${humanize(o.issue)}`,
      href: `/orders/${o.id}` as Route,
    });
  }
  if ((today?.out_of_stock_count ?? 0) > 0) {
    notices.push({
      key: 'out-of-stock',
      icon: PackageXIcon,
      tone: 'danger',
      text: `${count(today!.out_of_stock_count!, 'item is', 'items are')} out of stock`,
      href: '/inventory' as Route,
    });
  }
  if ((today?.low_stock_count ?? 0) > 0) {
    notices.push({
      key: 'low-stock',
      icon: PackageXIcon,
      tone: 'warn',
      text: `${count(today!.low_stock_count!, 'item is', 'items are')} running low`,
      href: '/inventory' as Route,
    });
  }
  if ((today?.unavailable_menu_count ?? 0) > 0) {
    notices.push({
      key: 'menu-off',
      icon: PackageXIcon,
      tone: 'warn',
      text: `${count(today!.unavailable_menu_count!, 'menu item is', 'menu items are')} marked unavailable`,
      href: '/menu' as Route,
    });
  }
  if (ctx?.entitlements && !ctx.entitlements.onboarding_complete) {
    notices.push({
      key: 'onboarding',
      icon: BadgeCheckIcon,
      tone: 'warn',
      text: 'Finish onboarding to unlock every feature',
      href: '/onboarding' as Route,
    });
  }
  if (ctx?.entitlements?.lapsed) {
    notices.push({
      key: 'billing-lapsed',
      icon: CreditCardIcon,
      tone: 'danger',
      text: 'Your subscription has lapsed — renew to keep every feature',
      href: '/billing' as Route,
    });
  }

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
          title="Waiting · preparing · ready"
          value={formatNumber(activeNow)}
          hint={`${count(waiting, 'waiting', 'waiting')} · ${count(preparing, 'preparing', 'preparing')} · ${count(ready, 'ready', 'ready')}`}
          icon={TimerIcon}
          tone={waiting > 0 ? 'warn' : 'accent'}
          href={'/orders' as Route}
          hrefLabel="Open orders"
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

      <Gate feature="analytics">
        <div className="grid gap-4 lg:grid-cols-2">
          <Card as="section" className="min-w-0">
            <CardHeader>
              <div>
                <CardTitle>Sales, last 7 market days</CardTitle>
                <CardMeta>Delivered orders</CardMeta>
              </div>
            </CardHeader>
            {revenueData.some((d) => d.value > 0) ? (
              <TrendChart
                data={revenueData}
                name="Sales"
                format={compactNaira}
                tooltipFormat={formatNaira}
              />
            ) : (
              <EmptyState
                variant="inline"
                size="sm"
                icon={WalletIcon}
                title="No sales yet this week"
                description="Delivered orders build this chart day by day."
              />
            )}
          </Card>
          <Card as="section" className="min-w-0">
            <CardHeader>
              <div>
                <CardTitle>Orders by hour</CardTitle>
                <CardMeta>Today</CardMeta>
              </div>
            </CardHeader>
            {hasHourlyData ? (
              <BarsChart data={hourlyData} name="Orders" tickInterval={1} />
            ) : (
              <EmptyState
                variant="inline"
                size="sm"
                icon={ClipboardListIcon}
                title="No orders yet today"
                description="They land here the moment a customer places one."
              />
            )}
          </Card>
        </div>
      </Gate>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card as="section">
          <CardHeader>
            <div>
              <CardTitle>Needs attention</CardTitle>
              <CardMeta>Orders, stock and account notices in one place</CardMeta>
            </div>
          </CardHeader>
          {notices.length > 0 ? (
            <Rows>
              {notices.map((n) => (
                <Link
                  key={n.key}
                  href={n.href}
                  className="rounded-control hover:bg-accent-soft/50 -mx-2 flex items-center gap-3 px-2 transition-colors"
                >
                  <span
                    aria-hidden
                    className={
                      'rounded-control grid size-8 shrink-0 place-items-center ' +
                      (n.tone === 'danger'
                        ? 'bg-danger-soft text-danger'
                        : 'bg-warn-soft text-warn-ink')
                    }
                  >
                    <n.icon className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1 text-[13.5px] font-medium">{n.text}</span>
                </Link>
              ))}
            </Rows>
          ) : (
            <EmptyState
              variant="inline"
              size="sm"
              icon={BadgeCheckIcon}
              title="You're all caught up"
              description="Nothing needs your attention right now."
            />
          )}
        </Card>

        <Card as="section">
          <CardHeader>
            <div>
              <CardTitle>Recent orders</CardTitle>
              <CardMeta>Latest activity, any status</CardMeta>
            </div>
            <CardActions>
              <Button asChild variant="outline" size="sm">
                <Link href={'/orders' as Route}>All orders</Link>
              </Button>
            </CardActions>
          </CardHeader>
          {recentOrders && recentOrders.length > 0 ? (
            <Rows>
              {recentOrders.map((o) => (
                <Link
                  key={o.id}
                  href={`/orders/${o.id}` as Route}
                  className="rounded-control hover:bg-accent-soft/50 -mx-2 flex items-center gap-3 px-2 transition-colors"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-semibold">#{o.ref}</span>
                    <span className="text-text-muted block truncate text-[12.5px]">
                      {o.customer_name ?? 'Customer'} · <RelativeTime value={o.placed_at} />
                    </span>
                  </span>
                  <StatusBadge kind="order" value={o.status} size="sm" />
                  <Money kobo={o.total_kobo} className="shrink-0 text-[14px] font-semibold" />
                </Link>
              ))}
            </Rows>
          ) : (
            <EmptyState
              variant="inline"
              size="sm"
              icon={ClipboardListIcon}
              title="No orders yet"
              description={
                ctx?.vendor?.isOpen
                  ? 'New orders land here the moment a customer places one.'
                  : 'Open the stall and customers can start ordering.'
              }
            />
          )}
        </Card>
      </div>
    </div>
  );
}
