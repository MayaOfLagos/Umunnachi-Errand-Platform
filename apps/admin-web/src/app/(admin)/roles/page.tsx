import type { Metadata } from 'next';
import { createServerClient } from '@errand/api-client/server';
import { ErrorState } from '@/components/admin/error-state';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { formatNumber } from '@/lib/format';
import { parseTableSearchParams, type RawSearchParams } from '@/lib/table-search-params';
import { RolesTable } from './_components/roles-table';
import { loadUserOptions, loadUsersRoles } from './_lib/queries';

export const metadata: Metadata = { title: 'Roles & access' };

const SORTABLE = ['joined_at', 'last_sign_in_at'] as const;
const FACET_KEYS = ['role'] as const;

export default async function RolesPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const params = parseTableSearchParams(await searchParams, {
    defaultSort: 'joined_at',
    defaultDir: 'desc',
    sortable: SORTABLE,
    facetKeys: FACET_KEYS,
  });

  const sb = await createServerClient();
  const {
    data: { user },
  } = await sb.auth.getUser();

  const [{ rows, total, error }, userOptions] = await Promise.all([
    loadUsersRoles(params),
    loadUserOptions(),
  ]);

  return (
    <PageShell crumbs={[{ label: 'People' }, { label: 'Roles & access' }]}>
      <PageHeader
        title="Roles & access"
        description="Who can sign in here."
        info="A role decides which pages someone reaches and which actions they can take. Changes apply the next time that person loads a page, and every one of them is audited."
        meta={
          !error ? <span>{formatNumber(total)} people match the current filters</span> : undefined
        }
      />

      {error ? (
        <ErrorState title="Couldn't load users" message={error} />
      ) : (
        <RolesTable
          rows={rows}
          total={total}
          page={params.page}
          size={params.size}
          sort={params.sort}
          dir={params.dir}
          userOptions={userOptions}
          currentUserId={user?.id ?? null}
        />
      )}
    </PageShell>
  );
}
