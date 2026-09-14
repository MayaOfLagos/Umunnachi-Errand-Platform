'use client';

import * as React from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { usePathname } from 'next/navigation';
import {
  BoxesIcon,
  CheckIcon,
  ClipboardCheckIcon,
  ClipboardListIcon,
  LandmarkIcon,
  LifeBuoyIcon,
  LockIcon,
  PaletteIcon,
  ReceiptTextIcon,
  ShieldCheckIcon,
  StarIcon,
  StoreIcon,
  SunIcon,
  UtensilsCrossedIcon,
  WalletIcon,
  XIcon,
  type LucideIcon,
} from 'lucide-react';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar';
import { Logo } from '@/components/ahia/logo';
import { UserMenu } from '@/components/ahia/user-menu';
import { useVendorShell } from '@/components/ahia/vendor-provider';
import { lockReason, type FeatureKey } from '@/lib/entitlements';
import { cn } from '@/lib/utils';

interface NavItem {
  title: string;
  href: string;
  icon: LucideIcon;
  /** Locked items stay navigable; the page shows the reason. */
  feature?: FeatureKey;
  /** Which shell count to show as a badge. */
  count?: 'pendingOrders';
}
interface NavGroup {
  label: string | null;
  items: NavItem[];
}

const NAV: NavGroup[] = [
  {
    label: null,
    items: [
      { title: 'Today', href: '/', icon: SunIcon },
      {
        title: 'Orders',
        href: '/orders',
        icon: ClipboardListIcon,
        feature: 'orders',
        count: 'pendingOrders',
      },
      { title: 'Menu', href: '/menu', icon: UtensilsCrossedIcon, feature: 'menu' },
      { title: 'Inventory', href: '/inventory', icon: BoxesIcon, feature: 'inventory' },
      { title: 'Wallet', href: '/wallet', icon: WalletIcon, feature: 'wallet' },
      { title: 'Payouts', href: '/payouts', icon: LandmarkIcon, feature: 'payouts' },
      { title: 'Billing', href: '/billing', icon: ReceiptTextIcon },
      { title: 'Ratings', href: '/ratings', icon: StarIcon, feature: 'ratings' },
    ],
  },
  {
    label: 'Settings',
    items: [
      { title: 'Store', href: '/settings', icon: StoreIcon },
      { title: 'Preferences', href: '/preferences', icon: PaletteIcon },
      { title: 'Security', href: '/security', icon: ShieldCheckIcon },
      { title: 'Support', href: '/support', icon: LifeBuoyIcon },
    ],
  },
];

const ONBOARDING: NavItem = { title: 'Onboarding', href: '/onboarding', icon: ClipboardCheckIcon };

function isPathActive(pathname: string, href: string) {
  return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
}

/** The nav pill — inset 12px, radius 10, accent when active with the accent glow. */
const PILL =
  'h-auto gap-3 rounded-control px-3.5 py-2.5 text-[14px] font-medium text-text-muted transition-[background-color,color,box-shadow] duration-150 ease-out ' +
  'hover:bg-accent-soft hover:text-text active:bg-accent-soft active:text-text focus-visible:ring-0 ' +
  'data-active:bg-accent data-active:font-semibold data-active:text-on-accent data-active:shadow-glow-accent data-active:hover:bg-accent data-active:hover:text-on-accent ' +
  '[&>svg]:size-[18px] [&>svg]:shrink-0 ' +
  'group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:size-10! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0!';

export function VendorSidebar() {
  const pathname = usePathname();
  const { vendor, entitlements, counts } = useVendorShell();
  const { isMobile, state, setOpen, setOpenMobile } = useSidebar();
  const collapsed = state === 'collapsed';

  // Tablets start with the mini rail unless this browser has already chosen.
  React.useEffect(() => {
    if (document.cookie.includes('sidebar_state=')) return;
    if (window.matchMedia('(min-width: 768px) and (max-width: 1023px)').matches) setOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const groups = React.useMemo<NavGroup[]>(() => {
    if (entitlements && !entitlements.onboarding_complete) {
      return [{ label: null, items: [ONBOARDING] }, ...NAV];
    }
    return NAV;
  }, [entitlements]);

  const renderItem = (item: NavItem) => {
    const Icon = item.icon;
    const active = isPathActive(pathname, item.href);
    const locked = item.feature ? lockReason(entitlements, item.feature) : null;
    const count = item.count ? counts[item.count] : 0;
    return (
      <SidebarMenuItem key={item.href}>
        <SidebarMenuButton asChild isActive={active} tooltip={item.title} className={PILL}>
          <Link href={item.href as Route} onClick={() => isMobile && setOpenMobile(false)}>
            <Icon />
            <span className="truncate group-data-[collapsible=icon]:hidden">{item.title}</span>
            {count > 0 && (
              <span
                className={cn(
                  'rounded-pill ml-auto px-1.5 py-0.5 text-[11.5px] font-bold tabular-nums leading-none group-data-[collapsible=icon]:absolute group-data-[collapsible=icon]:-right-1 group-data-[collapsible=icon]:-top-1 group-data-[collapsible=icon]:ml-0',
                  active ? 'bg-on-accent/20 text-on-accent' : 'bg-accent text-on-accent',
                )}
                aria-label={`${count} waiting`}
              >
                {count > 99 ? '99+' : count}
              </span>
            )}
            {locked && !active && (
              <LockIcon
                className="size-3.5! text-text-faint ml-auto group-data-[collapsible=icon]:hidden"
                aria-label="Locked"
              />
            )}
            {active && (
              <CheckIcon
                className={cn(
                  'size-4! opacity-90 group-data-[collapsible=icon]:hidden',
                  count > 0 ? 'ml-1' : 'ml-auto',
                )}
                aria-hidden
              />
            )}
          </Link>
        </SidebarMenuButton>
      </SidebarMenuItem>
    );
  };

  return (
    <Sidebar collapsible="icon" variant="sidebar" className="border-0">
      <SidebarHeader
        className={cn(
          'h-14 justify-center px-4 md:h-16',
          collapsed && !isMobile && 'items-center px-0',
          isMobile && 'pt-safe flex-row items-center justify-between',
        )}
      >
        <Link
          href={'/' as Route}
          aria-label={`${vendor.displayName} — Today`}
          onClick={() => isMobile && setOpenMobile(false)}
          className="rounded-control inline-flex min-w-0 items-center"
        >
          <Logo logoUrl={vendor.logoUrl} name={vendor.displayName} mark={collapsed && !isMobile} />
        </Link>
        {isMobile && (
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setOpenMobile(false)}
            className="rounded-control text-text-muted hover:bg-accent-soft hover:text-text grid size-10 place-items-center"
          >
            <XIcon className="size-5" />
          </button>
        )}
      </SidebarHeader>

      <SidebarContent className="gap-1 px-3 pt-1">
        {groups.map((group, i) => (
          <SidebarGroup key={group.label ?? i} className="p-0">
            {group.label && (
              <SidebarGroupLabel className="text-eyebrow mt-3 h-7 px-3.5">
                {group.label}
              </SidebarGroupLabel>
            )}
            <SidebarGroupContent>
              <SidebarMenu className="gap-1">{group.items.map(renderItem)}</SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      {isMobile && (
        <SidebarFooter className="pb-safe px-3">
          <UserMenu variant="footer" />
        </SidebarFooter>
      )}
    </Sidebar>
  );
}
