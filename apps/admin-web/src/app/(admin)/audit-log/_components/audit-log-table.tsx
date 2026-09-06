'use client';

import * as React from 'react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import {
  DataTable,
  DataTableColumnHeader,
  DataTableFacetedFilter,
  DataTableToolbar,
  createAdminColumnHelper,
} from '@/components/admin/data-table';
import { DateRangePicker } from '@/components/admin/date-range-picker';
import { RelativeTime } from '@/components/admin/relative-time';
import { UserChip } from '@/components/admin/user-chip';
import { entityHref, shortId } from '@/components/growth/entity-link';
import type { SortDir } from '@/lib/table-search-params';
import type { AuditLogRow } from '../_lib/queries';
import { AuditLogSheet } from './audit-log-sheet';

const col = createAdminColumnHelper<AuditLogRow>();

const columns = col.columns([
  col.accessor('created_at', {
    header: ({ column }) => <DataTableColumnHeader column={column} title="When" />,
    cell: ({ getValue }) => (
      <RelativeTime className="text-muted-foreground text-xs" value={getValue()} />
    ),
    meta: { sortDescFirst: true },
  }),
  col.accessor('actor_name', {
    id: 'actor_name',
    header: 'Actor',
    enableSorting: false,
    cell: ({ row }) => (
      <UserChip size="sm" name={row.original.actor_name} phone={row.original.actor_phone} />
    ),
  }),
  col.accessor('action', {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Action" />,
    cell: ({ getValue }) => (
      <Badge variant="outline" className="font-mono text-xs">
        {getValue()}
      </Badge>
    ),
  }),
  col.accessor('entity_type', {
    id: 'entity_type',
    header: 'Entity',
    enableSorting: false,
    cell: ({ row }) => {
      const { entity_type, entity_id } = row.original;
      if (!entity_type) return <span className="text-muted-foreground">—</span>;
      const href = entityHref(entity_type, entity_id);
      const label = (
        <span className="inline-flex items-center gap-1 text-xs">
          <span className="text-foreground">{entity_type}</span>
          <span className="text-muted-foreground font-mono">{shortId(entity_id)}</span>
        </span>
      );
      if (!href) return label;
      return (
        <Link
          href={href}
          onClick={(e) => e.stopPropagation()}
          className="inline-flex items-center gap-1 text-xs hover:underline"
        >
          {label}
        </Link>
      );
    },
  }),
  col.accessor('ip_address', {
    id: 'ip_address',
    header: 'IP',
    enableSorting: false,
    cell: ({ getValue }) => (
      <span className="text-muted-foreground font-mono text-xs">{getValue() ?? '—'}</span>
    ),
  }),
]);

export interface AuditLogTableProps {
  rows: AuditLogRow[];
  total: number;
  page: number;
  size: number;
  sort: string | null;
  dir: SortDir;
  actorOptions: { value: string; label: string; count: number }[];
  actionOptions: { value: string; label: string; count: number }[];
  entityTypeOptions: { value: string; label: string; count: number }[];
}

export function AuditLogTable({
  rows,
  total,
  page,
  size,
  sort,
  dir,
  actorOptions,
  actionOptions,
  entityTypeOptions,
}: AuditLogTableProps) {
  const [selected, setSelected] = React.useState<AuditLogRow | null>(null);

  return (
    <>
      <DataTable
        columns={columns}
        data={rows}
        total={total}
        page={page}
        size={size}
        sort={sort}
        dir={dir}
        caption="Audit log"
        getRowId={(row) => row.id ?? ''}
        onRowClick={(row) => setSelected(row)}
      >
        <DataTableToolbar searchPlaceholder="Search action, entity, actor…">
          <DataTableFacetedFilter paramKey="actor" title="Actor" options={actorOptions} />
          <DataTableFacetedFilter paramKey="action" title="Action" options={actionOptions} />
          <DataTableFacetedFilter
            paramKey="entity_type"
            title="Entity"
            options={entityTypeOptions}
          />
          <DateRangePicker title="Date" />
        </DataTableToolbar>
      </DataTable>

      <AuditLogSheet row={selected} onOpenChange={(open) => !open && setSelected(null)} />
    </>
  );
}
