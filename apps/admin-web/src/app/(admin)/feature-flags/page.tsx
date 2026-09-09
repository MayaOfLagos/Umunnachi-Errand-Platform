import type { Metadata } from 'next';
import type { Route } from 'next';
import Link from 'next/link';
import { FlagIcon, SettingsIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/admin/empty-state';
import { ErrorState } from '@/components/admin/error-state';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { compareByRegistryOrder } from '@/components/settings/key-meta';
import { FeatureFlagList } from './_components/feature-flag-list';
import { loadFeatureFlags } from '../settings/_lib/queries';

export const metadata: Metadata = { title: 'Feature flags' };

export default async function FeatureFlagsPage() {
  const { rows: unordered, error } = await loadFeatureFlags();
  // docs/CONFIG.md order, not the alphabet the view returns.
  const rows = [...unordered].sort(compareByRegistryOrder);
  const on = rows.filter((r) => r.enabled === true).length;

  return (
    <PageShell crumbs={[{ label: 'Platform' }, { label: 'Feature flags' }]}>
      <PageHeader
        title="Feature flags"
        description="Product switches, live for everyone."
        info="Flipping a flag takes effect immediately for every user — there is no deploy and no gradual rollout. Flags are seeded by migrations, so one only appears here once the code that reads it has shipped."
        meta={
          <>
            <span>
              {on} of {rows.length} on
            </span>
            <span>Source of truth: admin_settings features.*</span>
            <span>Rollout % is the feature_flags layer — no app reads it yet</span>
          </>
        }
        actions={
          <Button variant="outline" asChild>
            <Link href={'/settings?tab=features' as Route}>
              <SettingsIcon />
              See them in settings
            </Link>
          </Button>
        }
      />

      {error ? (
        <ErrorState
          title="Could not load the flags"
          message={`${error} — refresh to try again. Nothing has changed.`}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={FlagIcon}
          title="No feature flags yet"
          description="Flags are the features.* keys in admin_settings. A new one appears here as soon as a migration seeds it — they are not created from the admin, so that a flag always ships with the code that reads it."
          action={
            <Button variant="outline" asChild>
              <Link href={'/settings' as Route}>Open system settings</Link>
            </Button>
          }
        />
      ) : (
        <FeatureFlagList rows={rows} />
      )}
    </PageShell>
  );
}
