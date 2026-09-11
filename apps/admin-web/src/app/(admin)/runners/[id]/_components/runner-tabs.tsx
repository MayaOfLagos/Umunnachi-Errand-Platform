'use client';

import type { ReactNode } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const TAB_VALUES = [
  'overview',
  'billing',
  'earnings',
  'debt',
  'performance',
  'trips',
  'wallet',
  'payouts',
  'kyc',
  'logs',
] as const;

export interface RunnerTabsProps {
  overview: ReactNode;
  billing: ReactNode;
  earnings: ReactNode;
  debt: ReactNode;
  performance: ReactNode;
  trips: ReactNode;
  wallet: ReactNode;
  payouts: ReactNode;
  kyc: ReactNode;
  logs: ReactNode;
  /** Deep-link from `?tab=kyc` (the `/kyc` queue) or `?tab=earnings` (the revenue page). */
  defaultTab?: string;
}

/** Tab chrome only — each panel's data is fetched server-side in `page.tsx`. */
export function RunnerTabs({
  overview,
  billing,
  earnings,
  debt,
  performance,
  trips,
  wallet,
  payouts,
  kyc,
  logs,
  defaultTab,
}: RunnerTabsProps) {
  const initial =
    defaultTab && (TAB_VALUES as readonly string[]).includes(defaultTab) ? defaultTab : 'overview';

  return (
    <Tabs defaultValue={initial}>
      {/* Ten triggers are wider than a phone; scroll the strip, as /vendors does. */}
      <div className="-mx-1 overflow-x-auto px-1 pb-1">
        <TabsList className="w-max">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="billing">Billing</TabsTrigger>
          <TabsTrigger value="earnings">Earnings</TabsTrigger>
          <TabsTrigger value="debt">Debt</TabsTrigger>
          <TabsTrigger value="performance">Performance</TabsTrigger>
          <TabsTrigger value="trips">Trips</TabsTrigger>
          <TabsTrigger value="wallet">Wallet</TabsTrigger>
          <TabsTrigger value="payouts">Payouts</TabsTrigger>
          <TabsTrigger value="kyc">KYC</TabsTrigger>
          <TabsTrigger value="logs">Logs</TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="overview">{overview}</TabsContent>
      <TabsContent value="billing">{billing}</TabsContent>
      <TabsContent value="earnings">{earnings}</TabsContent>
      <TabsContent value="debt">{debt}</TabsContent>
      <TabsContent value="performance">{performance}</TabsContent>
      <TabsContent value="trips">{trips}</TabsContent>
      <TabsContent value="wallet">{wallet}</TabsContent>
      <TabsContent value="payouts">{payouts}</TabsContent>
      <TabsContent value="kyc">{kyc}</TabsContent>
      <TabsContent value="logs">{logs}</TabsContent>
    </Tabs>
  );
}
