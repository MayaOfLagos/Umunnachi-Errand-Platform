'use client';

import * as React from 'react';
import { SearchIcon, XIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group';
import { useTableSearchParams } from '@/hooks/use-table-search-params';
import { hasActiveFilters } from '@/lib/table-search-params';
import { cn } from '@/lib/utils';
import { DataTableViewOptions } from './data-table-view-options';

export interface DataTableToolbarProps {
  /** Placeholder for the search box, e.g. "Search orders by ref, customer…". */
  searchPlaceholder?: string;
  /** Hide the search box for lists with nothing sensible to search. */
  searchable?: boolean;
  /** Debounce before `?q=` updates (ms). */
  debounceMs?: number;
  /** Facet filters (`DataTableFacetedFilter`…). */
  children?: React.ReactNode;
  /** Right-aligned controls — an export button, a primary action. */
  actions?: React.ReactNode;
  /** The column visibility toggle (default false on the vendor app; opt in for wide tables). */
  showViewOptions?: boolean;
  className?: string;
}

/**
 * Search (on a surface) + facet pills + reset + optional view options, all bound to the URL.
 * Renders inside `<DataTable>` (needs its context for the column toggle).
 */
export function DataTableToolbar({
  searchPlaceholder = 'Search…',
  searchable = true,
  debounceMs = 300,
  children,
  actions,
  showViewOptions = false,
  className,
}: DataTableToolbarProps) {
  const { params, setParams, clearFilters } = useTableSearchParams();
  const urlQuery = params.q;

  const [value, setValue] = React.useState(urlQuery);
  const lastPushed = React.useRef(urlQuery);

  // Adopt external URL changes (reset button, back navigation) without clobbering typing.
  React.useEffect(() => {
    if (urlQuery !== lastPushed.current) {
      lastPushed.current = urlQuery;
      setValue(urlQuery);
    }
  }, [urlQuery]);

  // Debounce keystrokes into `?q=` with `replace` so history stays clean.
  React.useEffect(() => {
    if (value === lastPushed.current) return;
    const t = setTimeout(() => {
      lastPushed.current = value;
      setParams({ q: value.trim() || null }, { replace: true });
    }, debounceMs);
    return () => clearTimeout(t);
  }, [value, debounceMs, setParams]);

  const flush = () => {
    if (value === lastPushed.current) return;
    lastPushed.current = value;
    setParams({ q: value.trim() || null }, { replace: true });
  };

  const clearSearch = () => {
    setValue('');
    lastPushed.current = '';
    setParams({ q: null }, { replace: true });
  };

  const active = hasActiveFilters(params);

  return (
    <div
      data-slot="data-table-toolbar"
      className={cn('flex flex-wrap items-center gap-2', className)}
    >
      {searchable && (
        <InputGroup className="rounded-control bg-surface shadow-card h-10 w-full sm:w-72">
          <InputGroupAddon>
            <SearchIcon className="text-text-faint" />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            role="searchbox"
            aria-label={searchPlaceholder}
            placeholder={searchPlaceholder}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') flush();
              if (e.key === 'Escape' && value) clearSearch();
            }}
            className="text-base md:text-sm [&::-webkit-search-cancel-button]:hidden"
          />
          {value && (
            <InputGroupAddon align="inline-end">
              <InputGroupButton size="icon-xs" aria-label="Clear search" onClick={clearSearch}>
                <XIcon />
              </InputGroupButton>
            </InputGroupAddon>
          )}
        </InputGroup>
      )}

      {children}

      {active && (
        <Button variant="ghost" size="sm" onClick={clearFilters} className="rounded-pill">
          Reset
          <XIcon />
        </Button>
      )}

      {(actions || showViewOptions) && (
        <div className="ml-auto flex items-center gap-2">
          {actions}
          {showViewOptions && <DataTableViewOptions />}
        </div>
      )}
    </div>
  );
}
