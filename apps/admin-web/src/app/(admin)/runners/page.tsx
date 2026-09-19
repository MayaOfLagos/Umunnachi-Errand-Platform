import type { Metadata } from 'next';
import { ErrorState } from '@/components/admin/error-state';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { formatNumber } from '@/lib/format';
import { parseTableSearchParams, type RawSearchParams } from '@/lib/table-search-params';
import { RunnerFleetTable } from './_components/runner-fleet-table';
import { RunnerMapTab } from './_components/runner-map-tab';
import { RunnersTabs } from './_components/runners-tabs';
import { readSettings, settingNumber } from '@/lib/admin-settings';
import { loadOnlineRunnersWithCoords, loadRunnerFleet, loadVillageOptions } from './_lib/queries';

export const metadata: Metadata = { title: 'Runners' };

const SORTABLE = [
  'name',
  'rating_avg',
  'trips_count',
  'last_seen_at',
  'joined_at',
  'earnings_today_kobo',
] as const;
const FACET_KEYS = [
  'status',
  'kyc_status',
  'village',
  'min_rating',
  'has_active_order',
  'suspended',
] as const;

export default async function RunnersPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const params = parseTableSearchParams(await searchParams, {
    defaultSort: 'last_seen_at',
    defaultDir: 'desc',
    sortable: SORTABLE,
    facetKeys: FACET_KEYS,
  });

  // "Stale" means "older than dispatch will accept", which is a setting an
  // admin can move -- not the 90 seconds this table used to assume.
  const [{ rows, total, error }, villageOptions, onlineRunners, settings] = await Promise.all([
    loadRunnerFleet(params),
    loadVillageOptions(),
    loadOnlineRunnersWithCoords(),
    readSettings(['dispatch.location_freshness_seconds']),
  ]);
  const staleAfterSeconds = settingNumber(settings['dispatch.location_freshness_seconds']);

  const mapsConfigured = Boolean(process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY);

  return (
    <PageShell crumbs={[{ label: 'Fulfillment' }, { label: 'Runners' }]}>
      <PageHeader
        title="Runners"
        description="The delivery fleet."
        info="Who is online, who is mid-delivery, and who needs attention. A runner shows as online only while their app has reported a position recently."
        meta={
          !error ? <span>{formatNumber(total)} runners match the current filters</span> : undefined
        }
      />

      <RunnersTabs
        fleet={
          error ? (
            <ErrorState title="Couldn't load runners" message={error} />
          ) : (
            <RunnerFleetTable
              rows={rows}
              total={total}
              page={params.page}
              size={params.size}
              sort={params.sort}
              dir={params.dir}
              villageOptions={villageOptions}
              staleAfterSeconds={staleAfterSeconds}
            />
          )
        }
        map={<RunnerMapTab runners={onlineRunners} mapsConfigured={mapsConfigured} />}
      />
    </PageShell>
  );
}
