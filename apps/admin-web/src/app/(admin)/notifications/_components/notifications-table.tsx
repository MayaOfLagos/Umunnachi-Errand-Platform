'use client';

import * as React from 'react';
import { RefreshCwIcon } from 'lucide-react';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import {
  DataTable,
  DataTableColumnHeader,
  DataTableFacetedFilter,
  DataTableToolbar,
  createAdminColumnHelper,
} from '@/components/admin/data-table';
import { DateRangePicker } from '@/components/admin/date-range-picker';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { UserChip } from '@/components/admin/user-chip';
import { statusOptions } from '@/lib/status';
import type { SortDir } from '@/lib/table-search-params';
import { resendNotification } from '../_lib/actions';
import type { NotificationRow, TemplateFacetOption } from '../_lib/queries';
import { NotificationSheet } from './notification-sheet';

const col = createAdminColumnHelper<NotificationRow>();

const columns = col.columns([
  col.accessor('channel', {
    header: 'Channel',
    enableSorting: false,
    cell: ({ getValue }) => <StatusBadge kind="channel" value={getValue()} />,
  }),
  col.accessor('user_name', {
    id: 'user_name',
    header: 'Recipient',
    enableSorting: false,
    cell: ({ row }) => (
      <UserChip size="sm" name={row.original.user_name} phone={row.original.user_phone} />
    ),
  }),
  col.accessor('template_key', {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Template" />,
    cell: ({ getValue }) => <span className="font-mono text-xs">{getValue() ?? '—'}</span>,
  }),
  col.accessor('status', {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Status" />,
    cell: ({ getValue }) => <StatusBadge kind="notification" value={getValue()} dot />,
  }),
  col.accessor('provider_ref', {
    id: 'provider_ref',
    header: 'Provider ref',
    enableSorting: false,
    cell: ({ getValue }) => (
      <span className="text-muted-foreground font-mono text-xs">{getValue() ?? '—'}</span>
    ),
  }),
  col.accessor('sent_at', {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Sent" />,
    cell: ({ getValue }) =>
      getValue() ? (
        <RelativeTime className="text-muted-foreground text-xs" value={getValue()} />
      ) : (
        <span className="text-muted-foreground text-xs">—</span>
      ),
    meta: { sortDescFirst: true },
  }),
  col.accessor('error', {
    id: 'error',
    header: 'Error',
    enableSorting: false,
    cell: ({ getValue }) => {
      const value = getValue();
      if (!value) return <span className="text-muted-foreground">—</span>;
      return (
        <span className="text-destructive block max-w-56 truncate text-xs" title={value}>
          {value}
        </span>
      );
    },
  }),
]);

export interface NotificationsTableProps {
  rows: NotificationRow[];
  total: number;
  page: number;
  size: number;
  sort: string | null;
  dir: SortDir;
  templateOptions: TemplateFacetOption[];
}

export function NotificationsTable({
  rows,
  total,
  page,
  size,
  sort,
  dir,
  templateOptions,
}: NotificationsTableProps) {
  const [resending, setResending] = React.useState<NotificationRow | null>(null);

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
        caption="Notifications sent"
        getRowId={(row) => row.id ?? ''}
        rowActionsLabel={(row) => `Actions for ${row.template_key ?? 'notification'}`}
        rowActions={(row) => (
          <DropdownMenuItem onSelect={() => setResending(row)}>
            <RefreshCwIcon />
            Resend
          </DropdownMenuItem>
        )}
        renderRowDetail={(row, close) => (
          <NotificationSheet
            row={row}
            close={close}
            onResend={(r) => {
              close();
              setResending(r);
            }}
          />
        )}
      >
        <DataTableToolbar searchPlaceholder="Search recipient, phone…">
          <DataTableFacetedFilter
            paramKey="channel"
            title="Channel"
            options={statusOptions('channel')}
          />
          <DataTableFacetedFilter
            paramKey="status"
            title="Status"
            options={statusOptions('notification')}
          />
          <DataTableFacetedFilter paramKey="template" title="Template" options={templateOptions} />
          <DateRangePicker title="Date" />
        </DataTableToolbar>
      </DataTable>

      <ConfirmDialog
        open={resending !== null}
        onOpenChange={(open) => !open && setResending(null)}
        title={resending ? `Resend "${resending.template_key}"?` : 'Resend notification?'}
        description="Creates a new notification queued as pending. Delivery goes out once the send-notification function ships — this does not resend through the original provider yet."
        confirmLabel="Resend"
        onConfirm={() => resendNotification({ id: resending?.id ?? '' })}
        successToast={{
          title: 'Notification queued',
          description: 'A new pending notification was created.',
        }}
      />
    </>
  );
}
