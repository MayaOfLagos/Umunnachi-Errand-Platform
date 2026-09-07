'use client';

import * as React from 'react';
import type { Route } from 'next';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ListIcon, MapIcon } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export interface RunnersTabsProps {
  fleet: React.ReactNode;
  map: React.ReactNode;
}

/**
 * Fleet / Map switcher, synced to `?view=` so a tab can be linked to or
 * screenshotted directly. The Fleet tab's own table state (`page`, `sort`, `q`,
 * facets) lives in the same URL and is untouched by switching tabs.
 */
export function RunnersTabs({ fleet, map }: RunnersTabsProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const view = searchParams.get('view') === 'map' ? 'map' : 'fleet';

  const setView = (next: string) => {
    const sp = new URLSearchParams(searchParams.toString());
    if (next === 'map') sp.set('view', 'map');
    else sp.delete('view');
    const qs = sp.toString();
    router.push((qs ? `${pathname}?${qs}` : pathname) as Route, { scroll: false });
  };

  return (
    <Tabs value={view} onValueChange={setView}>
      <TabsList>
        <TabsTrigger value="fleet">
          <ListIcon />
          Fleet
        </TabsTrigger>
        <TabsTrigger value="map">
          <MapIcon />
          Map
        </TabsTrigger>
      </TabsList>
      <TabsContent value="fleet" className="flex flex-col gap-4">
        {fleet}
      </TabsContent>
      <TabsContent value="map" className="flex flex-col gap-4">
        {map}
      </TabsContent>
    </Tabs>
  );
}
