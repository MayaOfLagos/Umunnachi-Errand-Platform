'use client';

import * as React from 'react';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import {
  BadgeCheckIcon,
  ClipboardListIcon,
  CoinsIcon,
  EyeIcon,
  PercentIcon,
  ShieldCheckIcon,
  StarIcon,
  StarOffIcon,
  StoreIcon,
  UtensilsIcon,
} from 'lucide-react';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import {
  DataTable,
  DataTableColumnHeader,
  DataTableFacetedFilter,
  DataTableToolbar,
  createAdminColumnHelper,
} from '@/components/admin/data-table';
import { Money } from '@/components/admin/money';
import { StatusBadge } from '@/components/admin/status-badge';
import { UserChip } from '@/components/admin/user-chip';
import {
  VENDOR_CATEGORIES,
  VENDOR_CATEGORY_LABELS,
  type VendorRow,
} from '@/components/commerce/types';
import { statusOptions } from '@/lib/status';
import type { SortDir } from '@/lib/table-search-params';
import type { MarketOption, VendorFormLookups, VillageOption } from '../_lib/queries';
import { useVendorToggles } from '../_lib/use-vendor-toggles';
import { VendorCommissionDialog } from './vendor-commission-dialog';
import {
  VendorStatusConfirm,
  stallIsApproved,
  statusMenuActions,
  type VendorStatusAction,
} from './vendor-status-confirm';

const col = createAdminColumnHelper<VendorRow>();

/**
 * Eight columns and a row menu fit a 1280px viewport beside the sidebar only
 * with the Table block's own `px-2` between them; the DataTable default of
 * `px-3` made the table 982px in a 966px column. The first column keeps its
 * outer `pl-3`, so the table's edge lines up with every other admin table. Past
 * that, the two free-text columns truncate rather than widen the table, and
 * anything still too wide scrolls inside the card (fix-second build A4).
 */
const TIGHT = { className: 'px-2', headerClassName: 'px-2' } as const;

function shopColumnCell(row: VendorRow) {
  return (
    <div className="flex min-w-0 flex-col">
      <div className="flex items-center gap-1.5">
        <span className="max-w-44 truncate font-medium" title={row.name ?? undefined}>
          {row.name}
        </span>
        {row.is_verified && (
          <BadgeCheckIcon className="text-primary size-3.5 shrink-0" aria-label="Verified" />
        )}
        {row.is_featured && (
          <StarIcon
            className="size-3.5 shrink-0 fill-amber-400 text-amber-500"
            aria-label="Featured"
          />
        )}
      </div>
      <span className="text-muted-foreground truncate text-xs">
        {VENDOR_CATEGORY_LABELS[row.category ?? 'other']}
      </span>
    </div>
  );
}

const columns = col.columns([
  col.accessor('name', {
    id: 'name',
    header: ({ column }) => <DataTableColumnHeader column={column} title="Shop" />,
    cell: ({ row }) => shopColumnCell(row.original),
    meta: { className: 'pr-2', headerClassName: 'pr-2' },
  }),
  col.accessor('owner_name', {
    id: 'owner_name',
    header: 'Owner',
    enableSorting: false,
    cell: ({ row }) => (
      <UserChip
        name={row.original.owner_name}
        phone={row.original.owner_phone}
        size="sm"
        className="max-w-40"
      />
    ),
    meta: TIGHT,
  }),
  col.accessor('market_name', {
    id: 'market_name',
    header: ({ column }) => <DataTableColumnHeader column={column} title="Market · village" />,
    cell: ({ row }) => (
      <div className="flex flex-col text-xs">
        <span>{row.original.market_name ?? '—'}</span>
        <span className="text-muted-foreground">{row.original.village_name ?? '—'}</span>
      </div>
    ),
    meta: TIGHT,
  }),
  col.accessor('rating_avg', {
    id: 'rating_avg',
    header: ({ column }) => <DataTableColumnHeader column={column} title="Rating" />,
    cell: ({ row }) => (
      <span className="inline-flex items-center gap-1 font-mono text-xs tabular-nums">
        <StarIcon className="size-3 fill-amber-400 text-amber-500" />
        {row.original.rating_avg != null ? row.original.rating_avg.toFixed(1) : '—'}
        <span className="text-muted-foreground">({row.original.ratings_count ?? 0})</span>
      </span>
    ),
    meta: { align: 'right', ...TIGHT },
  }),
  col.accessor('orders_7d', {
    id: 'orders_7d',
    header: ({ column }) => <DataTableColumnHeader column={column} title="Orders (7d)" />,
    cell: ({ getValue }) => (
      <span className="font-mono text-xs tabular-nums">{getValue() ?? 0}</span>
    ),
    meta: { align: 'right', ...TIGHT },
  }),
  col.accessor('revenue_7d_kobo', {
    id: 'revenue_7d_kobo',
    header: ({ column }) => <DataTableColumnHeader column={column} title="Revenue (7d)" />,
    cell: ({ getValue }) => <Money kobo={getValue()} mono />,
    meta: { align: 'right', sortDescFirst: true, ...TIGHT },
  }),
  col.accessor('status', {
    id: 'status',
    header: 'Status',
    enableSorting: false,
    cell: ({ getValue }) => <StatusBadge kind="vendor" value={getValue()} />,
    meta: TIGHT,
  }),
]);

