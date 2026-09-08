'use client';

import * as React from 'react';
import type { LucideIcon } from 'lucide-react';
import { CirclePlusIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Separator } from '@/components/ui/separator';
import { useTableSearchParams } from '@/hooks/use-table-search-params';
import type { StatusTone } from '@/lib/status';
import { cn } from '@/lib/utils';

export interface FacetOption {
  value: string;
  label: string;
  icon?: LucideIcon;
  /** Optional count shown right-aligned. */
  count?: number;
  /** Ignored here; present so `statusOptions()` output drops straight in. */
  tone?: StatusTone;
}

export interface DataTableFacetedFilterProps {
  /** The URL key: `?status=a,b`. */
  paramKey: string;
  title: string;
  options: readonly FacetOption[];
  /** One value at a time (radio-like) instead of multi-select. */
  single?: boolean;
  /** Search box inside the popover (default: when more than 6 options). */
  searchable?: boolean;
  className?: string;
}

/**
 * Multi-select facet on Popover + Command, writing `?<paramKey>=a,b` (page resets).
 *
 *   <DataTableFacetedFilter paramKey="status" title="Status" options={statusOptions('order')} />
 */
export function DataTableFacetedFilter({
  paramKey,
  title,
  options,
  single = false,
  searchable,
  className,
}: DataTableFacetedFilterProps) {
  const { params, setParams } = useTableSearchParams();
  const urlValues = params.facets[paramKey] ?? [];
  const urlKey = urlValues.join(',');
  const showSearch = searchable ?? options.length > 6;

  // Optimistic: the chip and the checks update on click; the URL (and the rows) follow
  // after the server round-trip, then re-sync here.
  const [selected, setSelected] = React.useState<Set<string>>(() => new Set(urlValues));
  React.useEffect(() => {
    setSelected(new Set(urlKey ? urlKey.split(',') : []));
  }, [urlKey]);

  const commit = (next: Set<string>) => {
    setSelected(next);
    setParams({ [paramKey]: next.size ? [...next] : null });
  };

  const toggle = (value: string) => {
    const next = new Set(selected);
    if (single) {
      if (next.has(value)) next.clear();
      else {
        next.clear();
        next.add(value);
      }
    } else if (next.has(value)) next.delete(value);
    else next.add(value);
    commit(next);
  };

  const clear = () => commit(new Set());

  const selectedOptions = options.filter((o) => selected.has(o.value));

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className={cn('rounded-pill border-hairline bg-surface shadow-card h-8 px-3', className)}
        >
          <CirclePlusIcon />
          {title}
          {selected.size > 0 && (
            <>
              <Separator orientation="vertical" className="data-vertical:h-4 mx-0.5" />
              <Badge
                variant="secondary"
                className="rounded-pill bg-accent-soft text-accent px-1.5 font-semibold lg:hidden"
              >
                {selected.size}
              </Badge>
              <div className="hidden gap-1 lg:flex">
                {selected.size > 2 ? (
                  <Badge
                    variant="secondary"
                    className="rounded-pill bg-accent-soft text-accent px-1.5 font-semibold"
                  >
                    {selected.size} selected
                  </Badge>
                ) : (
                  selectedOptions.map((o) => (
                    <Badge
                      key={o.value}
                      variant="secondary"
                      className="rounded-pill bg-accent-soft text-accent px-1.5 font-semibold"
                    >
                      {o.label}
                    </Badge>
                  ))
                )}
              </div>
            </>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-56 p-0" align="start">
        <Command>
          {showSearch && <CommandInput placeholder={title} />}
          <CommandList>
            <CommandEmpty>No results.</CommandEmpty>
            <CommandGroup>
              {options.map((option) => {
                const isSelected = selected.has(option.value);
                const Icon = option.icon;
                return (
                  <CommandItem
                    key={option.value}
                    value={option.value}
                    keywords={[option.label]}
                    onSelect={() => toggle(option.value)}
                    data-checked={isSelected}
                    aria-selected={isSelected}
                  >
                    {Icon && <Icon className="text-muted-foreground" />}
                    <span>{option.label}</span>
                    {option.count !== undefined && (
                      <span className="text-muted-foreground ml-auto font-mono text-xs tabular-nums">
                        {option.count}
                      </span>
                    )}
                  </CommandItem>
                );
              })}
            </CommandGroup>
            {selected.size > 0 && (
              <>
                <CommandSeparator />
                <CommandGroup>
                  <CommandItem onSelect={clear} className="justify-center text-center">
                    Clear {title.toLowerCase()}
                  </CommandItem>
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
