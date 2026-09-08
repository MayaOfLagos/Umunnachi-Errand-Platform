'use client';

import { ClipboardListIcon } from 'lucide-react';
import {
  DataTable,
  DataTableFacetedFilter,
  DataTableToolbar,
} from '@/components/ahia/data-table';
import { EmptyState } from '@/components/ahia/states';
import type { SortDir } from '@/lib/table-search-params';
import { statusOptions } from '@/lib/status';
import { LEDGER_COLUMNS, type LedgerRow } from './ledger-columns';

export function LedgerTable({
  rows,
  total,
  page,
  size,
  sort,
  dir,
}: {
  rows: LedgerRow[];
  total: number;
  page: number;
  size: number;
  sort: string | null;
  dir: SortDir;
}) {
  return (
    <DataTable
      columns={LEDGER_COLUMNS}
      data={rows}
      total={total}
      page={page}
      size={size}
      sort={sort}
      dir={dir}
      caption="Wallet transactions"
      getRowId={(row, index) => row.id ?? String(index)}
      emptyState={
        <EmptyState
          variant="inline"
          icon={ClipboardListIcon}
          title="No transactions yet"
          description="Sales, fees and payouts land here as they happen."
        />
      }
    >
      <DataTableToolbar searchPlaceholder="Search by order, label or note…">
        <DataTableFacetedFilter
          paramKey="type"
          title="Type"
          options={statusOptions('transactionType')}
        />
        <DataTableFacetedFilter
          paramKey="status"
          title="Status"
          options={statusOptions('transaction')}
        />
      </DataTableToolbar>
    </DataTable>
  );
}
