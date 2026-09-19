'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { Route } from 'next';

import { NavSecondary } from '@/components/nav-secondary';
import { NavUser } from '@/components/nav-user';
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
  BadgeCheckIcon,
  BellRing,
  BadgeCheck,
  Bike,
  ClipboardList,
  ClipboardCheck,
  Coins,
  Flag,
  Gauge,
  Gift,
  History,
  LifeBuoyIcon,
  Megaphone,
  ReceiptText,
  Receipt,
  RefreshCcw,
  SendIcon,
  Settings,
  ShoppingBasket,
  Sparkles,
  Store,
  Tags,
  UserCog,
  Users,
  Wallet,
  WalletCards,
} from 'lucide-react';

// sidebar-08 block (inset variant) with a flat grouped nav: every page is
// visible under its section label, no collapsing. Block components used
// as shipped: Sidebar primitives, NavSecondary (bottom links), NavUser (footer).
// Nav inventory per docs/ADMIN-SPEC.md.

type NavItem = { title: string; url: string; icon: React.ComponentType<{ className?: string }> };
type NavGroup = { label: string; items: NavItem[] };

const nav: NavGroup[] = [
  {
    label: 'Overview',
    items: [
      { title: 'Dashboard', url: '/', icon: Gauge },
      { title: 'Live orders', url: '/orders', icon: Activity },
    ],
  },
  {
    label: 'Commerce',
    items: [
      { title: 'Vendors', url: '/vendors', icon: Store },
      { title: 'Menu items', url: '/menu', icon: ShoppingBasket },
      { title: 'Categories', url: '/categories', icon: Tags },
      { title: 'KYC review', url: '/kyc', icon: BadgeCheck },
    ],
  },
  {
    label: 'Fulfillment',
    items: [
      { title: 'Orders', url: '/orders-all', icon: ClipboardList },
      { title: 'Runners', url: '/runners', icon: Bike },
      { title: 'Dispatch monitor', url: '/dispatch', icon: Sparkles },
    ],
  },
  {
    label: 'People',
    items: [
      { title: 'Customers', url: '/customers', icon: Users },
      { title: 'Roles & access', url: '/roles', icon: UserCog },
    ],
  },
  {
    label: 'Money',
    items: [
      { title: 'Revenue', url: '/revenue', icon: Coins },
      { title: 'Payments', url: '/payments', icon: WalletCards },
      { title: 'Payouts', url: '/payouts', icon: Wallet },
      { title: 'Refunds', url: '/refunds', icon: RefreshCcw },
      { title: 'Wallet recon', url: '/wallet-recon', icon: ReceiptText },
      { title: 'Subscription plans', url: '/plans', icon: Receipt },
    ],
  },
  {
    label: 'Growth',
    items: [
      { title: 'Referrals', url: '/referrals', icon: Gift },
      { title: 'Notifications sent', url: '/notifications', icon: BellRing },
    ],
  },
  {
    label: 'Platform',
    items: [
      { title: 'System settings', url: '/settings', icon: Settings },
      { title: 'Feature flags', url: '/feature-flags', icon: Flag },
      { title: 'Vendor requirements', url: '/onboarding-config', icon: ClipboardCheck },
      { title: 'Audit log', url: '/audit-log', icon: History },
      { title: 'Announcements', url: '/announcements', icon: Megaphone },
    ],
  },
];

/**
 * The two bottom links are admin settings, passed in from the layout
 * (`admin.support_email`, `admin.feedback_email`). No domain has been bought
 * yet, so both ship empty and a link with no address is not drawn at all —
 * better than a mailto: that opens a mail client addressed to nobody. Owner
 * decision 3, 2026-09-18.
 */
export interface AdminContacts {
  supportEmail: string | null;
  feedbackEmail: string | null;
}

function secondaryNav(contacts: AdminContacts) {
  const items: { title: string; url: string; icon: React.ReactNode }[] = [];
  if (contacts.supportEmail) {
    items.push({
      title: 'Support',
      url: `mailto:${contacts.supportEmail}`,
      icon: <LifeBuoyIcon />,
    });
  }
  if (contacts.feedbackEmail) {
    items.push({
      title: 'Feedback',
      url: `mailto:${contacts.feedbackEmail}`,
      icon: <SendIcon />,
    });
  }
  return items;
}

function isPathActive(pathname: string, url: string) {
  return url === '/' ? pathname === '/' : pathname === url || pathname.startsWith(`${url}/`);
}

export function AppSidebar({
  user,
  contacts,
  ...props
}: React.ComponentProps<typeof Sidebar> & {
  user: { name: string; phone: string | null; email: string | null };
  contacts: AdminContacts;
}) {
  const pathname = usePathname();
  const navSecondary = secondaryNav(contacts);

  return (
    <Sidebar variant="inset" {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <Link href={'/' as Route}>
                <div className="bg-sidebar-primary text-sidebar-primary-foreground flex aspect-square size-8 items-center justify-center rounded-lg">
                  <BadgeCheckIcon className="size-4" />
                </div>
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-medium">Errand</span>
                  <span className="truncate text-xs">Ops · Admin</span>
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
                  const Icon = item.icon;
                  return (
                    <SidebarMenuItem key={item.url}>
                      <SidebarMenuButton
                        asChild
                        isActive={isPathActive(pathname, item.url)}
                        tooltip={item.title}
                      >
                        <Link href={item.url as Route}>
                          <Icon />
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
        {navSecondary.length > 0 && <NavSecondary items={navSecondary} className="mt-auto" />}
      </SidebarContent>

      <SidebarFooter>
        <NavUser
          user={{
            name: user.name,
            email: user.email ?? user.phone ?? '—',
            avatar: '',
          }}
        />
      </SidebarFooter>
    </Sidebar>
  );
}
