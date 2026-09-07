'use client';

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import {
  ArrowUpRightIcon,
  BanIcon,
  ShieldOffIcon,
  UserCogIcon,
  UserIcon,
  WalletIcon,
  WifiOffIcon,
} from 'lucide-react';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import {
  DataTable,
  DataTableColumnHeader,
  DataTableFacetedFilter,
  DataTableToolbar,
  createAdminColumnHelper,
  type FacetOption,
} from '@/components/admin/data-table';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { UserChip } from '@/components/admin/user-chip';
import { formatNumber } from '@/lib/format';
import { statusOptions } from '@/lib/status';
import type { SortDir } from '@/lib/table-search-params';
import {
  forceRunnerOffline,
  grantRunnerRole,
  revokeRunnerRole,
  setRunnerSuspended,
} from '../_lib/actions';
import type { RunnerFleetRow } from '../_lib/queries';

const STALE_MS = 90_000;

function isStale(row: RunnerFleetRow): boolean {
  if (row.status !== 'online' && row.status !== 'on_delivery') return false;
  if (!row.last_seen_at) return true;
  return Date.now() - new Date(row.last_seen_at).getTime() > STALE_MS;
}

const RATING_OPTIONS: FacetOption[] = [
  { value: '4.5', label: '4.5★ and up' },
  { value: '4', label: '4.0★ and up' },
  { value: '3', label: '3.0★ and up' },
];
const ACTIVE_ORDER_OPTIONS: FacetOption[] = [{ value: 'yes', label: 'Has an active order' }];
const SUSPENDED_OPTIONS: FacetOption[] = [{ value: 'yes', label: 'Suspended only' }];

const col = createAdminColumnHelper<RunnerFleetRow>();

export interface RunnerFleetTableProps {
  rows: RunnerFleetRow[];
  total: number;
  page: number;
  size: number;
  sort: string | null;
  dir: SortDir;
  villageOptions: FacetOption[];
}