export interface VendorsTableProps {
  rows: VendorRow[];
  total: number;
  page: number;
  size: number;
  sort: string | null;
  dir: SortDir;
  markets: MarketOption[];
  villages: VillageOption[];
  lookups: VendorFormLookups;
  /** `vendor_kyc.status` for the rows on this page, keyed by vendor id. */
  kycStatusById: Record<string, string>;
}

export function VendorsTable({
  rows,
  total,
  page,
  size,
  sort,
  dir,
  markets,
  villages,
  lookups,
  kycStatusById,
}: VendorsTableProps) {
  const router = useRouter();
  const [commissionTarget, setCommissionTarget] = React.useState<VendorRow | null>(null);
  // The last target stays put while the dialog animates closed, so its copy
  // does not change under the operator's eyes.
  const [statusTarget, setStatusTarget] = React.useState<{
    row: VendorRow;
    action: VendorStatusAction;
  } | null>(null);
  const [statusOpen, setStatusOpen] = React.useState(false);
  const approvedRow = (row: VendorRow) =>
    stallIsApproved(kycStatusById[row.id ?? ''], row.is_verified);
  const openStatus = (row: VendorRow, action: VendorStatusAction) => {
    setStatusTarget({ row, action });
    setStatusOpen(true);
  };
  const { pending: pendingToggle, toggleFeatured } = useVendorToggles();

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
        caption="Vendors"
        getRowId={(row) => row.id ?? ''}
        onRowClick={(row) => router.push(`/vendors/${row.id}` as Route)}
        rowActionsLabel={(row) => `Actions for ${row.name ?? 'vendor'}`}
        rowActions={(row) => (
          <>
            <DropdownMenuItem onSelect={() => router.push(`/vendors/${row.id}` as Route)}>
              <EyeIcon />
              View
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => router.push(`/menu?vendor=${row.id}` as Route)}>
              <UtensilsIcon />
              View menu
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => router.push(`/orders-all?vendor=${row.id}` as Route)}>
              <ClipboardListIcon />
              View orders
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => router.push(`/vendors/${row.id}?tab=kyc` as Route)}>
              <ShieldCheckIcon />
              Review verification
            </DropdownMenuItem>
            <DropdownMenuItem disabled={pendingToggle} onSelect={() => toggleFeatured(row)}>
              {row.is_featured ? <StarOffIcon /> : <StarIcon />}
              {row.is_featured ? 'Withdraw the featured grant' : 'Grant a featured listing'}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setCommissionTarget(row)}>
              <PercentIcon />
              Set commission
            </DropdownMenuItem>
            {statusMenuActions(row.status, approvedRow(row)).map((action) =>
              action === 'make_visible' ? (
                <DropdownMenuItem key={action} onSelect={() => openStatus(row, action)}>
                  <StoreIcon />
                  Make visible
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem
                  key={action}
                  variant={action === 'suspend' ? 'destructive' : undefined}
                  onSelect={() => openStatus(row, action)}
                >
                  <CoinsIcon />
                  {action === 'reinstate' ? 'Reinstate' : 'Suspend'}
                </DropdownMenuItem>
              ),
            )}
          </>
        )}
      >
        <DataTableToolbar searchPlaceholder="Search shop, owner, phone…">
          <DataTableFacetedFilter
            paramKey="category"
            title="Category"
            options={VENDOR_CATEGORIES.map((c) => ({ value: c, label: VENDOR_CATEGORY_LABELS[c] }))}
          />
          <DataTableFacetedFilter
            paramKey="market"
            title="Market"
            options={markets.map((m) => ({ value: m.id, label: m.name }))}
          />
          <DataTableFacetedFilter
            paramKey="village"
            title="Village"
            options={villages.map((v) => ({ value: v.id, label: v.name }))}
          />
          <DataTableFacetedFilter
            paramKey="status"
            title="Status"
            options={statusOptions('vendor')}
          />
          <DataTableFacetedFilter
            paramKey="verified"
            title="Verified"
            single
            options={[
              { value: 'yes', label: 'Verified' },
              { value: 'no', label: 'Not verified' },
            ]}
          />
        </DataTableToolbar>
      </DataTable>

      <VendorCommissionDialog
        key={commissionTarget?.id ?? 'none'}
        vendor={commissionTarget}
        platformCommissionPct={lookups.platformCommissionPct}
        open={commissionTarget !== null}
        onOpenChange={(open) => !open && setCommissionTarget(null)}
      />

      <VendorStatusConfirm
        vendorId={statusTarget?.row.id ?? null}
        vendorName={statusTarget?.row.name ?? 'this vendor'}
        action={statusTarget?.action ?? null}
        approved={statusTarget ? approvedRow(statusTarget.row) : false}
        open={statusOpen}
        onOpenChange={setStatusOpen}
      />
    </>
  );
}
