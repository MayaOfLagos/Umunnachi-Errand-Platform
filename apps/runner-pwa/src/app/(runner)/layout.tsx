import type { ReactNode } from 'react';
import { AppHeader } from '@/components/oso/app-header';
import { FooterNav } from '@/components/oso/footer-nav';
import { getRunnerContext } from '@/lib/runner';
import { getPlatformSettings } from '@/lib/settings';
import { setBusinessTimeZone } from '@/lib/time-zone';
import { BusinessTimeZone } from '@/components/oso/business-time-zone';

/**
 * The shell every signed-in screen sits in: a brand header, one column, one nav.
 *
 * The column is 520px, centred, with 16px gutters (§6), so a desktop reviewer
 * gets a phone-shaped column rather than a stretched page — what you see at
 * 1440 is what a rider sees at 360.
 *
 * `pb-nav` is the bottom padding the footer nav is owed, so the last row of any
 * page clears it. Every scrollable page inherits it from here.
 */
export default async function RunnerLayout({ children }: { children: ReactNode }) {
  // Memoised per request — the pages call this too, so it costs nothing here.
  const [ctx, platform] = await Promise.all([getRunnerContext(), getPlatformSettings()]);

  // `hours.timezone` decides what "today" means on every screen below. Set
  // before anything formats, and handed to the client so a time rendered
  // after hydration reads the same as the one the server sent (W8).
  setBusinessTimeZone(platform.timeZone);

  return (
    <BusinessTimeZone value={platform.timeZone}>
      <div className="min-h-svh">
        <AppHeader name={ctx?.user?.user_metadata?.display_name ?? null} />
        <main className="oso-column pb-nav pt-4">{children}</main>
        <FooterNav />
      </div>
    </BusinessTimeZone>
  );
}
