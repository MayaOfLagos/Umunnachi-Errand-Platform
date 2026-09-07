import type { Metadata } from 'next';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { loadRefundPolicy } from '@/components/orders/queries';
import { parseTableSearchParams, type RawSearchParams } from '@/lib/table-search-params';
import { DispatchMonitor } from './_components/dispatch-monitor';
import { StuckOrdersStrip } from './_components/stuck-orders-strip';
import { loadAttempts, loadOffersForAttempt, loadStuckOrders } from './_lib/queries';

export const metadata: Metadata = { title: 'Dispatch monitor' };

export default async function DispatchPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const params = parseTableSearchParams(await searchParams, {
    defaultSort: null,
    facetKeys: ['outcome', 'attempt'],
  });

  const [{ attempts, error: attemptsError }, stuck, refundPolicy] = await Promise.all([
    loadAttempts(params),
    loadStuckOrders(),
    loadRefundPolicy(),
  ]);

  // Whatever `?attempt=` points at, falling back to the newest attempt on screen.
  const wanted = params.facets.attempt?.[0] ?? null;
  const selected = attempts.find((a) => a.id === wanted) ?? attempts[0] ?? null;

  const { offers, error: offersError } =
    selected?.order_id && selected.attempt_number != null
      ? await loadOffersForAttempt(selected.order_id, selected.attempt_number)
      : { offers: [], error: null };

  return (
    <PageShell crumbs={[{ label: 'Operations' }, { label: 'Dispatch monitor' }]}>
      <PageHeader
        title="Dispatch monitor"
        description="What the dispatch engine has been doing: every attempt to find a runner, the offers it sent, and how each runner answered."
        meta={
          attemptsError ? undefined : (
            <>
              <span>{attempts.length} recent attempts</span>
              {stuck.length > 0 && <span>{stuck.length} orders still waiting</span>}
            </>
          )
        }
      />

      <StuckOrdersStrip orders={stuck} refundPolicy={refundPolicy} />

      <DispatchMonitor
        attempts={attempts}
        attemptsError={attemptsError}
        selected={selected}
        offers={offers}
        offersError={offersError}
      />
    </PageShell>
  );
}
