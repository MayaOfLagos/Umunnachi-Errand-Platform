import { AdminHeader } from '@/components/admin-header';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { createServerClient } from '@errand/api-client/server';
import { formatNaira, formatMinutes, formatNumber, pct } from '@/lib/format';
import { Bike, ClipboardList, Store, TrendingDown, TrendingUp, Users } from 'lucide-react';

interface KPIs {
  revenue_today_kobo: number;
  revenue_yesterday_kobo: number;
  active_orders: number;
  delivered_today: number;
  runners_online: number;
  runners_delivering: number;
  avg_delivery_minutes: number;
  vendors_open: number;
  new_customers_today: number;
}

interface TopRunner {
  user_id: string;
  display_name: string | null;
  phone: string | null;
  rating_avg: number;
  trips_today: number;
  earnings_today_kobo: number;
}

interface VillageRow {
  village_id: string;
  name: string;
  orders_today: number;
  revenue_today_kobo: number;
}

async function loadDashboardData(): Promise<{
  kpis: KPIs | null;
  topRunners: TopRunner[];
  villages: VillageRow[];
  missingSchema: boolean;
}> {
  try {
    const sb = await createServerClient();
    const [{ data: kpis }, { data: topRunners }, { data: villages }] = await Promise.all([
      sb.from('admin_dashboard_kpis' as never).select('*').single(),
      sb.from('admin_top_runners_today' as never).select('*').limit(5),
      sb.from('admin_village_heatmap' as never).select('*'),
    ]);
    return {
      kpis: (kpis as unknown as KPIs | null) ?? null,
      topRunners: (topRunners as unknown as TopRunner[]) ?? [],
      villages: (villages as unknown as VillageRow[]) ?? [],
      missingSchema: false,
    };
  } catch {
    return { kpis: null, topRunners: [], villages: [], missingSchema: true };
  }
}

export default async function DashboardPage() {
  const { kpis, topRunners, villages, missingSchema } = await loadDashboardData();

  const revenueDelta = kpis
    ? kpis.revenue_today_kobo - kpis.revenue_yesterday_kobo
    : 0;
  const revenueUp = revenueDelta >= 0;

  return (
    <>
      <AdminHeader crumbs={[{ label: 'Overview' }, { label: 'Dashboard' }]} />

      <div className="flex flex-1 flex-col gap-4 p-4 md:p-6">
        {missingSchema && (
          <Card className="border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/20">
            <CardHeader>
              <CardTitle className="text-amber-900 dark:text-amber-100">
                Schema not deployed yet
              </CardTitle>
              <CardDescription className="text-amber-800 dark:text-amber-200">
                Run <code className="font-mono">supabase db push</code> to apply migrations,
                then <code className="font-mono">pnpm db:types</code> to regenerate types. The
                dashboard views will populate automatically.
              </CardDescription>
            </CardHeader>
          </Card>
        )}

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
          <KpiCard
            label="Revenue today"
            value={formatNaira(kpis?.revenue_today_kobo)}
            deltaLabel={
              kpis
                ? `${revenueUp ? '+' : ''}${formatNaira(Math.abs(revenueDelta))} vs yesterday`
                : '—'
            }
            deltaUp={revenueUp}
            icon={<TrendingUp className="size-4" />}
          />
          <KpiCard
            label="Active orders"
            value={formatNumber(kpis?.active_orders)}
            deltaLabel={`${kpis?.delivered_today ?? 0} delivered today`}
            icon={<ClipboardList className="size-4" />}
          />
          <KpiCard
            label="Runners online"
            value={formatNumber(kpis?.runners_online)}
            deltaLabel={`${kpis?.runners_delivering ?? 0} on delivery`}
            icon={<Bike className="size-4" />}
          />
          <KpiCard
            label="Avg delivery"
            value={formatMinutes(kpis?.avg_delivery_minutes)}
            deltaLabel={`${kpis?.vendors_open ?? 0} vendors open · ${kpis?.new_customers_today ?? 0} new users`}
            icon={<Users className="size-4" />}
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Top runners today</CardTitle>
              <CardDescription>Ranked by trip count then rating</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {topRunners.length === 0 ? (
                <EmptyState icon={<Bike />} message="No trips delivered yet today" />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Runner</TableHead>
                      <TableHead className="text-right">Trips today</TableHead>
                      <TableHead className="text-right">Earnings</TableHead>
                      <TableHead className="text-right">Rating</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {topRunners.map((r) => (
                      <TableRow key={r.user_id}>
                        <TableCell>
                          <div className="font-medium">{r.display_name ?? '—'}</div>
                          <div className="text-xs text-muted-foreground">{r.phone ?? ''}</div>
                        </TableCell>
                        <TableCell className="text-right font-mono">{r.trips_today}</TableCell>
                        <TableCell className="text-right font-mono">
                          {formatNaira(r.earnings_today_kobo)}
                        </TableCell>
                        <TableCell className="text-right">
                          <Badge variant="secondary">{r.rating_avg?.toFixed(1) ?? '—'}★</Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Village heatmap</CardTitle>
              <CardDescription>Orders per village today</CardDescription>
            </CardHeader>
            <CardContent>
              {villages.length === 0 ? (
                <EmptyState icon={<Store />} message="No villages seeded" />
              ) : (
                <div className="space-y-3">
                  {villages.map((v) => {
                    const max = Math.max(...villages.map((x) => x.orders_today), 1);
                    return (
                      <div key={v.village_id}>
                        <div className="mb-1 flex items-baseline justify-between text-sm">
                          <span className="font-medium">{v.name}</span>
                          <span className="font-mono text-xs text-muted-foreground">
                            {v.orders_today} · {formatNaira(v.revenue_today_kobo)}
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-primary"
                            style={{ width: pct(v.orders_today, max) }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}

function KpiCard({
  label,
  value,
  deltaLabel,
  deltaUp,
  icon,
}: {
  label: string;
  value: string;
  deltaLabel: string;
  deltaUp?: boolean;
  icon: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2">
          <CardDescription>{label}</CardDescription>
          <span className="text-muted-foreground">{icon}</span>
        </div>
        <CardTitle className="text-2xl font-semibold tabular-nums">{value}</CardTitle>
      </CardHeader>
      <CardContent className="pt-0">
        <div className="flex items-center gap-1 text-xs text-muted-foreground">
          {deltaUp !== undefined &&
            (deltaUp ? (
              <TrendingUp className="size-3 text-emerald-500" />
            ) : (
              <TrendingDown className="size-3 text-red-500" />
            ))}
          {deltaLabel}
        </div>
      </CardContent>
    </Card>
  );
}

function EmptyState({ icon, message }: { icon: React.ReactNode; message: string }) {
  return (
    <div className="flex flex-col items-center gap-2 p-8 text-center">
      <div className="grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
        {icon}
      </div>
      <p className="text-sm text-muted-foreground">{message}</p>
    </div>
  );
}
