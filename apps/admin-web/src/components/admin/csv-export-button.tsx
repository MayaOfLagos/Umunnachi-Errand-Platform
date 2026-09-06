'use client';

import * as React from 'react';
import { DownloadIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { toast } from '@/components/ui/toast';
import { csvFilename, downloadCsv, toCsv, type CsvColumn, type ToCsvOptions } from '@/lib/csv';

export interface CsvExportButtonProps<T> {
  /** Rows to export — the current page, or everything you loaded for the export. */
  rows?: readonly T[];
  /** Or fetch on click (e.g. a server action returning all matching rows). */
  getRows?: () => Promise<readonly T[]>;
  columns: readonly CsvColumn<T>[];
  /** Base name; the date is appended: `orders` → `orders-2026-09-06.csv`. */
  filename: string;
  label?: string;
  csvOptions?: ToCsvOptions;
  size?: 'xs' | 'sm' | 'default';
  variant?: 'outline' | 'ghost' | 'secondary';
  disabled?: boolean;
  className?: string;
}

/**
 * Client-side CSV download (RFC 4180, BOM for Excel). Put it in `DataTableToolbar`'s `actions`.
 *
 *   <CsvExportButton rows={rows} columns={ORDER_CSV_COLUMNS} filename="orders" />
 */
export function CsvExportButton<T>({
  rows,
  getRows,
  columns,
  filename,
  label = 'Export CSV',
  csvOptions,
  size = 'sm',
  variant = 'outline',
  disabled,
  className,
}: CsvExportButtonProps<T>) {
  const [isPending, startTransition] = React.useTransition();
  const nothing = !getRows && (!rows || rows.length === 0);

  const run = () => {
    startTransition(async () => {
      try {
        const data = getRows ? await getRows() : (rows ?? []);
        if (data.length === 0) {
          toast.add({
            title: 'Nothing to export',
            description: 'No rows match the current view.',
            type: 'info',
          });
          return;
        }
        downloadCsv(csvFilename(filename), toCsv(data, columns, csvOptions));
        toast.add({
          title: 'Export ready',
          description: `${data.length.toLocaleString('en-NG')} rows · ${csvFilename(filename)}`,
          type: 'success',
        });
      } catch (e) {
        toast.add({
          title: 'Export failed',
          description: e instanceof Error ? e.message : 'Try again.',
          type: 'error',
        });
      }
    });
  };

  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      onClick={run}
      disabled={disabled || nothing || isPending}
      className={className}
    >
      {isPending ? <Spinner /> : <DownloadIcon />}
      {label}
    </Button>
  );
}
