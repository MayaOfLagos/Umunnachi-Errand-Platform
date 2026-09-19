import type { ReactNode } from 'react';
import { Suspense } from 'react';
import { TopBar } from '@/components/layout/top-bar';
import { BottomNav } from '@/components/layout/bottom-nav';
import { OrdersLiveDot } from '@/components/layout/orders-live-dot';
import { DesktopSidebar } from '@/components/layout/desktop-sidebar';
import { DesktopTopBar } from '@/components/layout/desktop-topbar';
import { getViewer, greetingFor } from '@/lib/viewer';
import { getPublicSettings } from '@/lib/catalogue/queries';
import { readTimeZone, setBusinessTimeZone } from '@/lib/time-zone';
import { BusinessTimeZone } from '@/components/business-time-zone';
import { Toaster } from '@/components/ui/toast';
import { CartBar } from '@/components/cart/cart-bar';

export default async function CustomerLayout({ children }: { children: ReactNode }) {
  // One profile read per request, shared with every page through `cache()`.
  const [viewer, settings] = await Promise.all([
    getViewer(),
    getPublicSettings().catch(() => ({}) as Record<string, unknown>),
  ]);

  // `hours.timezone` decides what "today" means on every screen below. Set
  // before anything formats, and handed to the client so a date rendered after
  // hydration reads the same as the one the server sent (W8).
  const timeZone = readTimeZone(settings);
  setBusinessTimeZone(timeZone);

  return (
    <BusinessTimeZone value={timeZone}>
      <div className="bg-cream text-ink min-h-screen">
        <DesktopSidebar viewer={viewer} />
        {/* The greeting is computed here, on the server, in the platform's own
          timezone. Computing it in the client bar would hydrate to a different
          hour on a phone whose clock disagrees. */}
        <TopBar viewer={viewer} greeting={greetingFor()} />
        <div className="md:pl-64">
          <DesktopTopBar />
          {/* `clip`, not `hidden`: a non-visible overflow on one axis makes the
            element a scroll container, and a scroll container is where every
            `position: sticky` inside a page silently stops working. `clip`
            clips the same and scrolls nothing. Found by Phase 2 (05-FINDINGS). */}
          <main className="overflow-x-clip pb-28 md:pb-8">{children}</main>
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
    </BusinessTimeZone>
  );
}
