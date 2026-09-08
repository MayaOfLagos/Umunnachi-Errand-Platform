'use client';

import { MenuIcon, PanelLeftIcon } from 'lucide-react';
import { Kbd } from '@/components/ui/kbd';
import { useSidebar } from '@/components/ui/sidebar';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Logo } from '@/components/ahia/logo';
import { NotificationsMenu } from '@/components/ahia/notifications-menu';
import { StallControl } from '@/components/ahia/stall-control';
import { UserMenu } from '@/components/ahia/user-menu';
import { useVendorShell } from '@/components/ahia/vendor-provider';
import { cn } from '@/lib/utils';

function SidebarToggle({ className }: { className?: string }) {
  const { toggleSidebar, isMobile, open } = useSidebar();
  const button = (
    <button
      type="button"
      onClick={toggleSidebar}
      aria-label={isMobile ? 'Open menu' : open ? 'Collapse sidebar' : 'Expand sidebar'}
      aria-keyshortcuts="Control+B"
      className={cn(
        'grid size-10 place-items-center rounded-control text-text-muted transition-colors hover:bg-accent-soft hover:text-text',
        className,
      )}
    >
      <MenuIcon className="size-5 md:hidden" />
      <PanelLeftIcon className="hidden size-5 md:block" />
    </button>
  );
  if (isMobile) return button;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent side="bottom">
        Toggle sidebar <Kbd>Ctrl B</Kbd>
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * Transparent top bar: 56px on phones (menu · logo · bell), 64px from `md`
 * (toggle · stall control · bell + account). Sticks with a canvas blur so the
 * stall control is always reachable while scrolling.
 */
export function TopBar() {
  const { vendor } = useVendorShell();
  return (
    <header
      data-slot="top-bar"
      className="sticky top-0 z-20 bg-canvas/85 pt-safe backdrop-blur-md supports-[backdrop-filter]:bg-canvas/75"
    >
      <div className="mx-auto grid h-14 w-full max-w-[1280px] grid-cols-[1fr_auto_1fr] items-center px-3 md:h-16 md:px-4 lg:px-6">
        <div className="flex items-center">
          <SidebarToggle />
        </div>
        <div className="flex min-w-0 items-center justify-center">
          <Logo logoUrl={vendor.logoUrl} name={vendor.displayName} className="md:hidden" />
          <StallControl className="hidden md:inline-flex" />
        </div>
        <div className="flex items-center justify-end gap-1">
          <NotificationsMenu />
          <UserMenu className="hidden md:inline-flex" />
        </div>
      </div>
    </header>
  );
}
