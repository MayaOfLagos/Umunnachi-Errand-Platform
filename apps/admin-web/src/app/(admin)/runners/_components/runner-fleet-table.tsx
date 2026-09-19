'use client';

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { ArrowUpRightIcon, BanIcon, UserIcon, WalletIcon, WifiOffIcon } from 'lucide-react';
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
import { kycStatusMeta } from '@/components/vendor-admin/_lib/labels';
import { formatNumber } from '@/lib/format';
import { statusOptions } from '@/lib/status';
import type { SortDir } from '@/lib/table-search-params';
import { forceRunnerOffline, setRunnerStatus } from '../_lib/actions';
import type { RunnerDirectoryRow } from '../_lib/queries';

/**
 * A rider counts as gone quiet once their last position is older than dispatch
 * will accept — `dispatch.location_freshness_seconds`, the same setting
 * `find_dispatch_candidates` filters on. It used to be a literal 90 seconds
 * here, which was right on the day it was written and wrong from the moment an
 * admin moved the setting: ops would see a rider as online whom dispatch was
 * already skipping. With the setting unreadable, nothing is flagged rather than
 * flagged against a number this app made up.
 */
function isStale(row: RunnerDirectoryRow, staleAfterSeconds: number | null): boolean {
  if (staleAfterSeconds === null) return false;
  if (row.status !== 'online' && row.status !== 'on_delivery') return false;
  if (!row.last_seen_at) return true;
  return Date.now() - new Date(row.last_seen_at).getTime() > staleAfterSeconds * 1000;
}

const RATING_OPTIONS: FacetOption[] = [
  { value: '4.5', label: '4.5★ and up' },
  { value: '4', label: '4.0★ and up' },
  { value: '3', label: '3.0★ and up' },
];
const ACTIVE_ORDER_OPTIONS: FacetOption[] = [{ value: 'yes', label: 'Has an active order' }];
const SUSPENDED_OPTIONS: FacetOption[] = [{ value: 'yes', label: 'Suspended only' }];
const KYC_OPTIONS: FacetOption[] = [
  'not_started',
  'in_progress',
  'submitted',
  'changes_requested',
  'approved',
  'rejected',
].map((value) => ({ value, label: kycStatusMeta(value).label }));

const col = createAdminColumnHelper<RunnerDirectoryRow>();

export interface RunnerFleetTableProps {
  rows: RunnerDirectoryRow[];
  total: number;
  page: number;
  size: number;
  sort: string | null;
  dir: SortDir;
  villageOptions: FacetOption[];
  /**
   * `dispatch.location_freshness_seconds` — how old a rider's last position may
   * be before dispatch stops offering them orders. `null` when it could not be
   * read; nothing is flagged rather than flagged against a made-up number.
   */
  staleAfterSeconds: number | null;
}

export function RunnerFleetTable({
  rows,
  total,
  page,
  size,
  sort,
  dir,
  villageOptions,
  staleAfterSeconds,
}: RunnerFleetTableProps) {
  const [forcingOffline, setForcingOffline] = React.useState<RunnerDirectoryRow | null>(null);
  const [suspending, setSuspending] = React.useState<{
    row: RunnerDirectoryRow;
    next: boolean;
  } | null>(null);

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
        col.accessor('kyc_status', {
          id: 'kyc_status',
          header: 'KYC',
          enableSorting: false,
          cell: ({ getValue }) => {
            const meta = kycStatusMeta(getValue());
            return <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>;
          },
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
            <span
              className={isStale(row.original, staleAfterSeconds) ? 'text-destructive' : undefined}
            >
              <RelativeTime value={row.original.last_seen_at} />
              {isStale(row.original, staleAfterSeconds) && (
                <span className="ml-1 text-xs" title="Older than dispatch will accept">
                  (stale)
                </span>
              )}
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
    [staleAfterSeconds],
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
              <Link href={`/runners/${row.user_id}?tab=wallet` as Route}>
                <WalletIcon />
                View wallet
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href={`/runners/${row.user_id}?tab=trips` as Route}>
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
          </>
        )}
      >
        <DataTableToolbar searchPlaceholder="Search runner name, phone…">
          <DataTableFacetedFilter
            paramKey="status"
            title="Status"
            options={statusOptions('runner')}
          />
          <DataTableFacetedFilter paramKey="kyc_status" title="KYC" options={KYC_OPTIONS} />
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
          forcingOffline
            ? forceRunnerOffline({ runner_id: forcingOffline.user_id ?? '' })
            : undefined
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
            ? 'They are taken offline immediately, any pending offer is expired, and they cannot go online again until reinstated. A live delivery is not reassigned automatically — check /orders if they are mid-delivery.'
            : 'They can go online and receive delivery offers again right away.'
        }
        confirmLabel={suspending?.next ? 'Suspend runner' : 'Reinstate runner'}
        requireReason={
          suspending?.next
            ? { label: 'Reason for suspension', minLength: 3 }
            : { label: 'Note (optional)', minLength: 0 }
        }
        typedConfirmation={suspending?.next ? 'SUSPEND' : undefined}
        onConfirm={(reason) =>
          suspending
            ? setRunnerStatus({
                runner_id: suspending.row.user_id ?? '',
                status: suspending.next ? 'suspended' : 'active',
                note: reason || undefined,
              })
            : undefined
        }
        successToast={(data) => {
          const result = data as { had_active_order?: string | null } | undefined;
          return {
            title: suspending?.next ? 'Runner suspended' : 'Runner reinstated',
            description: suspending?.next
              ? result?.had_active_order
                ? `${suspending.row.name} is hidden from dispatch until reinstated. They are still carrying #${result.had_active_order} — reassign it on Orders.`
                : `${suspending.row.name} is hidden from dispatch until reinstated.`
              : `${suspending?.row.name} can go online again.`,
          };
        }}
      />
    </>
  );
}
