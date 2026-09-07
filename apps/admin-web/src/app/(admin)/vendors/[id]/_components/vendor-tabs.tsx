'use client';

import type { ReactNode } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export interface VendorTabsProps {
  overview: ReactNode;
  menu: ReactNode;
  orders: ReactNode;
  ratings: ReactNode;
  payouts: ReactNode;
}

/** Tab chrome only — each panel's data is fetched server-side in `page.tsx`. */
export function VendorTabs({ overview, menu, orders, ratings, payouts }: VendorTabsProps) {
  return (
    <Tabs defaultValue="overview">
      <TabsList>
        <TabsTrigger value="overview">Overview</TabsTrigger>
        <TabsTrigger value="menu">Menu</TabsTrigger>
        <TabsTrigger value="orders">Orders</TabsTrigger>
        <TabsTrigger value="ratings">Ratings</TabsTrigger>
        <TabsTrigger value="payouts">Payouts</TabsTrigger>
      </TabsList>
      <TabsContent value="overview">{overview}</TabsContent>
      <TabsContent value="menu">{menu}</TabsContent>
      <TabsContent value="orders">{orders}</TabsContent>
      <TabsContent value="ratings">{ratings}</TabsContent>
      <TabsContent value="payouts">{payouts}</TabsContent>
    </Tabs>
  );
}
