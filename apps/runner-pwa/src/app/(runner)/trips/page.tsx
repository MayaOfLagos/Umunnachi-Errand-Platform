import type { Metadata, Route } from 'next';
import { createServerClient } from '@errand/api-client/server';
import { PageHeader } from '@/components/oso/page-header';
import { ErrorState } from '@/components/oso/states';
import { getRunnerContext } from '@/lib/runner';
import { TripsList } from './_components/trips-list';

export const metadata: Metadata = { title: 'Trips' };

const PAGE_SIZE = 20;
const OUTCOMES = new Set(['delivered', 'active', 'disputed', 'cancelled']);

export default async function TripsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = await getRunnerContext();
  if (!ctx?.runner) {
    return (
      <>
        <PageHeader
          title="Trips"
          description="Every delivery you have finished, and what you earned on it."
        />
        <ErrorState
          title="No runner account"
          message="This sign-in is not set up as a runner yet."
        />
      </>
    );
  }
  const runnerId = ctx.runner.id;
  const sb = await createServerClient();

  const params = await searchParams;
  const rawFilter = typeof params.outcome === 'string' ? params.outcome : 'all';
  const activeFilter = OUTCOMES.has(rawFilter) ? rawFilter : 'all';
  const page = Math.max(1, Number(params.page) || 1);
  const from = (page - 1) * PAGE_SIZE;
  const to = from + PAGE_SIZE - 1;

  let query = sb.from('runner_trips').select('*', { count: 'exact' }).eq('runner_id', runnerId);
  if (activeFilter !== 'all') query = query.eq('outcome', activeFilter);
  query = query.order('happened_at', { ascending: false }).range(from, to);

  const { data: trips, count, error } = await query;

  function buildFilterHref(key: string): Route {
    return (key === 'all' ? '/trips' : `/trips?outcome=${key}`) as Route;
  }
  function buildPageHref(nextPage: number): Route {
    const qs = new URLSearchParams();
    if (activeFilter !== 'all') qs.set('outcome', activeFilter);
    if (nextPage > 1) qs.set('page', String(nextPage));
    const q = qs.toString();
    return (q ? `/trips?${q}` : '/trips') as Route;
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Trips"
        description="Every delivery you have finished, and what you earned on it."
      />

      {error ? (
        <ErrorState message="Could not load your trips. Refresh to try again." />
      ) : (
        <TripsList
          rows={trips ?? []}
          total={count ?? 0}
          page={page}
          size={PAGE_SIZE}
          activeFilter={activeFilter}
          buildFilterHref={buildFilterHref}
          buildPageHref={buildPageHref}
        />
      )}
    </div>
  );
}
