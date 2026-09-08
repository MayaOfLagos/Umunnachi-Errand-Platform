import type { ReactNode } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { AppShell } from '@/components/ahia/app-shell';
import { LapseBanner } from '@/components/ahia/lapse-banner';
import { VendorProvider, type VendorShellInput } from '@/components/ahia/vendor-provider';
import { getShellStats, getVendorContext } from '@/lib/vendor';

export default async function VendorLayout({ children }: { children: ReactNode }) {
  // Middleware already gated the session and the role; resolve the stall once here and
  // publish it to the shell (sidebar counts, stall control, user menu) through context.
  const ctx = await getVendorContext();
  if (!ctx) redirect('/login');
  if (!ctx.vendor) redirect('/unauthorized');

  const [stats, cookieStore] = await Promise.all([getShellStats(ctx.vendor.id), cookies()]);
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
  };

  return (
    <VendorProvider value={value}>
      <AppShell defaultOpen={defaultOpen}>
        <LapseBanner entitlements={ctx.entitlements} className="mb-4" />
        {children}
      </AppShell>
    </VendorProvider>
  );
}
