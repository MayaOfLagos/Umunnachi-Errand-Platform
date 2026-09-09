import type { Metadata } from 'next';
import { ErrorState } from '@/components/admin/error-state';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { NewRequirementButton } from './_components/new-requirement-button';
import { RequirementsTable } from './_components/requirements-table';
import { loadRequirements } from './_lib/queries';

export const metadata: Metadata = { title: 'Onboarding config' };

export default async function OnboardingConfigPage() {
  const { rows, answeredKeys, error } = await loadRequirements();

  return (
    <PageShell crumbs={[{ label: 'Platform' }, { label: 'Vendor requirements' }]}>
      <PageHeader
        title="Onboarding config"
        description="What vendors answer before verification."
        info="Each requirement becomes a question in the vendor's onboarding. Order sets the sequence they see, and deactivating one hides it from new vendors without touching answers already given."
        meta={<span>{rows.length} requirements</span>}
        actions={<NewRequirementButton />}
      />

      {error ? (
        <ErrorState title="Couldn't load requirements" message={error} />
      ) : (
        <RequirementsTable rows={rows} answeredKeys={answeredKeys} />
      )}
    </PageShell>
  );
}
