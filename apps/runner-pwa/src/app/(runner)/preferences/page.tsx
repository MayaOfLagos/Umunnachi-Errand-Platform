import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { createServerClient } from '@errand/api-client/server';
import { PageHeader } from '@/components/oso/page-header';
import { getRunnerContext } from '@/lib/runner';
import { ThemeCard } from '@/app/(runner)/preferences/_components/theme-card';
import type { ThemePreference } from '@/components/oso/theme-provider';

export const metadata: Metadata = { title: 'Preferences' };

function isThemePreference(v: unknown): v is ThemePreference {
  return v === 'light' || v === 'dark' || v === 'system';
}

export default async function PreferencesPage() {
  const ctx = await getRunnerContext();
  if (!ctx?.runner) redirect('/unauthorized');

  const sb = await createServerClient();
  const { data: runner } = await sb
    .from('runners')
    .select('preferences')
    .eq('user_id', ctx.runner.id)
    .maybeSingle();

  const prefs = (runner?.preferences ?? {}) as Record<string, unknown>;
  const initialTheme = isThemePreference(prefs.theme) ? prefs.theme : 'system';

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Preferences" description="Make the app comfortable to look at." />
      <ThemeCard initialTheme={initialTheme} />
    </div>
  );
}
