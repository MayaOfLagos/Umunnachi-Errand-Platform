'use client';

import type { Column, RowData } from '@tanstack/react-table';
import { ArrowDownIcon, ArrowUpIcon, ChevronsUpDownIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { columnMeta, type AdminTableFeatures } from './features';

export interface DataTableColumnHeaderProps<TData extends RowData, TValue> {
  column: Column<AdminTableFeatures, TData, TValue>;
  title: string;
  className?: string;
}

/**
 * Sortable column header. Click toggles asc/desc and writes `?sort=&dir=`; non-sortable
 * columns render the plain title. Use in a column def:
 *
 *   header: ({ column }) => <DataTableColumnHeader column={column} title="Placed" />
 */
export function DataTableColumnHeader<TData extends RowData, TValue>({
  column,
  title,
  className,
}: DataTableColumnHeaderProps<TData, TValue>) {
  if (!column.getCanSort()) {
    return <span className={cn('font-medium', className)}>{title}</span>;
  }

  const sorted = column.getIsSorted();
  const nextDesc =
    sorted === 'asc'
      ? true
      : sorted === 'desc'
        ? false
        : (columnMeta(column).sortDescFirst ?? false);

  return (
    <Button
      type="button"
      variant="ghost"
      size="xs"
      data-sorted={sorted || undefined}
      onClick={() => column.toggleSorting(nextDesc)}
      aria-label={`Sort by ${title}${sorted ? `, currently ${sorted === 'asc' ? 'ascending' : 'descending'}` : ''}`}
      className={cn(
        'hover:text-foreground data-sorted:text-foreground -mx-2 h-7 gap-1 px-2 text-xs font-medium text-inherit',
        className,
      )}
    >
      {title}
      {sorted === 'asc' ? (
        <ArrowUpIcon className="size-3.5" />
      ) : sorted === 'desc' ? (
        <ArrowDownIcon className="size-3.5" />
      ) : (
        <ChevronsUpDownIcon className="size-3.5 opacity-50" />
      )}
    </Button>
  );
}
