import type { Metadata } from 'next';
import { ErrorState } from '@/components/admin/error-state';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { StatStrip, StatTile } from '@/components/growth/stat-strip';
import { formatNumber } from '@/lib/format';
import { parseTableSearchParams, type RawSearchParams } from '@/lib/table-search-params';
import { NotificationsTable } from './_components/notifications-table';
import { loadNotificationSummary, loadNotifications, loadTemplateOptions } from './_lib/queries';

export const metadata: Metadata = { title: 'Notifications sent' };

const SORTABLE = ['created_at', 'sent_at', 'channel', 'status', 'template_key'] as const;
const FACET_KEYS = ['channel', 'status', 'template', 'from', 'to'] as const;

export default async function NotificationsPage({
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

  const [{ rows, total, error }, summary, templateOptions] = await Promise.all([
    loadNotifications(params),
    loadNotificationSummary(params),
    loadTemplateOptions(),
  ]);

  return (
    <PageShell crumbs={[{ label: 'Growth' }, { label: 'Notifications sent' }]}>
      <PageHeader
        title="Notifications sent"
        description="Every message the platform sent."
        info="Push, SMS, WhatsApp, email and in-app messages with the delivery result beside each one. Check here first when someone says a code or an update never arrived."
        meta={!error ? <span>{formatNumber(total)} match the current filters</span> : undefined}
      />

      {!error && (
        <StatStrip>
          <StatTile label="Sent" value={formatNumber(summary.sent)} tone="default" />
          <StatTile label="Delivered" value={formatNumber(summary.delivered)} tone="success" />
          <StatTile label="Failed" value={formatNumber(summary.failed)} tone="destructive" />
          <StatTile label="Pending" value={formatNumber(summary.pending)} tone="warning" />
          <StatTile label="Bounced" value={formatNumber(summary.bounced)} tone="destructive" />
        </StatStrip>
      )}

      {error ? (
        <ErrorState title="Couldn't load notifications" message={error} />
      ) : (
        <NotificationsTable
          rows={rows}
          total={total}
          page={params.page}
          size={params.size}
          sort={params.sort}
          dir={params.dir}
          templateOptions={templateOptions}
        />
      )}
    </PageShell>
  );
}
