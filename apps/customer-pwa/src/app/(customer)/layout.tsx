import type { ReactNode } from 'react';
import { Suspense } from 'react';
import { TopBar } from '@/components/layout/top-bar';
import { BottomNav } from '@/components/layout/bottom-nav';
import { OrdersLiveDot } from '@/components/layout/orders-live-dot';
import { DesktopSidebar } from '@/components/layout/desktop-sidebar';
import { DesktopTopBar } from '@/components/layout/desktop-topbar';
import { getViewer, greetingFor } from '@/lib/viewer';
import { Toaster } from '@/components/ui/toast';
import { CartBar } from '@/components/cart/cart-bar';

export default async function CustomerLayout({ children }: { children: ReactNode }) {
  // One profile read per request, shared with every page through `cache()`.
  const viewer = await getViewer();

  return (
    <div className="min-h-screen bg-cream text-ink">
      <DesktopSidebar viewer={viewer} />
      {/* The greeting is computed here, on the server, in Africa/Lagos time.
          Computing it in the client bar would hydrate to a different hour on
          a phone whose clock disagrees. */}
      <TopBar viewer={viewer} greeting={greetingFor()} />
      <div className="md:pl-64">
        <DesktopTopBar />
        <main className="overflow-x-hidden pb-28 md:pb-8">{children}</main>
      </div>
      <CartBar />
      <BottomNav
        ordersBadge={
          <Suspense fallback={null}>
            <OrdersLiveDot />
          </Suspense>
        }
      />
      {/* Mounted once. This app has no window.alert and no window.confirm —
          a browser dialog blocks the page and cannot be styled. */}
      <Toaster />
    </div>
  );
}
