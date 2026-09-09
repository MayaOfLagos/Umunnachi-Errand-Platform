import type { Metadata } from 'next';
import { ErrorState } from '@/components/admin/error-state';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { formatNumber } from '@/lib/format';
import { parseTableSearchParams, type RawSearchParams } from '@/lib/table-search-params';
import { AuditLogTable } from './_components/audit-log-table';
import { loadAuditFacets, loadAuditLog } from './_lib/queries';

export const metadata: Metadata = { title: 'Audit log' };

const SORTABLE = ['created_at', 'action', 'entity_type', 'actor_name'] as const;
const FACET_KEYS = ['actor', 'action', 'entity_type', 'from', 'to'] as const;

export default async function AuditLogPage({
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

  const [{ rows, total, error }, facets] = await Promise.all([
    loadAuditLog(params),
    loadAuditFacets(),
  ]);

  return (
    <PageShell crumbs={[{ label: 'Platform' }, { label: 'Audit log' }]}>
      <PageHeader
        title="Audit log"
        description="Every admin action, newest first."
        info="One row per action taken in this console, with the before and after values of whatever changed. Nothing here can be edited or removed."
        meta={
          !error ? <span>{formatNumber(total)} entries match the current filters</span> : undefined
        }
      />
      {error ? (
        <ErrorState title="Couldn't load the audit log" message={error} />
      ) : (
        <AuditLogTable
          rows={rows}
          total={total}
          page={params.page}
          size={params.size}
          sort={params.sort}
          dir={params.dir}
          actorOptions={facets.actors}
          actionOptions={facets.actions}
          entityTypeOptions={facets.entityTypes}
        />
      )}
    </PageShell>
  );
}
