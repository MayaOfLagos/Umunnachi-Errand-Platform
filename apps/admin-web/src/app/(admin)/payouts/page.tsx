import type { Metadata } from 'next';
import { ErrorState } from '@/components/admin/error-state';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { ProviderNotConfiguredBanner } from '@/components/money/provider-banner';
import { isPaystackConfigured } from '@/lib/providers/paystack';
import { formatNaira } from '@/lib/format';
import { facetOne, parseTableSearchParams, type RawSearchParams } from '@/lib/table-search-params';
import { PayoutsTable } from './_components/payouts-table';
import { tabForKey } from './_lib/constants';
import {
  PAYOUT_SORTABLE,
  loadPayoutTabCounts,
  loadPayouts,
  loadPendingTotalKobo,
} from './_lib/queries';

export const metadata: Metadata = { title: 'Payouts' };

const FACET_KEYS = ['tab', 'kind', 'from', 'to'] as const;

export default async function PayoutsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const params = parseTableSearchParams(await searchParams, {
    defaultSort: 'requested_at',
    defaultDir: 'desc',
    sortable: PAYOUT_SORTABLE,
    facetKeys: FACET_KEYS,
  });

  const tab = tabForKey(facetOne(params, 'tab'));
  const providerConfigured = isPaystackConfigured();

  const [{ rows, total, error }, counts, pendingTotalKobo] = await Promise.all([
    loadPayouts(params),
    loadPayoutTabCounts(),
    loadPendingTotalKobo(),
  ]);

  return (
    <PageShell crumbs={[{ label: 'Money' }, { label: 'Payouts' }]}>
      <PageHeader
        title="Payouts"
        description="Money going out to runners and vendors."
        info="Approving sends a real bank transfer straight away, and the row records whatever the provider answers. There is no undo — a mistake has to be recovered from the recipient."
        meta={
          counts.pending > 0 ? (
            <span>
              {counts.pending} waiting
              {pendingTotalKobo !== null ? ` · ${formatNaira(pendingTotalKobo)}` : ''}
            </span>
          ) : undefined
        }
      />

      {!providerConfigured && <ProviderNotConfiguredBanner />}

      {error ? (
        <ErrorState title="Couldn't load payouts" message={error} />
      ) : (
        <PayoutsTable
          rows={rows}
          total={total}
          page={params.page}
          size={params.size}
          sort={params.sort}
          dir={params.dir}
          tab={tab.key}
          counts={counts}
          pendingTotalKobo={pendingTotalKobo}
          providerConfigured={providerConfigured}
        />
      )}
    </PageShell>
  );
}
