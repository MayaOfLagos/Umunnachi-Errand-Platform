'use client';

import * as React from 'react';
import type { Route } from 'next';
import Link from 'next/link';
import { BanIcon, ShoppingBagIcon, WalletIcon } from 'lucide-react';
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
import { DateRangePicker } from '@/components/admin/date-range-picker';
import { Money } from '@/components/admin/money';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { UserChip } from '@/components/admin/user-chip';
import { formatNumber } from '@/lib/format';
import type { SortDir } from '@/lib/table-search-params';
import { setCustomerBanned } from '../_lib/actions';
import type { CustomerRow } from '../_lib/queries';
import { CreditWalletDialog } from './credit-wallet-dialog';
import { CustomerSheet } from './customer-sheet';

const BANNED_OPTIONS: FacetOption[] = [
  { value: 'active', label: 'Active' },
  { value: 'banned', label: 'Banned' },
];
const HAS_ORDERS_OPTIONS: FacetOption[] = [{ value: 'yes', label: 'Has ordered' }];

const col = createAdminColumnHelper<CustomerRow>();

export interface CustomersTableProps {
  rows: CustomerRow[];
  total: number;
  page: number;
  size: number;
  sort: string | null;
  dir: SortDir;
  villageOptions: FacetOption[];
}

export function CustomersTable({
  rows,
  total,
  page,
  size,
  sort,
  dir,
  villageOptions,
}: CustomersTableProps) {
  const [crediting, setCrediting] = React.useState<CustomerRow | null>(null);
  const [banning, setBanning] = React.useState<{ row: CustomerRow; next: boolean } | null>(null);

  const columns = React.useMemo(
    () =>
      col.columns([
        col.accessor('name', {
          id: 'name',
          header: 'Customer',
          enableSorting: false,
          cell: ({ row }) => (
            <UserChip
              name={row.original.name}
              phone={row.original.phone}
              email={row.original.email}
            />
          ),
        }),
        col.accessor('village_name', {
          id: 'village_name',
          header: 'Village',
          enableSorting: false,
          cell: ({ getValue }) => (
            <span className="text-muted-foreground text-xs">{getValue() ?? '—'}</span>
          ),
        }),
        col.accessor('joined_at', {
          header: ({ column }) => <DataTableColumnHeader column={column} title="Joined" />,
          cell: ({ getValue }) => <RelativeTime value={getValue()} />,
          meta: { sortDescFirst: true },
        }),
        col.accessor('orders_count', {
          header: ({ column }) => <DataTableColumnHeader column={column} title="Orders" />,
          cell: ({ getValue }) => (
            <span className="font-mono text-xs tabular-nums">{formatNumber(getValue())}</span>
          ),
          meta: { align: 'right' },
        }),
        col.accessor('ltv_kobo', {
          header: ({ column }) => <DataTableColumnHeader column={column} title="LTV" />,
          cell: ({ getValue }) => <Money kobo={getValue()} />,
          meta: { align: 'right', sortDescFirst: true },
        }),
        col.accessor('last_order_at', {
          header: ({ column }) => <DataTableColumnHeader column={column} title="Last order" />,
          cell: ({ getValue }) =>
            getValue() ? (
              <RelativeTime value={getValue()} />
            ) : (
              <span className="text-muted-foreground text-xs">Never</span>
            ),
          meta: { sortDescFirst: true },
        }),
        col.accessor('wallet_balance_kobo', {
          header: ({ column }) => <DataTableColumnHeader column={column} title="Wallet" />,
          cell: ({ getValue }) => <Money kobo={getValue()} />,
          meta: { align: 'right', sortDescFirst: true },
        }),
        col.accessor('is_banned', {
          id: 'is_banned',
          header: 'Status',
          enableSorting: false,
          cell: ({ getValue }) => (
            <StatusBadge tone={getValue() ? 'destructive' : 'success'} dot>
              {getValue() ? 'Banned' : 'Active'}
            </StatusBadge>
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
        caption="Customers"
        getRowId={(row) => row.id ?? ''}
        rowActionsLabel={(row) => `Actions for ${row.name ?? 'this customer'}`}
        rowActions={(row) => (
          <>
            <DropdownMenuItem asChild>
              <Link href={`/orders-all?customer=${row.id}` as Route}>
                <ShoppingBagIcon />
                View orders
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setCrediting(row)}>
              <WalletIcon />
              Credit wallet
            </DropdownMenuItem>
            <DropdownMenuItem
              variant={row.is_banned ? undefined : 'destructive'}
              onSelect={() => setBanning({ row, next: !row.is_banned })}
            >
              <BanIcon />
              {row.is_banned ? 'Unban' : 'Ban'}
            </DropdownMenuItem>
          </>
        )}
        renderRowDetail={(row, close) => (
          <CustomerSheet
            row={row}
            close={close}
            onCreditWallet={(r) => {
              close();
              setCrediting(r);
            }}
            onBan={(r) => {
              close();
              setBanning({ row: r, next: !r.is_banned });
            }}
          />
        )}
      >
        <DataTableToolbar searchPlaceholder="Search name, phone, email…">
          <DataTableFacetedFilter
            paramKey="village"
            title="Village"
            options={villageOptions}
            single
          />
          <DataTableFacetedFilter
            paramKey="banned"
            title="Status"
            options={BANNED_OPTIONS}
            single
          />
          <DataTableFacetedFilter
            paramKey="has_orders"
            title="Orders"
            options={HAS_ORDERS_OPTIONS}
            single
          />
          <DateRangePicker title="Joined" />
        </DataTableToolbar>
      </DataTable>

      <CreditWalletDialog
        open={crediting !== null}
        onOpenChange={(open) => !open && setCrediting(null)}
        customerId={crediting?.id ?? ''}
        customerName={crediting?.name ?? null}
      />

      <ConfirmDialog
        open={banning !== null}
        onOpenChange={(open) => !open && setBanning(null)}
        variant={banning?.next ? 'destructive' : 'default'}
        title={
          banning
            ? banning.next
              ? `Ban ${banning.row.name ?? 'this customer'}?`
              : `Unban ${banning.row.name ?? 'this customer'}?`
            : 'Ban customer?'
        }
        description={
          banning?.next
            ? 'They can no longer sign in to place orders. Existing orders and their wallet balance are untouched.'
            : 'They can sign in and order again right away.'
        }
        confirmLabel={banning?.next ? 'Ban customer' : 'Unban customer'}
        requireReason={{
          label: banning?.next ? 'Reason for banning' : 'Reason for unbanning',
          placeholder: banning?.next
            ? 'e.g. Repeated fake delivery disputes'
            : 'e.g. Issue resolved',
        }}
        typedConfirmation={banning?.next ? 'BAN' : undefined}
        onConfirm={(reason) =>
          banning
            ? setCustomerBanned({
                user_id: banning.row.id ?? '',
                banned: banning.next,
                reason: reason ?? '',
              })
            : undefined
        }
        successToast={{
          title: banning?.next ? 'Customer banned' : 'Customer unbanned',
          description: banning
            ? banning.next
              ? `${banning.row.name} can no longer sign in.`
              : `${banning.row.name} can sign in again.`
            : undefined,
        }}
      />
    </>
  );
}
