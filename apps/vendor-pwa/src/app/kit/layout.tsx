import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { AppShell } from '@/components/ahia/app-shell';
import { VendorProvider, type VendorShellInput } from '@/components/ahia/vendor-provider';
import { businessTimeZone } from '@/lib/time-zone';
import { permissiveEntitlements } from '@/lib/entitlements';
import { NO_SUPPORT_LINKS } from '@/lib/support';

export const metadata: Metadata = { title: 'Kit' };

/**
 * `/kit` — the component demo, on mock shell data so it works signed out (dev only;
 * the middleware opens it, this layout 404s it in production). Every shell action here
 * acts locally (`mock: true`).
 */
/** The demo renders server-side with whatever the module already holds. */
const KIT_TIME_ZONE = businessTimeZone();

export default function KitLayout({ children }: { children: ReactNode }) {
  if (process.env.NODE_ENV === 'production') notFound();

  const entitlements = permissiveEntitlements('kit-vendor');
  entitlements.features.analytics = false;
  entitlements.reasons.analytics = 'plan';
  entitlements.plan = { code: 'starter', name: 'Starter' };
  entitlements.status = 'active';

  const value: VendorShellInput = {
    user: { id: 'kit-user', name: 'Ngozi Okafor', phone: '+2348133310568', email: null },
    vendor: {
      id: 'kit-vendor',
      name: "Chef Obinna's Grill",
      displayName: "Chef Obinna's Grill",
      status: 'open',
      isOpen: true,
      isVerified: true,
      category: 'food',
      logoUrl: null,
    },
    entitlements,
    counts: { pendingOrders: 3, unreadNotifications: 2 },
    lastAttendance: {
      action: 'open',
      at: new Date(new Date().setHours(8, 12, 0, 0)).toISOString(),
      actorName: 'Ngozi Okafor',
    },
    // No number in a demo either: the admin-locked example draws no support button.
    support: NO_SUPPORT_LINKS,
    // The demo names no promise and no lock list: every one of them is an admin
    // setting, and /kit does not read the database.
    platform: {
      kycTurnaround: null,
      featureKeys: [],
      lockedWhenLapsed: [],
      lockedOnPlatformPct: [],
      timeZone: KIT_TIME_ZONE,
      marketEpoch: null,
    },
    mock: true,
  };

  return (
    <VendorProvider value={value}>
      <AppShell>{children}</AppShell>
    </VendorProvider>
  );
}
