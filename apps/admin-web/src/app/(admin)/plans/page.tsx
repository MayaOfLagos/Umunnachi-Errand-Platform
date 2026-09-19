import type { Metadata } from 'next';
import { CircleAlertIcon } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ErrorState } from '@/components/admin/error-state';
import { featureLabel } from '@/components/vendor-admin/_lib/labels';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import {
  loadBillingFeatures,
  loadDispatchBoostCeiling,
} from '@/components/vendor-admin/_lib/features-server';
import { NewPlanButton } from './_components/new-plan-button';
import { PlansTable } from './_components/plans-table';
import { loadPlans } from './_lib/queries';

export const metadata: Metadata = { title: 'Plans' };

export default async function PlansPage() {
  // What a plan MAY include, and how far a plan's dispatch boost may go, both
  // from the database: a feature exists only when code enforces it, and the
  // boost ceiling is derived from the grade points an admin can move.
  const [{ rows, error }, vendorFeatures, runnerFeatures, boostCeiling] = await Promise.all([
    loadPlans(),
    loadBillingFeatures('vendor'),
    loadBillingFeatures('runner'),
    loadDispatchBoostCeiling(),
  ]);
  const features = { vendor: vendorFeatures, runner: runnerFeatures };
  const unread = [...vendorFeatures, ...runnerFeatures].filter(
    (f) => !f.in_use && f.plans.length > 0,
  );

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
        actions={<NewPlanButton features={features} boostCeiling={boostCeiling} />}
      />

      {/* F55: a plan may still list a feature nothing in the platform reads.
          Code does not silently take away what a stall or rider is paying for,
          so it stays until the owner unticks it — but nobody should have to
          read a migration to find out it does nothing. */}
      {unread.length > 0 && (
        <Alert>
          <CircleAlertIcon />
          <AlertTitle>
            {unread.length === 1
              ? 'One feature on sale does nothing yet'
              : `${unread.length} features on sale do nothing yet`}
          </AlertTitle>
          <AlertDescription>
            <span>
              {unread
                .map(
                  (f) => `${featureLabel(f.key)} (on ${f.plans.map((p) => `“${p}”`).join(', ')})`,
                )
                .join('; ')}
              . Nothing in the platform reads {unread.length === 1 ? 'it' : 'them'}, so no
              subscriber gets anything for {unread.length === 1 ? 'it' : 'them'} and no other plan
              may start selling {unread.length === 1 ? 'it' : 'them'}. Untick{' '}
              {unread.length === 1 ? 'it' : 'them'} to stop selling{' '}
              {unread.length === 1 ? 'it' : 'them'}, or leave {unread.length === 1 ? 'it' : 'them'}{' '}
              until the feature is built.
            </span>
          </AlertDescription>
        </Alert>
      )}

      {error ? (
        <ErrorState title="Couldn't load plans" message={error} />
      ) : (
        <PlansTable rows={rows} features={features} boostCeiling={boostCeiling} />
      )}
    </PageShell>
  );
}
