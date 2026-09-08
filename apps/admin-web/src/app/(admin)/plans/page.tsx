import type { Metadata } from 'next';
import { ErrorState } from '@/components/admin/error-state';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { NewPlanButton } from './_components/new-plan-button';
import { PlansTable } from './_components/plans-table';
import { loadPlans } from './_lib/queries';

export const metadata: Metadata = { title: 'Plans' };

export default async function PlansPage() {
  const { rows, error } = await loadPlans();

  return (
    <PageShell crumbs={[{ label: 'Money' }, { label: 'Subscription plans' }]}>
      <PageHeader
        title="Subscription plans"
        description="Plans are never deleted; deactivating hides a plan from vendors and keeps past invoices intact."
        meta={<span>{rows.length} plans</span>}
        actions={<NewPlanButton />}
      />

      {error ? (
        <ErrorState title="Couldn't load plans" message={error} />
      ) : (
        <PlansTable rows={rows} />
      )}
    </PageShell>
  );
}
