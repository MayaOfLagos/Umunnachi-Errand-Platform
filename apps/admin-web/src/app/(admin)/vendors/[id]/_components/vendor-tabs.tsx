'use client';

import type { ReactNode } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const TAB_VALUES = [
  'overview',
  'menu',
  'orders',
  'ratings',
  'payouts',
  'account',
  'billing',
  'kyc',
  'logs',
] as const;

export interface VendorTabsProps {
  overview: ReactNode;
  menu: ReactNode;
  orders: ReactNode;
  ratings: ReactNode;
  payouts: ReactNode;
  account: ReactNode;
  billing: ReactNode;
  kyc: ReactNode;
  logs: ReactNode;
  /** Deep-link from `?tab=kyc` (e.g. the `/kyc` queue row link). */
  defaultTab?: string;
}

/** Tab chrome only — each panel's data is fetched server-side in `page.tsx`. */
export function VendorTabs({
  overview,
  menu,
  orders,
  ratings,
  payouts,
  account,
  billing,
  kyc,
  logs,
  defaultTab,
}: VendorTabsProps) {
  const initial =
    defaultTab && (TAB_VALUES as readonly string[]).includes(defaultTab) ? defaultTab : 'overview';

  return (
    <Tabs defaultValue={initial}>
      {/* Nine triggers are wider than a phone; scroll the strip like /settings does. */}
      <div className="-mx-1 overflow-x-auto px-1 pb-1">
        <TabsList className="w-max">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="menu">Menu</TabsTrigger>
          <TabsTrigger value="orders">Orders</TabsTrigger>
          <TabsTrigger value="ratings">Ratings</TabsTrigger>
          <TabsTrigger value="payouts">Payouts</TabsTrigger>
          <TabsTrigger value="account">Account</TabsTrigger>
          <TabsTrigger value="billing">Billing</TabsTrigger>
          <TabsTrigger value="kyc">KYC</TabsTrigger>
          <TabsTrigger value="logs">Logs</TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="overview">{overview}</TabsContent>
      <TabsContent value="menu">{menu}</TabsContent>
      <TabsContent value="orders">{orders}</TabsContent>
      <TabsContent value="ratings">{ratings}</TabsContent>
      <TabsContent value="payouts">{payouts}</TabsContent>
      <TabsContent value="account">{account}</TabsContent>
      <TabsContent value="billing">{billing}</TabsContent>
      <TabsContent value="kyc">{kyc}</TabsContent>
      <TabsContent value="logs">{logs}</TabsContent>
    </Tabs>
  );
}
