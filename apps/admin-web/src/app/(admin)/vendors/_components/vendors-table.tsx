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
  ShieldBanIcon,
  ShieldCheckIcon,
  StarIcon,
  StarOffIcon,
  UtensilsIcon,
} from 'lucide-react';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { toast } from '@/components/ui/toast';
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
import { featureVendor, verifyVendor } from '../_lib/actions';
import type { MarketOption, VendorFormLookups, VillageOption } from '../_lib/queries';
import { VendorCommissionDialog } from './vendor-commission-dialog';
import { VendorStatusConfirm } from './vendor-status-confirm';

const col = createAdminColumnHelper<VendorRow>();

function shopColumnCell(row: VendorRow) {
  return (
    <div className="flex min-w-0 flex-col">
      <div className="flex items-center gap-1.5">
        <span className="truncate font-medium">{row.name}</span>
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
  }),
  col.accessor('owner_name', {
    id: 'owner_name',
    header: 'Owner',
    enableSorting: false,
    cell: ({ row }) => (
      <UserChip name={row.original.owner_name} phone={row.original.owner_phone} size="sm" />
    ),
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
    meta: { align: 'right' },
  }),
  col.accessor('orders_7d', {
    id: 'orders_7d',
    header: ({ column }) => <DataTableColumnHeader column={column} title="Orders (7d)" />,
    cell: ({ getValue }) => (
      <span className="font-mono text-xs tabular-nums">{getValue() ?? 0}</span>
    ),
    meta: { align: 'right' },
  }),
  col.accessor('revenue_7d_kobo', {
    id: 'revenue_7d_kobo',
    header: ({ column }) => <DataTableColumnHeader column={column} title="Revenue (7d)" />,
    cell: ({ getValue }) => <Money kobo={getValue()} mono />,
    meta: { align: 'right', sortDescFirst: true },
  }),
  col.accessor('status', {
    id: 'status',
    header: 'Status',
    enableSorting: false,
    cell: ({ getValue }) => <StatusBadge kind="vendor" value={getValue()} />,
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
}: VendorsTableProps) {
  const router = useRouter();
  const [commissionTarget, setCommissionTarget] = React.useState<VendorRow | null>(null);
  const [statusTarget, setStatusTarget] = React.useState<VendorRow | null>(null);
  const [pendingToggle, startToggleTransition] = React.useTransition();

  const toggleVerified = (vendor: VendorRow) => {
    startToggleTransition(async () => {
      const result = await verifyVendor({ id: vendor.id ?? '', verified: !vendor.is_verified });
      if (!result.ok) {
        toast.add({ title: "Couldn't update", description: result.error, type: 'error' });
        return;
      }
      toast.add({
        title: vendor.is_verified ? 'Vendor unverified' : 'Vendor verified',
        description: vendor.name ?? undefined,
        type: 'success',
      });
    });
  };

  const toggleFeatured = (vendor: VendorRow) => {
    startToggleTransition(async () => {
      const result = await featureVendor({ id: vendor.id ?? '', featured: !vendor.is_featured });
      if (!result.ok) {
        toast.add({ title: "Couldn't update", description: result.error, type: 'error' });
        return;
      }
      toast.add({
        title: vendor.is_featured ? 'Vendor unfeatured' : 'Vendor featured',
        description: vendor.name ?? undefined,
        type: 'success',
      });
    });
  };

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
            <DropdownMenuItem disabled={pendingToggle} onSelect={() => toggleVerified(row)}>
              {row.is_verified ? <ShieldBanIcon /> : <ShieldCheckIcon />}
              {row.is_verified ? 'Unverify' : 'Verify'}
            </DropdownMenuItem>
            <DropdownMenuItem disabled={pendingToggle} onSelect={() => toggleFeatured(row)}>
              {row.is_featured ? <StarOffIcon /> : <StarIcon />}
              {row.is_featured ? 'Unfeature' : 'Feature'}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setCommissionTarget(row)}>
              <PercentIcon />
              Set commission
            </DropdownMenuItem>
            <DropdownMenuItem
              variant={row.status === 'suspended' ? undefined : 'destructive'}
              onSelect={() => setStatusTarget(row)}
            >
              <CoinsIcon />
              {row.status === 'suspended' ? 'Reinstate' : 'Suspend'}
            </DropdownMenuItem>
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
        vendorId={statusTarget?.id ?? null}
        vendorName={statusTarget?.name ?? 'this vendor'}
        targetStatus={statusTarget?.status === 'suspended' ? 'open' : 'suspended'}
        open={statusTarget !== null}
        onOpenChange={(open) => !open && setStatusTarget(null)}
      />
    </>
  );
}
