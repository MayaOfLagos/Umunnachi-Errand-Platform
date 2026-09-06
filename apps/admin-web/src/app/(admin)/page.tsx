import Link from 'next/link';
import type { Route } from 'next';
import { Activity, Bike, ClipboardList, Receipt, Timer, TrendingUp, ArrowRight } from 'lucide-react';
import { AdminHeader } from '@/components/admin-header';
import { StatCard } from '@/components/stat-card';
import { OrdersByHourChart } from '@/components/charts/orders-by-hour-chart';
import { RevenueTrendChart } from '@/components/charts/revenue-trend-chart';
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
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

type Views = Database['public']['Views'];
type Kpis = Views['admin_dashboard_kpis']['Row'];
type HourRow = Views['admin_orders_by_hour_today']['Row'];
type RevenueRow = Views['admin_revenue_last_7_days']['Row'];
type TxRow = Views['admin_recent_transactions']['Row'];
type ActivityRow = Views['admin_recent_activity']['Row'];

async function loadDashboard() {
  const sb = await createServerClient();
  const [kpis, hours, revenue, transactions, activity] = await Promise.all([
    sb.from('admin_dashboard_kpis').select('*').single(),
    sb.from('admin_orders_by_hour_today').select('*'),
    sb.from('admin_revenue_last_7_days').select('*'),
    sb.from('admin_recent_transactions').select('*').limit(8),
    sb.from('admin_recent_activity').select('*').limit(8),
  ]);
  const errors = [kpis, hours, revenue, transactions, activity]
    .map((r) => r.error?.message)
    .filter(Boolean) as string[];
  return {
    kpis: (kpis.data ?? null) as Kpis | null,
    hours: (hours.data ?? []) as HourRow[],
    revenue: (revenue.data ?? []) as RevenueRow[],
    transactions: (transactions.data ?? []) as TxRow[],
    activity: (activity.data ?? []) as ActivityRow[],
    errors,
  };
}

const CREDIT_TYPES = new Set(['fund', 'refund', 'referral_credit', 'tip']);

const eventLabel: Record<string, string> = {
  created: 'Order placed',
  vendor_accepted: 'Vendor accepted',
  vendor_declined: 'Vendor declined',
  preparing_started: 'Preparing',
  ready_for_pickup: 'Ready for pickup',
  runner_offered: 'Runner offered',
  runner_accepted: 'Runner accepted',
  runner_declined: 'Runner declined',
  picked_up: 'Picked up',
  en_route: 'En route',
  delivered: 'Delivered',
  cancelled_by_customer: 'Cancelled by customer',
  cancelled_by_vendor: 'Cancelled by vendor',
  failed_no_runner: 'No runner found',
  refunded: 'Refunded',
  disputed: 'Disputed',
  note_added: 'Note added',
};

function eventTone(type: string): 'default' | 'secondary' | 'destructive' | 'outline' {
  if (type === 'delivered') return 'default';
  if (type.startsWith('cancelled') || type === 'failed_no_runner' || type === 'disputed')
    return 'destructive';
  if (type === 'created') return 'outline';
  return 'secondary';
}

export default async function DashboardPage() {
  const { kpis, hours, revenue, transactions, activity, errors } = await loadDashboard();

  const today = kpis?.revenue_today_kobo ?? 0;
  const yesterday = kpis?.revenue_yesterday_kobo ?? 0;
  const delta = today - yesterday;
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

        {/* Stat widgets ------------------------------------------------- */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            title="Revenue today"
            value={formatNaira(today)}
            hint={
              kpis
                ? `${delta >= 0 ? '+' : '−'}${formatNaira(Math.abs(delta))} vs yesterday`
                : undefined
            }
            trend={kpis ? (delta >= 0 ? 'up' : 'down') : undefined}
            icon={TrendingUp}
            href={'/payments' as Route}
            hrefLabel="View payments"
          />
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
                {ordersToday === 0 ? 'No orders yet today' : `${ordersToday} orders today · Africa/Lagos`}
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
              <CardTitle>Revenue · last 7 days</CardTitle>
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
                  className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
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
                            <div className="text-xs text-muted-foreground">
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
                          <TableCell className="text-right text-xs text-muted-foreground">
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
                  className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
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
                          <div className="text-xs text-muted-foreground">
                            {formatNaira(e.order_total_kobo)}
                          </div>
                        </TableCell>
                        <TableCell className="text-sm">{e.actor_name ?? 'System'}</TableCell>
                        <TableCell className="text-right text-xs text-muted-foreground">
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
      <div className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground [&>svg]:size-5">
        {icon}
      </div>
      <p className="text-sm text-muted-foreground">{message}</p>
    </div>
  );
}
