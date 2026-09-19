import type { ReactNode } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { AppShell } from '@/components/ahia/app-shell';
import { LapseBanner } from '@/components/ahia/lapse-banner';
import { VendorProvider, type VendorShellInput } from '@/components/ahia/vendor-provider';
import { BusinessTimeZone } from '@/components/ahia/business-time-zone';
import { getPlatformSettings, getSupportLinks } from '@/lib/settings';
import { setBusinessTimeZone } from '@/lib/time-zone';
import { getShellStats, getVendorContext } from '@/lib/vendor';

export default async function VendorLayout({ children }: { children: ReactNode }) {
  // Middleware already gated the session and the role; resolve the stall once here and
  // publish it to the shell (sidebar counts, stall control, user menu) through context.
  const ctx = await getVendorContext();
  if (!ctx) redirect('/login');
  if (!ctx.vendor) redirect('/unauthorized');

  const [stats, cookieStore, support, platform] = await Promise.all([
    getShellStats(ctx.vendor.id),
    cookies(),
    // For the locked state's "ask support" (an admin switched a feature off).
    getSupportLinks(`Hello Errand, this is ${ctx.vendor.displayName}. `),
    // The KYC promise, the feature universe and the two lock lists — read
    // once here so no screen below reaches for a settings key of its own.
    getPlatformSettings(),
  ]);

  // `hours.timezone` decides what "today" means on every screen below. Set
  // before anything formats, and handed to the client so a date rendered
  // after hydration reads the same as the one the server sent (W8).
  setBusinessTimeZone(platform.timeZone);
  const defaultOpen = cookieStore.get('sidebar_state')?.value !== 'false';

  const value: VendorShellInput = {
    user: ctx.user,
    vendor: {
      id: ctx.vendor.id,
      name: ctx.vendor.name,
      displayName: ctx.vendor.displayName,
      status: ctx.vendor.status,
      isOpen: ctx.vendor.isOpen,
      isVerified: ctx.vendor.isVerified,
      category: ctx.vendor.category,
      logoUrl: ctx.vendor.logoUrl,
    },
    entitlements: ctx.entitlements,
    counts: { pendingOrders: stats.pendingOrders, unreadNotifications: stats.unreadNotifications },
    lastAttendance: stats.lastAttendance
      ? {
          action: stats.lastAttendance.action,
          at: stats.lastAttendance.created_at,
          actorName: stats.lastAttendance.actor_name,
        }
      : null,
    support,
    platform,
  };

  return (
    <BusinessTimeZone value={platform.timeZone}>
      <VendorProvider value={value}>
        <AppShell defaultOpen={defaultOpen}>
          <LapseBanner
            entitlements={ctx.entitlements}
            lockedFeatures={platform.lockedWhenLapsed}
            className="mb-4"
          />
          {children}
        </AppShell>
      </VendorProvider>
    </BusinessTimeZone>
  );
}
