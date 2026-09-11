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
        description="What vendors and runners can subscribe to."
        info={
          <>
            A plan is sold to one audience and can never change sides once it has subscribers, so a
            vendor plan is never offered to a rider and the reverse. Deactivating hides a plan from
            anyone not already on it and leaves current subscribers untouched; plans are never
            deleted, so an old invoice always resolves to the plan that produced it.
          </>
        }
        meta={
          <>
            <span>{rows.filter((r) => r.audience === 'vendor').length} vendor plans</span>
            <span>{rows.filter((r) => r.audience === 'runner').length} runner plans</span>
          </>
        }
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
