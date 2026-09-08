'use client';

import type { CSSProperties, ReactNode } from 'react';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { TopBar } from '@/components/ahia/top-bar';
import { VendorSidebar } from '@/components/ahia/vendor-sidebar';

const SIDEBAR_VARS = {
  '--sidebar-width': '264px',
  '--sidebar-width-icon': '72px',
} as CSSProperties;

export interface AppShellProps {
  /** From the `sidebar_state` cookie, read in the layout (no flash). */
  defaultOpen?: boolean;
  children: ReactNode;
}

/**
 * One canvas; the sidebar (full / mini rail / phone drawer), the transparent top bar and
 * the content container. `Ctrl/⌘+B` and the persisted state come from `SidebarProvider`.
 * Render inside `<VendorProvider>`.
 */
export function AppShell({ defaultOpen = true, children }: AppShellProps) {
  return (
    <SidebarProvider defaultOpen={defaultOpen} style={SIDEBAR_VARS} className="bg-canvas">
      <VendorSidebar />
      <SidebarInset className="min-w-0 bg-canvas">
        <TopBar />
        <div
          data-slot="page"
          className="mx-auto w-full max-w-[1280px] flex-1 px-4 pt-2 pb-12 md:px-6 md:pt-4 lg:px-8"
        >
          {children}
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
