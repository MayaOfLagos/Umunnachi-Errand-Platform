import type { Metadata } from 'next';
import { ErrorState } from '@/components/admin/error-state';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { StatStrip, StatTile } from '@/components/growth/stat-strip';
import { formatNaira, formatNumber } from '@/lib/format';
import { parseTableSearchParams, type RawSearchParams } from '@/lib/table-search-params';
import { ProgrammeCard } from './_components/programme-card';
import { ReferralsTable } from './_components/referrals-table';
import { loadReferralSettings, loadReferralSummary, loadReferrals } from './_lib/queries';

export const metadata: Metadata = { title: 'Referrals' };

const SORTABLE = ['created_at', 'status', 'reward_status', 'code', 'reward_kobo'] as const;
const FACET_KEYS = ['status', 'flagged', 'reward_status', 'from', 'to'] as const;

export default async function ReferralsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const params = parseTableSearchParams(await searchParams, {
    defaultSort: 'created_at',
    defaultDir: 'desc',
    sortable: SORTABLE,
    facetKeys: FACET_KEYS,
  });

  const [{ rows, total, error }, summary, programme] = await Promise.all([
    loadReferrals(params),
    loadReferralSummary(),
    loadReferralSettings(),
  ]);

  return (
    <PageShell crumbs={[{ label: 'Growth' }, { label: 'Referrals' }]}>
      <PageHeader
        title="Referrals"
        description="Who invited who."
        info="Each row pairs an inviter with the person who joined on their link, the reward paid, and anything worth a second look — a shared device, a repeated address, or a burst of sign-ups in a short window."
        meta={!error ? <span>{formatNumber(total)} match the current filters</span> : undefined}
      />

      <ProgrammeCard rows={programme.rows} error={programme.error} />

      {!error && (
        <StatStrip>
          <StatTile
            label="Referrals (30d)"
            value={formatNumber(summary.referrals30d)}
            hint="New referrals started"
          />
          <StatTile
            label="Converted"
            value={formatNumber(summary.converted)}
            tone="success"
            hint="All time · invitee ordered"
          />
          <StatTile
            label="Rewards paid"
            value={formatNaira(summary.rewardsPaidKobo)}
            tone="success"
            hint="All time · both sides"
          />
          <StatTile
            label="Flagged"
            value={formatNumber(summary.flagged)}
            tone={summary.flagged > 0 ? 'destructive' : 'default'}
            hint="Needs review"
          />
        </StatStrip>
      )}

      {error ? (
        <ErrorState title="Couldn't load referrals" message={error} />
      ) : (
        <ReferralsTable
          rows={rows}
          total={total}
          page={params.page}
          size={params.size}
          sort={params.sort}
          dir={params.dir}
        />
      )}
    </PageShell>
  );
}
