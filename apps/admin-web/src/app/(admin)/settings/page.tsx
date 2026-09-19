import type { Metadata } from 'next';
import { KeyRoundIcon } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ErrorState } from '@/components/admin/error-state';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { SETTING_GROUPS, type SettingGroup } from '@/components/settings/key-meta';
import { getUser } from '@errand/api-client/server';
import { NeedsOwnerCard } from './_components/needs-owner-card';
import { PendingApprovalsCard } from './_components/pending-approvals-card';
import { RecentChanges } from './_components/recent-changes';
import { SettingsTabs } from './_components/settings-tabs';
import { ExportSnapshotButton, SettingsSearch } from './_components/settings-toolbar';
import {
  loadFeatureUniverses,
  loadHistory,
  loadOpenProposals,
  loadPublicSnapshot,
  loadResolvedProposals,
  loadSettings,
  loadVillageNames,
} from './_lib/queries';

export const metadata: Metadata = { title: 'System settings' };

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

function asGroup(value: string): SettingGroup {
  return (SETTING_GROUPS as readonly string[]).includes(value)
    ? (value as SettingGroup)
    : 'pricing';
}

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const tab = asGroup(firstParam(params.tab));
  const q = firstParam(params.q);

  const [settings, history, open, resolved, villages, snapshot, features, user] = await Promise.all(
    [
      loadSettings(),
      loadHistory(20),
      loadOpenProposals(),
      loadResolvedProposals(5),
      loadVillageNames(),
      loadPublicSnapshot(),
      loadFeatureUniverses(),
      getUser(),
    ],
  );

  // The lock lists tick out of what the platform really enforces, never out of
  // a list written in this app.
  const featureOptions = {
    vendor: features.vendor.map((f) => f.key),
    runner: features.runner.map((f) => f.key),
    all: Array.from(new Set([...features.vendor, ...features.runner].map((f) => f.key))).sort(),
  };

  const publicCount = Object.keys(snapshot).length;
  const dualCount = settings.rows.filter((r) => r.requires_dual_approval).length;

  return (
    <PageShell crumbs={[{ label: 'Platform' }, { label: 'System settings' }]}>
      <PageHeader
        title="System settings"
        description="Business configuration."
        info="Every app reads these values live, so a change applies immediately with no deploy. Credentials are never stored here — those live in the environment. A few settings need a second admin to approve before they take effect."
        meta={
          <>
            <span>{settings.rows.length} keys</span>
            <span>{publicCount} readable by the apps</span>
            <span>{dualCount} need two admins</span>
          </>
        }
        actions={
          <>
            <SettingsSearch initialQuery={q} />
            <ExportSnapshotButton snapshot={snapshot} />
          </>
        }
      />

      {settings.secretShapedKeys.length > 0 && (
        <Alert variant="destructive">
          <KeyRoundIcon />
          <AlertTitle>
            {settings.secretShapedKeys.length} key
            {settings.secretShapedKeys.length === 1 ? '' : 's'} in this table look
            {settings.secretShapedKeys.length === 1 ? 's' : ''} like a credential
          </AlertTitle>
          <AlertDescription>
            <span>
              Their values are not shown here and cannot be edited from the admin. Secrets belong in{' '}
              <code className="font-mono">.env</code> or the Supabase vault, never in{' '}
              <code className="font-mono">admin_settings</code>. Ask the supervisor to delete{' '}
              {settings.secretShapedKeys.map((k) => (
                // `overflow-wrap: anywhere`: a key has no spaces, and at 360 a
                // 208px `billing.runner_feature_keys` made the whole page 657px.
                <code key={k} className="mr-1 font-mono [overflow-wrap:anywhere]">
                  {k}
                </code>
              ))}
              and rotate whatever it held.
            </span>
          </AlertDescription>
        </Alert>
      )}

      {settings.error && (
        <ErrorState
          variant="inline"
          title="Could not load the settings"
          message={`${settings.error} — refresh to try again; if it keeps failing your admin role may have been removed.`}
        />
      )}

      {!settings.error && <NeedsOwnerCard rows={settings.rows} />}

      {!open.error && (
        <PendingApprovalsCard
          open={open.rows}
          resolved={resolved.rows}
          currentUserId={user?.id ?? null}
        />
      )}

      {!settings.error && (
        <SettingsTabs
          rows={settings.rows}
          villages={villages}
          featureOptions={featureOptions}
          tab={tab}
          q={q}
          sidebar={
            history.error ? (
              <ErrorState variant="inline" title="History unavailable" message={history.error} />
            ) : (
              <RecentChanges rows={history.rows} />
            )
          }
        />
      )}
    </PageShell>
  );
}
