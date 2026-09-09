'use client';

import type { ReactNode } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const TAB_VALUES = ['overview', 'trips', 'wallet', 'payouts', 'kyc', 'logs'] as const;

export interface RunnerTabsProps {
  overview: ReactNode;
  trips: ReactNode;
  wallet: ReactNode;
  payouts: ReactNode;
  kyc: ReactNode;
  logs: ReactNode;
  /** Deep-link from `?tab=kyc` (e.g. the `/kyc` queue row link). */
  defaultTab?: string;
}

/** Tab chrome only — each panel's data is fetched server-side in `page.tsx`. */
export function RunnerTabs({
  overview,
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
      <div className="-mx-1 overflow-x-auto px-1 pb-1">
        <TabsList className="w-max">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="trips">Trips</TabsTrigger>
          <TabsTrigger value="wallet">Wallet</TabsTrigger>
          <TabsTrigger value="payouts">Payouts</TabsTrigger>
          <TabsTrigger value="kyc">KYC</TabsTrigger>
          <TabsTrigger value="logs">Logs</TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="overview">{overview}</TabsContent>
      <TabsContent value="trips">{trips}</TabsContent>
      <TabsContent value="wallet">{wallet}</TabsContent>
      <TabsContent value="payouts">{payouts}</TabsContent>
      <TabsContent value="kyc">{kyc}</TabsContent>
      <TabsContent value="logs">{logs}</TabsContent>
    </Tabs>
  );
}
