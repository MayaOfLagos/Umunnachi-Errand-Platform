import type { ReactNode } from 'react';
import { TopBar } from '@/components/layout/top-bar';
import { BottomNav } from '@/components/layout/bottom-nav';
import { DesktopSidebar } from '@/components/layout/desktop-sidebar';
import { DesktopTopBar } from '@/components/layout/desktop-topbar';
import { Toaster } from '@/components/toaster';

export default function CustomerLayout({ children }: { children: ReactNode }) {
  return (
    <div className="bg-cream text-ink min-h-screen">
      <DesktopSidebar />
      <TopBar />
      <div className="md:pl-64">
        <DesktopTopBar />
        <main className="overflow-x-hidden pb-28 md:pb-8">{children}</main>
      </div>
      <BottomNav />
      <Toaster />
    </div>
  );
}
