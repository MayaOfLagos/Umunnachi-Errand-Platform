import type { ReactNode } from 'react';
import { TopBar } from '@/components/layout/top-bar';
import { BottomNav } from '@/components/layout/bottom-nav';
import { DesktopSidebar } from '@/components/layout/desktop-sidebar';
import { DesktopTopBar } from '@/components/layout/desktop-topbar';
import { getViewer } from '@/lib/viewer';
import { Toaster } from '@/components/ui/toast';
import { CartBar } from '@/components/cart/cart-bar';

export default async function CustomerLayout({ children }: { children: ReactNode }) {
  // One profile read per request, shared with every page through `cache()`.
  const viewer = await getViewer();

  return (
    <div className="min-h-screen bg-cream text-ink">
      <DesktopSidebar viewer={viewer} />
      <TopBar viewer={viewer} />
      <div className="md:pl-64">
        <DesktopTopBar />
        <main className="overflow-x-hidden pb-28 md:pb-8">{children}</main>
      </div>
      <CartBar />
      <BottomNav />
      {/* Mounted once. This app has no window.alert and no window.confirm —
          a browser dialog blocks the page and cannot be styled. */}
      <Toaster />
    </div>
  );
}
