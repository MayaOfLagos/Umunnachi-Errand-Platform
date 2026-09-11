'use client';

import type { ReactNode } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const TAB_VALUES = ['overview', 'bands', 'runners', 'vendors'] as const;

export interface RevenueTabsProps {
  overview: ReactNode;
  bands: ReactNode;
  runners: ReactNode;
  vendors: ReactNode;
  defaultTab?: string;
}

/** Tab chrome only — every panel's data is fetched server-side in `page.tsx`. */
export function RevenueTabs({ overview, bands, runners, vendors, defaultTab }: RevenueTabsProps) {
  const initial =
    defaultTab && (TAB_VALUES as readonly string[]).includes(defaultTab) ? defaultTab : 'overview';

  return (
    <Tabs defaultValue={initial}>
      <div className="-mx-1 overflow-x-auto px-1 pb-1">
        <TabsList className="w-max">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="bands">Trip distance</TabsTrigger>
          <TabsTrigger value="runners">By runner</TabsTrigger>
          <TabsTrigger value="vendors">By vendor</TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="overview">{overview}</TabsContent>
      <TabsContent value="bands">{bands}</TabsContent>
      <TabsContent value="runners">{runners}</TabsContent>
      <TabsContent value="vendors">{vendors}</TabsContent>
    </Tabs>
  );
}
