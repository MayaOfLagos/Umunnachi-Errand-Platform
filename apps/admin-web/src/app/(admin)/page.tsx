import Link from 'next/link';
import type { Route } from 'next';
import { Activity, Bike, ClipboardList, Coins, Receipt, Timer, ArrowRight } from 'lucide-react';
import { AdminHeader } from '@/components/admin-header';
import { InfoHint } from '@/components/admin/info-hint';
import { StatCard } from '@/components/stat-card';
import { OrdersByHourChart } from '@/components/charts/orders-by-hour-chart';
import { RevenueTrendChart } from '@/components/charts/revenue-trend-chart';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { createServerClient } from '@errand/api-client/server';
import type { Database } from '@errand/db-types';
import { formatMinutes, formatNaira, formatNumber, formatRelativeTime } from '@/lib/format';
import { formatPct } from '@/components/money/ledger-labels';
import { eventLabel, eventTone } from '@/lib/order-events';

type Views = Database['public']['Views'];
type Kpis = Views['admin_dashboard_kpis']['Row'];
type MoneyKpis = Views['admin_money_kpis']['Row'];
type HourRow = Views['admin_orders_by_hour_today']['Row'];
type RevenueRow = Views['admin_revenue_last_7_days']['Row'];
type TxRow = Views['admin_recent_transactions']['Row'];
type ActivityRow = Views['admin_recent_activity']['Row'];

async function loadDashboard() {
  const sb = await createServerClient();
  const [kpis, money, hours, revenue, transactions, activity] = await Promise.all([
    sb.from('admin_dashboard_kpis').select('*').single(),
    sb.from('admin_money_kpis').select('*').maybeSingle(),
    sb.from('admin_orders_by_hour_today').select('*'),
    sb.from('admin_revenue_last_7_days').select('*'),
    sb.from('admin_recent_transactions').select('*').limit(8),
    sb.from('admin_recent_activity').select('*').limit(8),
  ]);
  const errors = [kpis, money, hours, revenue, transactions, activity]
    .map((r) => r.error?.message)
    .filter(Boolean) as string[];
  return {
    kpis: (kpis.data ?? null) as Kpis | null,
    money: (money.data ?? null) as MoneyKpis | null,
    hours: (hours.data ?? []) as HourRow[],
    revenue: (revenue.data ?? []) as RevenueRow[],
    transactions: (transactions.data ?? []) as TxRow[],
    activity: (activity.data ?? []) as ActivityRow[],
    errors,
  };
}

const CREDIT_TYPES = new Set(['fund', 'refund', 'referral_credit', 'tip']);

