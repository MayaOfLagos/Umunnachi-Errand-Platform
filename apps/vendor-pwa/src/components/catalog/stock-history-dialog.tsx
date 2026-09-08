'use client';

import * as React from 'react';
import { createBrowserClient } from '@errand/api-client/browser';
import { HistoryIcon } from 'lucide-react';
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
  ResponsiveDialogTrigger,
} from '@/components/ahia/responsive-dialog';
import { RelativeTime } from '@/components/ahia/display-client';
import { StatusBadge } from '@/components/ahia/status-badge';
import { EmptyState, ErrorState, ListSkeleton } from '@/components/ahia/states';
import { formatStock } from '@/components/catalog/units';
import type { InventoryEventRow, InventoryUnit } from '@/components/catalog/types';

export interface StockHistoryDialogProps {
  itemId: string;
  itemName: string;
  unit: InventoryUnit | null;
  trigger: React.ReactNode;
}

/** The item's `vendor_inventory_events` — fetched fresh each time the dialog opens. */
export function StockHistoryDialog({ itemId, itemName, unit, trigger }: StockHistoryDialogProps) {
  const [open, setOpen] = React.useState(false);
  const [rows, setRows] = React.useState<InventoryEventRow[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setRows(null);
    setError(null);
    const sb = createBrowserClient();
    sb.from('vendor_inventory_events')
      .select('*')
      .eq('item_id', itemId)
      .order('created_at', { ascending: false })
      .limit(50)
      .then(({ data, error: err }) => {
        if (cancelled) return;
        if (err) setError('Could not load this item’s history.');
        else setRows(data ?? []);
      });
    return () => {
      cancelled = true;
    };
  }, [open, itemId]);

  return (
    <ResponsiveDialog open={open} onOpenChange={setOpen}>
      <ResponsiveDialogTrigger asChild>{trigger}</ResponsiveDialogTrigger>
      <ResponsiveDialogContent>
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>Stock history — {itemName}</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            Every restock, sale, waste and correction, most recent first.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        <ResponsiveDialogBody>
          {rows === null && !error && <ListSkeleton rows={4} />}
          {error && <ErrorState variant="inline" message={error} />}
          {rows && rows.length === 0 && (
            <EmptyState
              variant="inline"
              icon={HistoryIcon}
              title="No stock movement yet"
              description="Restocks and adjustments will show up here."
            />
          )}
          {rows && rows.length > 0 && (
            <ul className="divide-hairline flex flex-col divide-y">
              {rows.map((row) => (
                <li key={row.id} className="flex items-center gap-3 py-3">
                  <StatusBadge kind="inventoryEvent" value={row.type} dot />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13.5px] font-medium">
                      {row.qty_delta != null && row.qty_delta > 0 ? '+' : ''}
                      {formatStock(row.qty_delta, unit)} · now {formatStock(row.qty_after, unit)}
                    </p>
                    {row.note && (
                      <p className="text-text-muted truncate text-[12.5px]">{row.note}</p>
                    )}
                    {row.order_ref && (
                      <p className="text-text-muted text-[12.5px]">Order #{row.order_ref}</p>
                    )}
                  </div>
                  <span className="text-meta shrink-0">
                    <RelativeTime value={row.created_at} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </ResponsiveDialogBody>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
