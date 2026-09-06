'use client';

/**
 * The tabbed settings list. Tabs follow docs/CONFIG.md order and live in the
 * URL (`?tab=dispatch`) so a tab can be linked to and screenshotted. A search
 * (`?q=`) replaces the tabs with one flat list of matching keys, because when
 * you are hunting for a key you do not know which group it is in.
 *
 * One editor dialog serves the whole list — the row hands it the setting.
 */

import * as React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { SearchXIcon, SettingsIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ItemGroup } from '@/components/ui/item';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { EmptyState } from '@/components/admin/empty-state';
import { GROUP_META, metaFor, SETTING_GROUPS, type SettingGroup } from '@/components/settings/key-meta';
import { SettingEditorDialog } from './setting-editor-dialog';
import { SettingRowItem } from './setting-row';
import type { SettingRow } from '../_lib/queries';

export interface SettingsTabsProps {
  rows: SettingRow[];
  villages: string[];
  /** Active tab from the URL. */
  tab: SettingGroup;
  /** Search text from the URL. */
  q: string;
}

function matches(row: SettingRow, needle: string): boolean {
  const meta = metaFor(row.key);
  const haystack = `${row.key} ${meta.label} ${row.description ?? ''}`.toLowerCase();
  return haystack.includes(needle);
}

export function SettingsTabs({ rows, villages, tab, q }: SettingsTabsProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [editing, setEditing] = React.useState<SettingRow | null>(null);

  const grouped = React.useMemo(() => {
    const map = new Map<SettingGroup, SettingRow[]>();
    for (const row of rows) {
      const group = metaFor(row.key).group;
      const list = map.get(group);
      if (list) list.push(row);
      else map.set(group, [row]);
    }
    return map;
  }, [rows]);

  const groups = SETTING_GROUPS.filter((g) => (grouped.get(g)?.length ?? 0) > 0);
  const activeTab = groups.includes(tab) ? tab : (groups[0] ?? 'pricing');

  const setTab = (next: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('tab', next);
    params.delete('q');
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  const clearSearch = () => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete('q');
    router.replace(params.size ? `${pathname}?${params.toString()}` : pathname, { scroll: false });
  };

  const editor = (
    <SettingEditorDialog row={editing} villages={villages} onClose={() => setEditing(null)} />
  );

  // Searching: one flat list, no tabs.
  if (q.trim() !== '') {
    const needle = q.trim().toLowerCase();
    const found = rows.filter((r) => matches(r, needle));
    return (
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-muted-foreground text-sm">
            {found.length === 0
              ? `No setting matches “${q}”.`
              : `${found.length} ${found.length === 1 ? 'setting matches' : 'settings match'} “${q}”.`}
          </p>
          <Button variant="ghost" size="sm" onClick={clearSearch}>
            Clear search
          </Button>
        </div>
        {found.length === 0 ? (
          <EmptyState
            icon={SearchXIcon}
            title="Nothing matches that"
            description="Search by key (pricing.per_km_kobo), by name, or by any word in the description."
            action={
              <Button variant="outline" onClick={clearSearch}>
                Show every setting
              </Button>
            }
          />
        ) : (
          <ItemGroup className="gap-2">
            {found.map((row) => (
              <SettingRowItem key={row.key} row={row} onEdit={setEditing} />
            ))}
          </ItemGroup>
        )}
        {editor}
      </div>
    );
  }

  if (groups.length === 0) {
    return (
      <EmptyState
        icon={SettingsIcon}
        title="No settings in the table"
        description="Business config is seeded by the settings migration. If this list is empty the migration has not run against this project."
      />
    );
  }

  return (
    <>
      <Tabs value={activeTab} onValueChange={setTab} className="gap-4">
        <div className="-mx-1 overflow-x-auto px-1 pb-1">
          <TabsList variant="line" className="w-max">
            {groups.map((g) => (
              <TabsTrigger key={g} value={g}>
                {GROUP_META[g].label}
                <span className="text-muted-foreground ml-1 text-xs tabular-nums">
                  {grouped.get(g)?.length ?? 0}
                </span>
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        {groups.map((g) => (
          <TabsContent key={g} value={g} className="flex flex-col gap-3">
            <p className="text-muted-foreground text-sm">{GROUP_META[g].description}</p>
            <ItemGroup className="gap-2">
              {(grouped.get(g) ?? []).map((row) => (
                <SettingRowItem key={row.key} row={row} onEdit={setEditing} />
              ))}
            </ItemGroup>
          </TabsContent>
        ))}
      </Tabs>
      {editor}
    </>
  );
}
