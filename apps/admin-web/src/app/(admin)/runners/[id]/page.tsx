import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DetailItem, DetailList } from '@/components/admin/detail-list';
import { ErrorState } from '@/components/admin/error-state';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { formatNumber } from '@/lib/format';
import { parseTableSearchParams, type RawSearchParams } from '@/lib/table-search-params';
import { DocumentsCard } from './_components/documents-card';
import { RatingsCard } from './_components/ratings-card';
import { RunnerHeaderActions } from './_components/runner-header-actions';
import { TripHistoryTable } from './_components/trip-history-table';
import {
  loadEarningsSummary,
  loadRunner,
  loadRunnerDocuments,
  loadRunnerRatings,
  loadRunnerTrips,
} from './_lib/queries';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const { row } = await loadRunner(id);
  return { title: row?.name ?? 'Runner' };
}

const TRIP_SORTABLE = ['placed_at', 'delivered_at', 'earnings_kobo'] as const;

export default async function RunnerProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<RawSearchParams>;
}) {
  const { id } = await params;
  const { row: runner, error } = await loadRunner(id);

  if (!error && !runner) notFound();

  if (error || !runner) {
    return (
      <PageShell
        crumbs={[
          { label: 'Fulfillment' },
          { label: 'Runners', href: '/runners' },
          { label: 'Runner' },
        ]}
      >
        <PageHeader title="Runner" backHref="/runners" backLabel="Runners" />
        <ErrorState title="Couldn't load this runner" message={error ?? undefined} />
      </PageShell>
    );
  }

  const tripParams = parseTableSearchParams(await searchParams, {
    defaultSort: 'placed_at',
    defaultDir: 'desc',
    sortable: TRIP_SORTABLE,
    facetKeys: [],
  });

  const [tripsResult, earnings, ratings, documents] = await Promise.all([
    loadRunnerTrips(id, tripParams),
    loadEarningsSummary(id, runner.earnings_today_kobo ?? 0),
    loadRunnerRatings(id),
    loadRunnerDocuments(id),
  ]);

  return (
    <PageShell
      crumbs={[
        { label: 'Fulfillment' },
        { label: 'Runners', href: '/runners' },
        { label: runner.name ?? 'Runner' },
      ]}
    >
      <PageHeader
        backHref="/runners"
        backLabel="Runners"
        title={runner.name ?? 'Runner'}
        badge={<StatusBadge kind="runner" value={runner.status} dot />}
        meta={
          <>
            <span>{runner.phone ?? 'No phone on file'}</span>
            <span>
              {runner.rating_avg != null ? `${runner.rating_avg.toFixed(1)}★` : 'No ratings yet'} ·{' '}
              {formatNumber(runner.trips_count)} trips
            </span>
            <span>
              Joined <RelativeTime value={runner.joined_at} />
            </span>
            {runner.village_name && <span>{runner.village_name}</span>}
          </>
        }
        actions={<RunnerHeaderActions runner={runner} />}
      />

      <div className="grid gap-4 lg:grid-cols-3 lg:gap-6">
        <div className="flex flex-col gap-4 lg:col-span-2 lg:gap-6">
          <Card id="earnings" className="scroll-mt-20">
            <CardHeader>
              <CardTitle>Earnings</CardTitle>
            </CardHeader>
            <CardContent>
              <DetailList columns={3}>
                <DetailItem label="Today">
                  <span className="text-lg font-semibold tabular-nums">
                    ₦{Math.round(earnings.todayKobo / 100).toLocaleString('en-NG')}
                  </span>
                </DetailItem>
                <DetailItem label="This week">
                  <span className="text-lg font-semibold tabular-nums">
                    ₦{Math.round(earnings.weekKobo / 100).toLocaleString('en-NG')}
                  </span>
                </DetailItem>
                <DetailItem label="All-time">
                  <span className="text-lg font-semibold tabular-nums">
                    ₦{Math.round(earnings.allTimeKobo / 100).toLocaleString('en-NG')}
                  </span>
                </DetailItem>
              </DetailList>
            </CardContent>
          </Card>

          <Card id="trips" className="scroll-mt-20">
            <CardHeader>
              <CardTitle>Trip history</CardTitle>
            </CardHeader>
            <CardContent>
              {tripsResult.error ? (
                <ErrorState variant="inline" message={tripsResult.error} />
              ) : (
                <TripHistoryTable
                  rows={tripsResult.rows}
                  total={tripsResult.total}
                  page={tripParams.page}
                  size={tripParams.size}
                  sort={tripParams.sort}
                  dir={tripParams.dir}
                />
              )}
            </CardContent>
          </Card>

          <RatingsCard ratings={ratings} />
        </div>

        <div className="flex flex-col gap-4 lg:gap-6">
          <DocumentsCard documents={documents} />
        </div>
      </div>
    </PageShell>
  );
}
