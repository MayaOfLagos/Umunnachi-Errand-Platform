'use client';

import * as React from 'react';
import { format, isValid, parse, startOfMonth, subDays } from 'date-fns';
import type { DateRange } from 'react-day-picker';
import { CalendarIcon, XIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ButtonGroup } from '@/components/ui/button-group';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Separator } from '@/components/ui/separator';
import { useIsDesktop } from '@/hooks/use-media-query';
import { useTableSearchParams } from '@/hooks/use-table-search-params';
import { cn } from '@/lib/utils';

const KEY_FORMAT = 'yyyy-MM-dd';

/** `2026-09-06` → local Date (undefined when malformed). */
export function parseDateKey(value: string | null | undefined): Date | undefined {
  if (!value) return undefined;
  const d = parse(value, KEY_FORMAT, new Date());
  return isValid(d) ? d : undefined;
}

/** Local-date key for the URL — no UTC shift at Lagos midnight. */
export function toDateKey(date: Date): string {
  return format(date, KEY_FORMAT);
}

export interface DateRangePreset {
  label: string;
  range: () => DateRange;
}

export const DEFAULT_DATE_PRESETS: DateRangePreset[] = [
  { label: 'Today', range: () => ({ from: new Date(), to: new Date() }) },
  {
    label: 'Yesterday',
    range: () => ({ from: subDays(new Date(), 1), to: subDays(new Date(), 1) }),
  },
  { label: 'Last 7 days', range: () => ({ from: subDays(new Date(), 6), to: new Date() }) },
  { label: 'Last 30 days', range: () => ({ from: subDays(new Date(), 29), to: new Date() }) },
  { label: 'This month', range: () => ({ from: startOfMonth(new Date()), to: new Date() }) },
];

export interface DateRangePickerProps {
  /** Button label when nothing is selected. */
  title?: string;
  /** URL keys (default `from` / `to`); ignored in controlled mode. */
  fromKey?: string;
  toKey?: string;
  /** Quick ranges; `false` hides them. */
  presets?: readonly DateRangePreset[] | false;
  /** Controlled mode — outside a DataTable (reports, dialogs). */
  value?: DateRange;
  onChange?: (range: DateRange | undefined) => void;
  className?: string;
}

function rangeLabel(range: DateRange | undefined, title: string): string {
  if (!range?.from && !range?.to) return title;
  const f = range.from ? format(range.from, 'd MMM yyyy') : null;
  const t = range.to ? format(range.to, 'd MMM yyyy') : null;
  if (f && t) {
    return f === t
      ? f
      : `${format(range.from as Date, range.from?.getFullYear() === range.to?.getFullYear() ? 'd MMM' : 'd MMM yyyy')} – ${t}`;
  }
  return f ? `From ${f}` : `Until ${t}`;
}

/**
 * Date-range facet on Popover + Calendar (range mode). URL-bound by default
 * (`?from=2026-08-01&to=2026-08-31`, page resets); pass `value`/`onChange` to control it.
 * Lifted from Chidi's `DateRangeFilter` with presets, an Apply step and local-date keys.
 *
 *   <DataTableToolbar>
 *     <DateRangePicker title="Placed" />
 *   </DataTableToolbar>
 */
export function DateRangePicker({
  title = 'Date',
  fromKey = 'from',
  toKey = 'to',
  presets = DEFAULT_DATE_PRESETS,
  value,
  onChange,
  className,
}: DateRangePickerProps) {
  const controlled = typeof onChange === 'function';
  const { params, setParams } = useTableSearchParams();
  const isDesktop = useIsDesktop();

  const urlRange = React.useMemo<DateRange | undefined>(() => {
    const from = parseDateKey(params.facets[fromKey]?.[0]);
    const to = parseDateKey(params.facets[toKey]?.[0]);
    return from || to ? { from, to } : undefined;
  }, [params.facets, fromKey, toKey]);

  const committed = controlled ? value : urlRange;
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState<DateRange | undefined>(committed);

  // Start every open from what is committed. Keyed on the instants, not the object, so a
  // controlled parent passing a fresh `{ from, to }` each render cannot clobber the draft.
  const committedKey = `${committed?.from?.getTime() ?? ''}-${committed?.to?.getTime() ?? ''}`;
  React.useEffect(() => {
    if (open) setDraft(committed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, committedKey]);

  const commit = (next: DateRange | undefined) => {
    const normalized = next?.from || next?.to ? next : undefined;
    if (controlled) onChange?.(normalized);
    else {
      setParams({
        [fromKey]: normalized?.from ? toDateKey(normalized.from) : null,
        [toKey]: normalized?.to ? toDateKey(normalized.to) : null,
      });
    }
    setOpen(false);
  };

  const active = Boolean(committed?.from || committed?.to);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      {/* The clear control is a sibling button, never nested inside the trigger. */}
      <ButtonGroup className={className}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            className={cn('border-dashed', active && 'border-solid')}
            aria-label={active ? `${title}: ${rangeLabel(committed, title)}` : title}
          >
            <CalendarIcon />
            {rangeLabel(committed, title)}
          </Button>
        </PopoverTrigger>
        {active && (
          <Button
            variant="outline"
            size="sm"
            aria-label={`Clear ${title.toLowerCase()}`}
            className="text-muted-foreground hover:text-foreground px-1.5"
            onClick={() => commit(undefined)}
          >
            <XIcon />
          </Button>
        )}
      </ButtonGroup>
      <PopoverContent className="w-auto p-0" align="start">
        <div className="flex flex-col sm:flex-row">
          {presets && presets.length > 0 && (
            <>
              <div className="flex flex-row flex-wrap gap-1 p-2 sm:w-36 sm:flex-col">
                {presets.map((p) => (
                  <Button
                    key={p.label}
                    variant="ghost"
                    size="sm"
                    className="justify-start"
                    onClick={() => commit(p.range())}
                  >
                    {p.label}
                  </Button>
                ))}
              </div>
              <Separator orientation="vertical" className="hidden sm:block" />
              <Separator className="sm:hidden" />
            </>
          )}
          <div>
            <Calendar
              mode="range"
              numberOfMonths={isDesktop ? 2 : 1}
              defaultMonth={draft?.from ?? committed?.from}
              selected={draft}
              onSelect={(next) => setDraft(next)}
            />
            <div className="flex items-center justify-between gap-2 border-t p-2">
              <span className="text-muted-foreground px-1 text-xs">
                {rangeLabel(draft, 'Pick a start and end')}
              </span>
              <div className="flex gap-1">
                {(draft?.from || draft?.to) && (
                  <Button variant="ghost" size="sm" onClick={() => setDraft(undefined)}>
                    Clear
                  </Button>
                )}
                <Button
                  size="sm"
                  onClick={() => commit(draft)}
                  disabled={!draft?.from && !draft?.to && !active}
                >
                  Apply
                </Button>
              </div>
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Kept for code written against Chidi's growth helper. */
export const DateRangeFilter = DateRangePicker;
