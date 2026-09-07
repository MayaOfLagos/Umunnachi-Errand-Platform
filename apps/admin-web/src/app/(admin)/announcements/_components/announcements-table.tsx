'use client';

import * as React from 'react';
import { PencilLineIcon, Trash2Icon } from 'lucide-react';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import {
  DataTable,
  DataTableColumnHeader,
  DataTableFacetedFilter,
  DataTableToolbar,
  createAdminColumnHelper,
} from '@/components/admin/data-table';
import { formatDateTime, RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { statusOptions } from '@/lib/status';
import type { SortDir } from '@/lib/table-search-params';
import { deleteAnnouncement } from '../_lib/actions';
import type { AnnouncementRow } from '../_lib/queries';
import { ANNOUNCEMENT_STATE_OPTIONS, announcementStateMeta } from '../_lib/state';
import { AnnouncementActiveSwitch } from './announcement-active-switch';
import { AnnouncementDialog } from './announcement-dialog';

const col = createAdminColumnHelper<AnnouncementRow>();

const columns = col.columns([
  col.accessor('title', {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Title" />,
    cell: ({ getValue }) => <span className="font-medium">{getValue()}</span>,
  }),
  col.accessor('state', {
    id: 'state',
    header: 'State',
    enableSorting: false,
    cell: ({ getValue }) => {
      const meta = announcementStateMeta(getValue());
      return (
        <StatusBadge tone={meta.tone} dot>
          {meta.label}
        </StatusBadge>
      );
    },
  }),
  col.accessor('audience', {
    id: 'audience',
    header: 'Audience',
    enableSorting: false,
    cell: ({ getValue }) => (
      <div className="flex flex-wrap gap-1">
        {(getValue() ?? []).map((role) => (
          <StatusBadge key={role} kind="role" value={role} />
        ))}
      </div>
    ),
  }),
  col.accessor('starts_at', {
    id: 'window',
    header: ({ column }) => <DataTableColumnHeader column={column} title="Window" />,
    cell: ({ row }) => (
      <span className="text-muted-foreground whitespace-nowrap text-xs">
        {formatDateTime(row.original.starts_at)} →{' '}
        {row.original.ends_at ? formatDateTime(row.original.ends_at) : 'No end date'}
      </span>
    ),
  }),
  col.accessor('is_active', {
    id: 'is_active',
    header: 'Active',
    enableSorting: false,
    cell: ({ row }) => <AnnouncementActiveSwitch row={row.original} />,
  }),
  col.accessor('author_name', {
    id: 'author_name',
    header: 'Author',
    enableSorting: false,
    cell: ({ getValue }) => getValue() ?? <span className="text-muted-foreground">—</span>,
  }),
  col.accessor('updated_at', {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Updated" />,
    cell: ({ row }) => (
      <RelativeTime
        className="text-muted-foreground text-xs"
        value={row.original.updated_at}
        fallback="Never"
      />
    ),
    meta: { sortDescFirst: true },
  }),
]);

export interface AnnouncementsTableProps {
  rows: AnnouncementRow[];
  total: number;
  page: number;
  size: number;
  sort: string | null;
  dir: SortDir;
}

export function AnnouncementsTable({
  rows,
  total,
  page,
  size,
  sort,
  dir,
}: AnnouncementsTableProps) {
  const [editing, setEditing] = React.useState<AnnouncementRow | null>(null);
  const [deleting, setDeleting] = React.useState<AnnouncementRow | null>(null);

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
        caption="Announcements"
        getRowId={(row) => row.id ?? ''}
        rowActionsLabel={(row) => `Actions for ${row.title ?? 'announcement'}`}
        rowActions={(row) => (
          <>
            <DropdownMenuItem onSelect={() => setEditing(row)}>
              <PencilLineIcon />
              Edit
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(row)}>
              <Trash2Icon />
              Delete
            </DropdownMenuItem>
          </>
        )}
      >
        <DataTableToolbar searchPlaceholder="Search title…">
          <DataTableFacetedFilter
            paramKey="audience"
            title="Audience"
            options={statusOptions('role')}
          />
          <DataTableFacetedFilter
            paramKey="state"
            title="State"
            options={ANNOUNCEMENT_STATE_OPTIONS}
          />
        </DataTableToolbar>
      </DataTable>

      {/* Keyed so the form fully resets between different rows (or "new"). */}
      <AnnouncementDialog
        key={editing?.id ?? 'none'}
        announcement={editing}
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
      />

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        variant="destructive"
        title={deleting ? `Delete "${deleting.title}"?` : 'Delete announcement?'}
        description="Removed everywhere immediately — customers, runners or vendors currently seeing this banner stop seeing it. This cannot be undone."
        confirmLabel="Delete announcement"
        onConfirm={() => deleteAnnouncement({ id: deleting?.id ?? '' })}
        successToast={{ title: 'Announcement deleted' }}
      />
    </>
  );
}
