import { DataTableSkeleton } from '@/components/admin/data-table';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';

export default function Loading() {
  return (
    <PageShell crumbs={[{ label: 'Platform' }, { label: 'Announcements' }]}>
      <PageHeader
        title="Announcements"
        description="In-app banners, by audience."
        info="A published announcement appears as a banner inside the app for the audience you pick — customers, runners, vendors or admins. It stays up until it expires or you retire it."
      />
      <DataTableSkeleton columns={7} facets={2} />
    </PageShell>
  );
}
