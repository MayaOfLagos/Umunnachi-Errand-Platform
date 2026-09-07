'use client';

/**
 * Runner picker for "Reassign runner". A search box over an in-dialog list rather than a
 * `Combobox`: R-Ngozi-1 records that the Combobox's popover portals to `document.body` at
 * the same z-index as a Dialog, so its options paint on top but pointer events land on the
 * dialog and nothing can be clicked. A plain list inside the dialog body also behaves
 * better in the mobile Drawer, where a floating popup has nowhere to go.
 *
 * The fleet is dozens of people, so it is loaded once and filtered in the browser.
 */

import * as React from 'react';
import { CheckIcon, SearchIcon } from 'lucide-react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { StatusBadge } from '@/components/admin/status-badge';
import { initials } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { RunnerOption } from './order-actions';

export interface RunnerPickerProps {
  items: RunnerOption[];
  value: RunnerOption | null;
  onChange: (value: RunnerOption | null) => void;
  disabled?: boolean;
  loading?: boolean;
  /** Id for the search box, so a `FieldLabel` can point at it. */
  id?: string;
}

function matches(runner: RunnerOption, query: string): boolean {
  if (!query) return true;
  const haystack = [runner.name, runner.phone, runner.villageName]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return haystack.includes(query);
}

export function RunnerPicker({
  items,
  value,
  onChange,
  disabled,
  loading = false,
  id,
}: RunnerPickerProps) {
  const [query, setQuery] = React.useState('');
  const needle = query.trim().toLowerCase();
  const filtered = React.useMemo(
    () => items.filter((runner) => matches(runner, needle)),
    [items, needle],
  );

  return (
    <div className="flex flex-col gap-2">
      <InputGroup>
        <InputGroupAddon>
          <SearchIcon />
        </InputGroupAddon>
        <InputGroupInput
          id={id}
          type="search"
          role="searchbox"
          placeholder="Search a runner by name, phone or village…"
          value={query}
          disabled={disabled || loading}
          onChange={(e) => setQuery(e.target.value)}
          className="[&::-webkit-search-cancel-button]:hidden"
        />
      </InputGroup>

      <div
        role="listbox"
        aria-label="Runners"
        aria-busy={loading || undefined}
        className="max-h-64 overflow-y-auto rounded-lg border"
      >
        {loading ? (
          <p className="text-muted-foreground p-3 text-sm">Loading the fleet…</p>
        ) : filtered.length === 0 ? (
          <p className="text-muted-foreground p-3 text-sm">
            {items.length === 0
              ? 'No runner is available to take this order.'
              : 'No runner matches that search.'}
          </p>
        ) : (
          <ul className="divide-border divide-y">
            {filtered.map((runner) => {
              const selected = value?.value === runner.value;
              return (
                <li key={runner.value}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={selected}
                    disabled={disabled}
                    onClick={() => onChange(selected ? null : runner)}
                    className={cn(
                      'focus-visible:ring-ring/50 flex w-full items-center gap-2 p-2.5 text-left outline-none transition-colors focus-visible:ring-3 disabled:opacity-50',
                      selected ? 'bg-primary/5' : 'hover:bg-muted/50',
                    )}
                  >
                    <Avatar size="sm">
                      <AvatarFallback className="text-[10px] font-medium">
                        {initials(runner.name)}
                      </AvatarFallback>
                    </Avatar>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-medium">
                        {runner.name?.trim() || 'Unnamed runner'}
                      </span>
                      <span className="text-muted-foreground truncate text-xs">
                        {[
                          runner.phone,
                          runner.rating != null ? `${runner.rating.toFixed(1)}★` : null,
                          runner.activeOrderRef ? `on #${runner.activeOrderRef}` : null,
                          runner.villageName,
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'No contact on file'}
                      </span>
                    </span>
                    <StatusBadge kind="runner" value={runner.status} />
                    {selected && <CheckIcon aria-hidden className="text-primary size-4 shrink-0" />}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
