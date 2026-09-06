'use client';

import type * as React from 'react';
import { MoreHorizontalIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

export interface DataTableRowActionsProps {
  /** `DropdownMenuItem`s (and groups/separators/labels) from `@/components/ui/dropdown-menu`. */
  children: React.ReactNode;
  /** Accessible name of the trigger, e.g. "Actions for order A1B2C3". */
  label?: string;
  align?: 'start' | 'center' | 'end';
  className?: string;
}

/**
 * The `⋯` trigger + menu for a table row. Stops propagation so clickable rows don't fire.
 *
 * Opening a `ConfirmDialog` from an item: keep the dialog outside the menu and control it —
 *   const [confirm, setConfirm] = useState<'suspend' | null>(null);
 *   <DataTableRowActions label={`Actions for ${row.name}`}>
 *     <DropdownMenuItem onSelect={() => setConfirm('suspend')} variant="destructive">Suspend</DropdownMenuItem>
 *   </DataTableRowActions>
 *   <ConfirmDialog open={confirm === 'suspend'} onOpenChange={(o) => !o && setConfirm(null)} … />
 */
export function DataTableRowActions({
  children,
  label = 'Row actions',
  align = 'end',
  className,
}: DataTableRowActionsProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          className={cn('data-open:bg-muted -my-1', className)}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <MoreHorizontalIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align={align}
        className="w-auto min-w-44"
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