export function RunnerFleetTable({
  rows,
  total,
  page,
  size,
  sort,
  dir,
  villageOptions,
}: RunnerFleetTableProps) {
  const [forcingOffline, setForcingOffline] = React.useState<RunnerFleetRow | null>(null);
  const [suspending, setSuspending] = React.useState<{ row: RunnerFleetRow; next: boolean } | null>(
    null,
  );
  const [grantingRole, setGrantingRole] = React.useState<RunnerFleetRow | null>(null);
  const [revokingRole, setRevokingRole] = React.useState<RunnerFleetRow | null>(null);

  const columns = React.useMemo(
    () =>
      col.columns([
        col.accessor('name', {
          id: 'name',
          header: 'Runner',
          enableSorting: false,
          cell: ({ row }) => (
            <UserChip
              name={row.original.name}
              phone={row.original.phone}
              href={row.original.user_id ? (`/runners/${row.original.user_id}` as Route) : null}
            />
          ),
        }),
        col.accessor('status', {
          header: ({ column }) => <DataTableColumnHeader column={column} title="Status" />,
          enableSorting: false,
          cell: ({ row }) => (
            <div className="flex items-center gap-1.5">
              <StatusBadge kind="runner" value={row.original.status} dot />
              {row.original.suspended_reason && row.original.is_suspended && (
                <span
                  className="text-muted-foreground max-w-32 truncate text-xs"
                  title={row.original.suspended_reason}
                >
                  {row.original.suspended_reason}
                </span>
              )}
            </div>
          ),
        }),
        col.accessor('rating_avg', {
          header: ({ column }) => <DataTableColumnHeader column={column} title="Rating" />,
          cell: ({ row }) =>
            row.original.rating_avg != null ? (
              <span className="font-mono text-xs tabular-nums">
                {row.original.rating_avg.toFixed(1)}★{' '}
                <span className="text-muted-foreground">({row.original.ratings_count ?? 0})</span>
              </span>
            ) : (
              <span className="text-muted-foreground text-xs">No ratings yet</span>
            ),
        }),
        col.accessor('trips_count', {
          header: ({ column }) => <DataTableColumnHeader column={column} title="Trips" />,
          cell: ({ row }) => (
            <span className="font-mono text-xs tabular-nums">
              {formatNumber(row.original.trips_count)}
              {(row.original.trips_today ?? 0) > 0 && (
                <span className="text-muted-foreground"> · {row.original.trips_today} today</span>
              )}
            </span>
          ),
        }),
        col.accessor('active_order_ref', {
          id: 'active_order_ref',
          header: 'Active order',
          enableSorting: false,
          cell: ({ row }) =>
            row.original.active_order_id && row.original.active_order_ref ? (
              <Link
                href={`/orders/${row.original.active_order_id}` as Route}
                className="text-primary inline-flex items-center gap-1 font-mono text-xs hover:underline"
                onClick={(e) => e.stopPropagation()}
              >
                #{row.original.active_order_ref}
                <ArrowUpRightIcon className="size-3" />
              </Link>
            ) : (
              <span className="text-muted-foreground text-xs">—</span>
            ),
        }),
        col.accessor('last_seen_at', {
          header: ({ column }) => <DataTableColumnHeader column={column} title="Last seen" />,
          cell: ({ row }) => (
            <span className={isStale(row.original) ? 'text-destructive' : undefined}>
              <RelativeTime value={row.original.last_seen_at} />
              {isStale(row.original) && <span className="ml-1 text-xs">(stale)</span>}
            </span>
          ),
          meta: { sortDescFirst: true },
        }),
        col.accessor('village_name', {
          id: 'village_name',
          header: 'Village',
          enableSorting: false,
          cell: ({ getValue }) => (
            <span className="text-muted-foreground text-xs">{getValue() ?? '—'}</span>
          ),
        }),
      ]),
    [],
  );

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
        caption="Runner fleet"
        getRowId={(row) => row.user_id ?? ''}
        rowActionsLabel={(row) => `Actions for ${row.name ?? 'this runner'}`}
        rowActions={(row) => (
          <>
            <DropdownMenuItem asChild>
              <Link href={`/runners/${row.user_id}` as Route}>
                <UserIcon />
                View profile
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href={`/runners/${row.user_id}#earnings` as Route}>
                <WalletIcon />
                View earnings
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href={`/runners/${row.user_id}#trips` as Route}>
                <ArrowUpRightIcon />
                View trips
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={row.status === 'offline' || row.status === 'suspended'}
              onSelect={() => setForcingOffline(row)}
            >
              <WifiOffIcon />
              Force offline
            </DropdownMenuItem>
            <DropdownMenuItem
              variant={row.is_suspended ? undefined : 'destructive'}
              onSelect={() => setSuspending({ row, next: !row.is_suspended })}
            >
              <BanIcon />
              {row.is_suspended ? 'Reinstate' : 'Suspend'}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setGrantingRole(row)}>
              <UserCogIcon />
              Grant runner role
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onSelect={() => setRevokingRole(row)}>
              <ShieldOffIcon />
              Revoke runner role
            </DropdownMenuItem>
          </>
        )}
      >
        <DataTableToolbar searchPlaceholder="Search runner name, phone…">
          <DataTableFacetedFilter
            paramKey="status"
            title="Status"
            options={statusOptions('runner')}
          />
          <DataTableFacetedFilter
            paramKey="village"
            title="Village"
            options={villageOptions}
            single
          />
          <DataTableFacetedFilter
            paramKey="min_rating"
            title="Rating"
            options={RATING_OPTIONS}
            single
          />
          <DataTableFacetedFilter
            paramKey="has_active_order"
            title="Active order"
            options={ACTIVE_ORDER_OPTIONS}
            single
          />
          <DataTableFacetedFilter
            paramKey="suspended"
            title="Suspended"
            options={SUSPENDED_OPTIONS}
            single
          />
        </DataTableToolbar>
      </DataTable>

      <ConfirmDialog
        open={forcingOffline !== null}
        onOpenChange={(open) => !open && setForcingOffline(null)}
        variant="destructive"
        title={
          forcingOffline
            ? `Force ${forcingOffline.name ?? 'this runner'} offline?`
            : 'Force offline?'
        }
        description="Ends their online session immediately and expires any pending delivery offer. They can go online again from their own app whenever they like."
        confirmLabel="Force offline"
        onConfirm={() =>
          forcingOffline ? forceRunnerOffline({ user_id: forcingOffline.user_id ?? '' }) : undefined
        }
        successToast={{
          title: 'Runner forced offline',
          description: forcingOffline ? `${forcingOffline.name} is now offline.` : undefined,
        }}
      />

      <ConfirmDialog
        open={suspending !== null}
        onOpenChange={(open) => !open && setSuspending(null)}
        variant={suspending?.next ? 'destructive' : 'default'}
        title={
          suspending
            ? suspending.next
              ? `Suspend ${suspending.row.name ?? 'this runner'}?`
              : `Reinstate ${suspending.row.name ?? 'this runner'}?`
            : 'Suspend runner?'
        }
        description={
          suspending?.next
            ? 'They are taken offline immediately, any pending offer is expired, and they cannot go online again until reinstated.'
            : 'They can go online and receive delivery offers again right away.'
        }
        confirmLabel={suspending?.next ? 'Suspend runner' : 'Reinstate runner'}
        requireReason={{
          label: suspending?.next ? 'Reason for suspension' : 'Reason for reinstating',
          placeholder: suspending?.next
            ? 'e.g. Three customer complaints this week'
            : 'e.g. Issue resolved',
        }}
        typedConfirmation={suspending?.next ? 'SUSPEND' : undefined}
        onConfirm={(reason) =>
          suspending
            ? setRunnerSuspended({
                user_id: suspending.row.user_id ?? '',
                suspended: suspending.next,
                reason: reason ?? '',
              })
            : undefined
        }
        successToast={{
          title: suspending?.next ? 'Runner suspended' : 'Runner reinstated',
          description: suspending
            ? suspending.next
              ? `${suspending.row.name} is hidden from dispatch until reinstated.`
              : `${suspending.row.name} can go online again.`
            : undefined,
        }}
      />

      <ConfirmDialog
        open={grantingRole !== null}
        onOpenChange={(open) => !open && setGrantingRole(null)}
        title={
          grantingRole
            ? `Grant the runner role to ${grantingRole.name ?? 'this person'}?`
            : 'Grant runner role?'
        }
        description="Lets them use the runner app and receive delivery offers. Safe to repeat — granting a role someone already has does nothing."
        confirmLabel="Grant runner role"
        onConfirm={() =>
          grantingRole ? grantRunnerRole({ user_id: grantingRole.user_id ?? '' }) : undefined
        }
        successToast={{
          title: 'Runner role granted',
          description: grantingRole
            ? `${grantingRole.name} can now use the runner app.`
            : undefined,
        }}
      />

      <ConfirmDialog
        open={revokingRole !== null}
        onOpenChange={(open) => !open && setRevokingRole(null)}
        variant="destructive"
        title={
          revokingRole
            ? `Revoke the runner role from ${revokingRole.name ?? 'this person'}?`
            : 'Revoke runner role?'
        }
        description="They immediately stop receiving delivery offers and can no longer use the runner app. Their trip history and profile stay on record, so this row can still show them and re-grant the role later."
        confirmLabel="Revoke runner role"
        onConfirm={() =>
          revokingRole ? revokeRunnerRole({ user_id: revokingRole.user_id ?? '' }) : undefined
        }
        successToast={{
          title: 'Runner role revoked',
          description: revokingRole
            ? `${revokingRole.name} no longer has runner access.`
            : undefined,
        }}
      />
    </>
  );
}
