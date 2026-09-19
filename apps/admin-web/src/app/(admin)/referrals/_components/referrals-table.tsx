'use client';

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { FlagIcon, FlagOffIcon, XCircleIcon } from 'lucide-react';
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
import { Money } from '@/components/admin/money';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { UserChip } from '@/components/admin/user-chip';
import { statusOptions } from '@/lib/status';
import type { SortDir } from '@/lib/table-search-params';
import { clearReferralFlags, voidReferralReward } from '../_lib/actions';
import type { ReferralRow } from '../_lib/queries';
import { rewardStatusMeta, REWARD_STATUS_OPTIONS } from '../_lib/reward-status';
import { FlagReferralDialog } from './flag-referral-dialog';
import { ReferralFlagBadges } from './referral-flag-badges';
import { ReferralSheet } from './referral-sheet';

const FLAGGED_OPTIONS = [
  { value: 'true', label: 'Flagged' },
  { value: 'false', label: 'Not flagged' },
];

const col = createAdminColumnHelper<ReferralRow>();

const columns = col.columns([
  col.accessor('referrer_name', {
    id: 'referrer_name',
    header: 'Referrer',
    enableSorting: false,
    cell: ({ row }) => (
      <UserChip
        size="sm"
        name={row.original.referrer_name}
        phone={row.original.referrer_phone}
        href={
          row.original.referrer_id ? (`/customers/${row.original.referrer_id}` as Route) : undefined
        }
      />
    ),
  }),
  col.accessor('invitee_name', {
    id: 'invitee_name',
    header: 'Invitee',
    enableSorting: false,
    cell: ({ row }) => (
      <UserChip
        size="sm"
        name={row.original.invitee_name}
        phone={row.original.invitee_phone}
        href={
          row.original.invitee_id ? (`/customers/${row.original.invitee_id}` as Route) : undefined
        }
      />
    ),
  }),
  col.accessor('code', {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Code" />,
    cell: ({ getValue }) => <span className="font-mono text-xs">{getValue()}</span>,
  }),
  col.accessor('status', {
    header: ({ column }) => <DataTableColumnHeader column={column} title="Status" />,
    cell: ({ getValue }) => <StatusBadge kind="referral" value={getValue()} dot />,
  }),
  col.accessor('invitee_first_order_ref', {
    id: 'first_order',
    header: 'First order',
    enableSorting: false,
    cell: ({ row }) => {
      const { invitee_first_order_id, invitee_first_order_ref, invitee_first_order_at } =
        row.original;
      if (!invitee_first_order_ref) {
        return <span className="text-muted-foreground text-xs">Not yet</span>;
      }
      return (
        <div className="flex flex-col">
          <Link
            href={`/orders/${invitee_first_order_id}` as Route}
            onClick={(e) => e.stopPropagation()}
            className="text-primary text-xs hover:underline"
          >
            #{invitee_first_order_ref}
          </Link>
          <RelativeTime className="text-muted-foreground text-xs" value={invitee_first_order_at} />
        </div>
      );
    },
  }),
  col.accessor('reward_status', {
    id: 'reward_status',
    header: 'Reward',
    enableSorting: false,
    cell: ({ row }) => {
      const meta = rewardStatusMeta(row.original.reward_status);
      return (
        <div className="flex flex-col gap-0.5">
          <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
          {/* Two figures, not one: `reward_kobo` is the REFERRER's (K1), and over
              the cap that is zero while the friend was still welcomed. */}
          <span className="text-muted-foreground text-xs">
            Referrer <Money className="text-xs" kobo={row.original.reward_kobo} />
          </span>
          <span className="text-muted-foreground text-xs">
            Friend <Money className="text-xs" kobo={row.original.invitee_reward_kobo} />
          </span>
        </div>
      );
    },
  }),
  col.accessor('flags', {
    id: 'flags',
    header: 'Flags',
    enableSorting: false,
    cell: ({ getValue }) => <ReferralFlagBadges flags={getValue()} />,
  }),
]);

export interface ReferralsTableProps {
  rows: ReferralRow[];
  total: number;
  page: number;
  size: number;
  sort: string | null;
  dir: SortDir;
}

export function ReferralsTable({ rows, total, page, size, sort, dir }: ReferralsTableProps) {
  const [flagging, setFlagging] = React.useState<ReferralRow | null>(null);
  const [clearing, setClearing] = React.useState<ReferralRow | null>(null);
  const [voiding, setVoiding] = React.useState<ReferralRow | null>(null);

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
        caption="Referrals"
        getRowId={(row) => row.id ?? ''}
        rowActionsLabel={(row) => `Actions for referral ${row.code ?? ''}`}
        rowActions={(row) => (
          <>
            {row.is_flagged ? (
              <DropdownMenuItem onSelect={() => setClearing(row)}>
                <FlagOffIcon />
                Clear flags
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem onSelect={() => setFlagging(row)}>
                <FlagIcon />
                Flag
              </DropdownMenuItem>
            )}
            <DropdownMenuItem
              variant="destructive"
              disabled={Boolean(row.rewarded_at)}
              onSelect={() => setVoiding(row)}
            >
              <XCircleIcon />
              Void reward
            </DropdownMenuItem>
          </>
        )}
        renderRowDetail={(row, close) => (
          <ReferralSheet
            row={row}
            close={close}
            onFlag={(r) => {
              close();
              setFlagging(r);
            }}
            onClearFlags={(r) => {
              close();
              setClearing(r);
            }}
            onVoidReward={(r) => {
              close();
              setVoiding(r);
            }}
          />
        )}
      >
        <DataTableToolbar searchPlaceholder="Search referrer, invitee, code…">
          <DataTableFacetedFilter
            paramKey="status"
            title="Status"
            options={statusOptions('referral')}
          />
          <DataTableFacetedFilter
            paramKey="flagged"
            title="Flagged"
            options={FLAGGED_OPTIONS}
            single
          />
          <DataTableFacetedFilter
            paramKey="reward_status"
            title="Reward"
            options={REWARD_STATUS_OPTIONS}
          />
          <DateRangePicker title="Date" />
        </DataTableToolbar>
      </DataTable>

      <FlagReferralDialog
        referral={flagging}
        open={flagging !== null}
        onOpenChange={(open) => !open && setFlagging(null)}
      />

      <ConfirmDialog
        open={clearing !== null}
        onOpenChange={(open) => !open && setClearing(null)}
        title={clearing ? `Clear flags for "${clearing.code}"?` : 'Clear flags?'}
        description="Removes every fraud flag on this referral. A paid reward stays paid; a pending one becomes eligible again."
        confirmLabel="Clear flags"
        requireReason={{ label: 'Note', placeholder: 'Why is this cleared?' }}
        onConfirm={(reason) => clearReferralFlags({ id: clearing?.id ?? '', note: reason ?? '' })}
        successToast={{ title: 'Flags cleared' }}
      />

      <ConfirmDialog
        open={voiding !== null}
        onOpenChange={(open) => !open && setVoiding(null)}
        variant="destructive"
        title={voiding ? `Void reward for "${voiding.code}"?` : 'Void reward?'}
        description="Marks this referral ineligible so it never pays out. Refuses if the reward was already paid — adjust the wallet directly in that case."
        confirmLabel="Void reward"
        requireReason={{ label: 'Reason', placeholder: 'Why void this reward?' }}
        onConfirm={(reason) => voidReferralReward({ id: voiding?.id ?? '', reason: reason ?? '' })}
        successToast={{ title: 'Reward voided' }}
      />
    </>
  );
}
