'use client';

import { createContext, useContext } from 'react';
import type { ReactTable, RowData } from '@tanstack/react-table';
import type { AdminTableFeatures } from './features';

export interface DataTableContextValue {
  /** The table instance, erased to `RowData` so toolbar/pagination stay generic. */
  table: ReactTable<AdminTableFeatures, RowData>;
  total: number;
  page: number;
  size: number;
  /** Server said it is still loading (Suspense fallback / `isLoading` prop). */
  isLoading: boolean;
  /** A URL change is in flight — rows are stale until the server responds. */
  isPending: boolean;
}

export const DataTableContext = createContext<DataTableContextValue | null>(null);

export function useDataTable(): DataTableContextValue {
  const ctx = useContext(DataTableContext);
  if (!ctx) throw new Error('useDataTable() must be used inside <DataTable>.');
  return ctx;
}
