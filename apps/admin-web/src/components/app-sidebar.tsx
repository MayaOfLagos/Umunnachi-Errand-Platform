'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { Route } from 'next';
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
} from '@/components/ui/sidebar';
import {
  Activity,
  BadgeCheck,
  BellRing,
  Bike,
  ClipboardList,
  Flag,
  Gauge,
  Gift,
  History,
  Megaphone,
  ReceiptText,
  RefreshCcw,
  Settings,
  ShieldCheck,
  ShoppingBasket,
  Sparkles,
  Store,
  Tags,
  UserCog,
  Users,
  Wallet,
  WalletCards,
} from 'lucide-react';
import { NavUser } from '@/components/nav-user';

// href intentionally `string` — many of these routes are stubs; typedRoutes
// enforcement moves to individual usage sites.
type NavItem = { title: string; href: string; icon: React.ComponentType<{ className?: string }> };
type NavGroup = { label: string; items: NavItem[] };

const nav: NavGroup[] = [
  {
    label: 'Overview',
    items: [
      { title: 'Dashboard', href: '/', icon: Gauge },
      { title: 'Live orders', href: '/orders', icon: Activity },
    ],
  },
  {
    label: 'Commerce',
    items: [
      { title: 'Vendors', href: '/vendors', icon: Store },
      { title: 'Menu items', href: '/menu', icon: ShoppingBasket },
      { title: 'Categories', href: '/categories', icon: Tags },
    ],
  },
  {
    label: 'Fulfillment',
    items: [
      { title: 'Orders', href: '/orders-all', icon: ClipboardList },
      { title: 'Runners', href: '/runners', icon: Bike },
      { title: 'Dispatch monitor', href: '/dispatch', icon: Sparkles },
    ],
  },
  {
    label: 'People',
    items: [
      { title: 'Customers', href: '/customers', icon: Users },
      { title: 'Roles & access', href: '/roles', icon: UserCog },
    ],
  },
  {
    label: 'Money',
    items: [
      { title: 'Payments', href: '/payments', icon: WalletCards },
      { title: 'Payouts', href: '/payouts', icon: Wallet },
      { title: 'Refunds', href: '/refunds', icon: RefreshCcw },
      { title: 'Wallet recon', href: '/wallet-recon', icon: ReceiptText },
    ],
  },
  {
    label: 'Growth',
    items: [
      { title: 'Referrals', href: '/referrals', icon: Gift },
      { title: 'Notifications sent', href: '/notifications', icon: BellRing },
    ],
  },
  {
    label: 'Platform',
    items: [
      { title: 'System settings', href: '/settings', icon: Settings },
      { title: 'Feature flags', href: '/feature-flags', icon: Flag },
      { title: 'Audit log', href: '/audit-log', icon: History },
      { title: 'Announcements', href: '/announcements', icon: Megaphone },
    ],
  },
];

export function AppSidebar({
  user,
  ...props
}: React.ComponentProps<typeof Sidebar> & {
  user: { name: string; phone: string | null; email: string | null };
}) {
  const pathname = usePathname();

  return (
    <Sidebar variant="inset" {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <Link href={'/' as Route}>
                <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                  <BadgeCheck className="size-4" />
                </div>
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-semibold">Errand</span>
                  <span className="truncate text-xs text-muted-foreground">Ops · Admin</span>
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        {nav.map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => {
                  const active =
                    item.href === '/'
                      ? pathname === '/'
                      : pathname.startsWith(item.href);
                  const Icon = item.icon;
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton asChild isActive={active} tooltip={item.title}>
                        <Link href={item.href as Route}>
                          <Icon className="size-4" />
                          <span>{item.title}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}

        <SidebarGroup className="mt-auto">
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip="Support">
                  <a href="mailto:ops@errand.ng">
                    <ShieldCheck className="size-4" />
                    <span>Support</span>
                  </a>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <NavUser
          user={{
            name: user.name,
            email: user.phone ?? user.email ?? '—',
            avatar: '',
          }}
        />
      </SidebarFooter>
    </Sidebar>
  );
}
