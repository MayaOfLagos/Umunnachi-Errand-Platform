'use client';

/**
 * Last resort. The queries already return their errors as data so a single
 * failing read only takes out its own card; this catches anything that throws
 * outright — an expired session, a view that has been dropped.
 */

import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/admin/error-state';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';

export default function SettingsError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <PageShell crumbs={[{ label: 'Platform' }, { label: 'System settings' }]}>
      <PageHeader title="System settings" />
      <ErrorState
        title="System settings could not be loaded"
        message={`${error.message} — nothing has been changed. Try again; if it keeps failing, check that your account still has the admin role.`}
        action={<Button onClick={reset}>Try again</Button>}
      />
    </PageShell>
  );
}