export default async function DashboardPage() {
  const { kpis, money, hours, revenue, transactions, activity, errors } = await loadDashboard();

  // `admin_dashboard_kpis.revenue_today_kobo` is sum(orders.total_kobo) and always
  // was — gross order value, most of which belongs to a vendor and a rider. It is
  // still read here, but it is labelled for what it is and Errand's own earnings
  // sit beside it. The two are about six times apart on the seeded data.
  const gmvToday = money?.gmv_today_kobo ?? kpis?.revenue_today_kobo ?? 0;
  const gmvYesterday = money?.gmv_yesterday_kobo ?? kpis?.revenue_yesterday_kobo ?? 0;
  const gmvDelta = gmvToday - gmvYesterday;
  const earnToday = money?.earnings_today_kobo ?? 0;
  const earnYesterday = money?.earnings_yesterday_kobo ?? 0;
  const earnDelta = earnToday - earnYesterday;
  const ordersToday = hours.reduce((s, h) => s + (h.orders ?? 0), 0);

  return (
    <>
      <AdminHeader crumbs={[{ label: 'Overview' }, { label: 'Dashboard' }]} />

      <div className="flex flex-1 flex-col gap-4 p-4 md:gap-6 md:p-6">
        {errors.length > 0 && (
          <Card className="border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/20">
            <CardHeader>
              <CardTitle className="text-amber-900 dark:text-amber-100">
                Some dashboard queries failed
              </CardTitle>
              <CardDescription className="text-amber-800 dark:text-amber-200">
                {errors[0]} — run <code className="font-mono">supabase db push</code> then{' '}
                <code className="font-mono">pnpm db:types</code>.
              </CardDescription>
            </CardHeader>
          </Card>
        )}

        {/* The money row — two figures that must never be confused ------- */}
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-medium">Today&rsquo;s money</h2>
            <InfoHint label="Gross value versus Errand earnings">
              <strong>Gross value</strong> is what customers paid: the basket, the delivery and the
              fee. Most of it belongs to the vendor and the rider and simply passes through.{' '}
              <strong>Errand earnings</strong> is the platform ledger — commission, subscriptions
              and fees, less refunds and incentives. Reading the first as revenue overstates the
              business by the whole of its suppliers&rsquo; income.
            </InfoHint>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <StatCard
              title="Gross value today"
              value={formatNaira(gmvToday)}
              hint={`${gmvDelta >= 0 ? '+' : '−'}${formatNaira(Math.abs(gmvDelta))} vs yesterday · customers' money`}
              trend={gmvDelta >= 0 ? 'up' : 'down'}
              icon={Receipt}
              href={'/orders-all' as Route}
              hrefLabel="View orders"
            />
            <StatCard
              title="Errand earnings today"
              value={formatNaira(earnToday)}
              hint={
                money
                  ? `${earnDelta >= 0 ? '+' : '−'}${formatNaira(Math.abs(earnDelta))} vs yesterday · ${formatPct(money.take_rate_30d_pct, 1)} of gross over 30 days`
                  : 'Platform ledger'
              }
              trend={earnDelta >= 0 ? 'up' : 'down'}
              icon={Coins}
              href={'/revenue' as Route}
              hrefLabel="Break it down"
            />
          </div>
        </div>

        {/* Stat widgets ------------------------------------------------- */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <StatCard
            title="Active orders"
            value={formatNumber(kpis?.active_orders)}
            hint={`${formatNumber(kpis?.delivered_today)} delivered today`}
            icon={ClipboardList}
            href={'/orders' as Route}
            hrefLabel="View live orders"
          />
          <StatCard
            title="Runners online"
            value={formatNumber(kpis?.runners_online)}
            hint={`${formatNumber(kpis?.runners_delivering)} on delivery`}
            icon={Bike}
            href={'/runners' as Route}
            hrefLabel="View runners"
          />
          <StatCard
            title="Avg delivery time"
            value={formatMinutes(kpis?.avg_delivery_minutes)}
            hint={`${formatNumber(kpis?.vendors_open)} vendors open`}
            icon={Timer}
            href={'/orders-all' as Route}
            hrefLabel="View all orders"
          />
        </div>

        {/* Charts ------------------------------------------------------- */}
        <div className="grid gap-4 md:gap-6 lg:grid-cols-5">
          <Card className="lg:col-span-3">
            <CardHeader>
              <CardTitle>Orders by hour</CardTitle>
              <CardDescription>
                {ordersToday === 0
                  ? 'No orders yet today'
                  : `${ordersToday} orders today · Africa/Lagos`}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <OrdersByHourChart
                data={hours.map((h) => ({ hour: h.hour ?? 0, orders: h.orders ?? 0 }))}
              />
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2">
                Gross value · last 7 days
                <InfoHint label="About this chart">
                  Delivered orders at what the customer paid, by delivery date. This is volume
                  through the platform, not income — Errand&rsquo;s own earnings are on the Revenue
                  page.
                </InfoHint>
              </CardTitle>
              <CardDescription>Delivered orders, by delivery date</CardDescription>
            </CardHeader>
            <CardContent>
              <RevenueTrendChart
                data={revenue.map((r) => ({
                  day: String(r.day),
                  revenue_kobo: r.revenue_kobo ?? 0,
                  orders: r.orders ?? 0,
                }))}
              />
            </CardContent>
          </Card>
        </div>

        {/* Tables ------------------------------------------------------- */}
        <div className="grid gap-4 md:gap-6 lg:grid-cols-2">
          <Card className="gap-0 py-0">
            <CardHeader className="border-b py-4">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>Recent transactions</CardTitle>
                  <CardDescription>Wallet movements across all users</CardDescription>
                </div>
                <Link
                  href={'/payments' as Route}
                  className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-xs font-medium"
                >
                  All <ArrowRight className="size-3.5" />
                </Link>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {transactions.length === 0 ? (
                <EmptyState icon={<Receipt />} message="No transactions yet" />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>User</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                      <TableHead className="text-right">When</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {transactions.map((t) => {
                      const credit = CREDIT_TYPES.has(t.type ?? '');
                      return (
                        <TableRow key={t.id}>
                          <TableCell>
                            <div className="font-medium">{t.user_name ?? '—'}</div>
                            <div className="text-muted-foreground text-xs">
                              {t.order_ref ? `#${t.order_ref}` : (t.user_phone ?? '')}
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className="capitalize">
                              {(t.type ?? '').replace('_', ' ')}
                            </Badge>
                          </TableCell>
                          <TableCell
                            className={`text-right font-mono tabular-nums ${credit ? 'text-emerald-700' : ''}`}
                          >
                            {credit ? '+' : '−'}
                            {formatNaira(t.amount_kobo)}
                          </TableCell>
                          <TableCell className="text-muted-foreground text-right text-xs">
                            {formatRelativeTime(t.created_at)}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          <Card className="gap-0 py-0">
            <CardHeader className="border-b py-4">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>Recent activity</CardTitle>
                  <CardDescription>Order lifecycle events as they happen</CardDescription>
                </div>
                <Link
                  href={'/orders' as Route}
                  className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-xs font-medium"
                >
                  All <ArrowRight className="size-3.5" />
                </Link>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {activity.length === 0 ? (
                <EmptyState icon={<Activity />} message="No activity yet" />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Event</TableHead>
                      <TableHead>Order</TableHead>
                      <TableHead>By</TableHead>
                      <TableHead className="text-right">When</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {activity.map((e) => (
                      <TableRow key={e.id}>
                        <TableCell>
                          <Badge variant={eventTone(e.type ?? '')}>
                            {eventLabel[e.type ?? ''] ?? e.type}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Link
                            href={`/orders/${e.order_id}` as Route}
                            className="font-mono text-xs hover:underline"
                          >
                            #{e.order_ref}
                          </Link>
                          <div className="text-muted-foreground text-xs">
                            {formatNaira(e.order_total_kobo)}
                          </div>
                        </TableCell>
                        <TableCell className="text-sm">{e.actor_name ?? 'System'}</TableCell>
                        <TableCell className="text-muted-foreground text-right text-xs">
                          {formatRelativeTime(e.created_at)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}

function EmptyState({ icon, message }: { icon: React.ReactNode; message: string }) {
  return (
    <div className="flex flex-col items-center gap-2 p-10 text-center">
      <div className="bg-muted text-muted-foreground grid size-10 place-items-center rounded-full [&>svg]:size-5">
        {icon}
      </div>
      <p className="text-muted-foreground text-sm">{message}</p>
    </div>
  );
}
