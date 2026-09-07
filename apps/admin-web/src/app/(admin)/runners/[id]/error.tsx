'use client';

import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/admin/error-state';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';

export default function RunnerProfileError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <PageShell
      crumbs={[
        { label: 'Fulfillment' },
        { label: 'Runners', href: '/runners' },
        { label: 'Runner' },
      ]}
    >
      <PageHeader title="Runner" backHref="/runners" backLabel="Runners" />
      <ErrorState
        title="This runner's profile could not be loaded"
        message={`${error.message} — nothing has been changed. Try again; if it keeps failing, check that your account still has the admin role.`}
        action={<Button onClick={reset}>Try again</Button>}
      />
    </PageShell>
  );
}
