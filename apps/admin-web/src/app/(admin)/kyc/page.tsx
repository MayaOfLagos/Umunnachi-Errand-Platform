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
    <PageShell crumbs={[{ label: 'Commerce' }, { label: 'Vendor checks' }]}>
      <PageHeader
        title="KYC review"
        description="Verification submissions across every vendor, waiting ones first."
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
