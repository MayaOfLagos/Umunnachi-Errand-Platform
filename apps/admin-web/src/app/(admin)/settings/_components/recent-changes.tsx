'use client';

/**
 * The Recent changes rail: the last 20 rows of `admin_settings_history`, each
 * collapsed to "key · who · when" and expandable to a from → to diff built by
 * the kit's `JsonDiff`.
 *
 * The history table is append-only and written by a trigger, so this is the
 * honest record of what actually changed — including changes made through an
 * approval rather than a direct edit.
 */

import * as React from 'react';
import { ChevronRightIcon, HistoryIcon } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { EmptyState } from '@/components/admin/empty-state';
import { JsonDiff } from '@/components/admin/json-viewer';
import { RelativeTime } from '@/components/admin/relative-time';
import { metaFor } from '@/components/settings/key-meta';
import { formatSettingValue } from '@/components/settings/setting-value';
import type { HistoryRow } from '../_lib/queries';

export function RecentChanges({ rows }: { rows: HistoryRow[] }) {
  return (
    <Card className="lg:sticky lg:top-20">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <HistoryIcon className="size-4" />
          Recent changes
        </CardTitle>
        <CardDescription>
          The last {rows.length || 20} settings changes, newest first. Open one to see exactly what
          moved.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <EmptyState
            size="sm"
            bordered={false}
            icon={HistoryIcon}
            title="No changes yet"
            description="Every edit lands here the moment it is applied."
          />
        ) : (
          <ul className="flex flex-col">
            {rows.map((row) => (
              <HistoryEntry key={row.id ?? `${row.key}-${row.changed_at}`} row={row} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function HistoryEntry({ row }: { row: HistoryRow }) {
  const meta = metaFor(row.key ?? '');
  return (
    <li className="border-b py-2 first:pt-0 last:border-b-0 last:pb-0">
      <Collapsible>
        <CollapsibleTrigger className="group/history hover:bg-muted/50 -mx-2 flex w-[calc(100%+1rem)] items-start gap-2 rounded-md px-2 py-1.5 text-left transition-colors">
          <ChevronRightIcon
            className="text-muted-foreground mt-0.5 size-4 shrink-0 transition-transform group-aria-expanded/history:rotate-90"
            aria-hidden
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{meta.label}</span>
            <span className="text-muted-foreground mt-0.5 flex flex-wrap items-baseline gap-1 text-xs">
              {/* A one-line summary, not the full renderer: this sits inside a button. */}
              <span className="text-foreground font-medium">
                {formatSettingValue(row.to_value, meta.type)}
              </span>
              <span>
                · {row.changed_by_name ?? 'system'} <RelativeTime value={row.changed_at} />
              </span>
            </span>
          </span>
        </CollapsibleTrigger>
        <CollapsibleContent className="pt-2">
          <code className="text-muted-foreground mb-2 block font-mono text-[11px]">{row.key}</code>
          <JsonDiff before={wrap(row.key, row.from_value)} after={wrap(row.key, row.to_value)} />
        </CollapsibleContent>
      </Collapsible>
    </li>
  );
}

/**
 * `JsonDiff` flattens objects to dotted paths, so a scalar setting would show
 * up as `(value)`. Wrapping in `{ <key>: value }` gives every row a real name.
 */
function wrap(key: string | null, value: unknown): Record<string, unknown> {
  return { [key ?? 'value']: value };
}
