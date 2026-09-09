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
        description="What vendors can subscribe to."
        info="Deactivating hides a plan from vendors who are not on it and leaves everyone already subscribed untouched. Plans are never deleted, so an old invoice always resolves to the plan that produced it."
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
