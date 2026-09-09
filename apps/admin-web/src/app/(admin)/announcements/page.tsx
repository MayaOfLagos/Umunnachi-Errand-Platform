import type { Metadata } from 'next';
import { ErrorState } from '@/components/admin/error-state';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { formatNumber } from '@/lib/format';
import { parseTableSearchParams, type RawSearchParams } from '@/lib/table-search-params';
import { AnnouncementsTable } from './_components/announcements-table';
import { NewAnnouncementButton } from './_components/new-announcement-button';
import { loadAnnouncements } from './_lib/queries';

export const metadata: Metadata = { title: 'Announcements' };

const SORTABLE = ['title', 'starts_at', 'ends_at', 'updated_at', 'state'] as const;
const FACET_KEYS = ['audience', 'state'] as const;

export default async function AnnouncementsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const params = parseTableSearchParams(await searchParams, {
    defaultSort: 'starts_at',
    defaultDir: 'desc',
    sortable: SORTABLE,
    facetKeys: FACET_KEYS,
  });

  const { rows, total, error } = await loadAnnouncements(params);

  return (
    <PageShell crumbs={[{ label: 'Platform' }, { label: 'Announcements' }]}>
      <PageHeader
        title="Announcements"
        description="In-app banners, by audience."
        info="A published announcement appears as a banner inside the app for the audience you pick — customers, runners, vendors or admins. It stays up until it expires or you retire it."
        meta={!error ? <span>{formatNumber(total)} match the current filters</span> : undefined}
        actions={<NewAnnouncementButton />}
      />

      {error ? (
        <ErrorState title="Couldn't load announcements" message={error} />
      ) : (
        <AnnouncementsTable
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
