import type { Metadata } from 'next';
import { ErrorState } from '@/components/admin/error-state';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { KycQueueTable } from './_components/kyc-queue-table';
import { loadKycQueue } from './_lib/queries';

export const metadata: Metadata = { title: 'KYC review' };

export default async function KycQueuePage() {
  const { rows, error } = await loadKycQueue();
  const waiting = rows.filter((r) => r.status === 'submitted').length;

  return (
    <PageShell crumbs={[{ label: 'Commerce' }, { label: 'KYC review' }]}>
      <PageHeader
        title="KYC review"
        description="Waiting submissions first."
        info="A vendor completes Know-Your-Vendor and a runner completes Know-Your-Runner before they can sell or ride. Approving marks the account verified — for a runner, that is what lets them go online; rejecting or asking for changes sends it back with your note. An approved account can still be reviewed again if something turns up later."
        meta={<span>{waiting} waiting for review</span>}
      />

      {error ? (
        <ErrorState title="Couldn't load the KYC queue" message={error} />
      ) : (
        <KycQueueTable rows={rows} />
      )}
    </PageShell>
  );
}
