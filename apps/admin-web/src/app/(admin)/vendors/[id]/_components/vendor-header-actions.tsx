'use client';

import * as React from 'react';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import {
  BadgeCheckIcon,
  ChevronDownIcon,
  PencilLineIcon,
  PercentIcon,
  ShieldCheckIcon,
  ShieldOffIcon,
  StarIcon,
  StarOffIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { VendorFormLookups } from '../../_lib/queries';
import { useVendorToggles } from '../../_lib/use-vendor-toggles';
import { VendorCommissionDialog } from '../../_components/vendor-commission-dialog';
import { VendorFormDialog } from '../../_components/vendor-form-dialog';
import { VendorStatusConfirm } from '../../_components/vendor-status-confirm';
import type { VendorRow } from '@/components/commerce/types';

export function VendorHeaderActions({
  vendor,
  lookups,
}: {
  vendor: VendorRow;
  lookups: VendorFormLookups;
}) {
  const [editOpen, setEditOpen] = React.useState(false);
  const [commissionOpen, setCommissionOpen] = React.useState(false);
  const [statusOpen, setStatusOpen] = React.useState(false);
  const router = useRouter();
  const { pending, toggleFeatured } = useVendorToggles();

  return (
    <>
      <Button variant="outline" onClick={() => setEditOpen(true)}>
        <PencilLineIcon />
        Edit vendor
      </Button>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline">
            More
            <ChevronDownIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48">
          <DropdownMenuItem onSelect={() => router.push(`/vendors/${vendor.id}?tab=kyc` as Route)}>
            <ShieldCheckIcon />
            Review verification
          </DropdownMenuItem>
          <DropdownMenuItem disabled={pending} onSelect={() => toggleFeatured(vendor)}>
            {vendor.is_featured ? <StarOffIcon /> : <StarIcon />}
            {vendor.is_featured ? 'Unfeature' : 'Feature'}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setCommissionOpen(true)}>
            <PercentIcon />
            Set commission
          </DropdownMenuItem>
          <DropdownMenuItem
            variant={vendor.status === 'suspended' ? undefined : 'destructive'}
            onSelect={() => setStatusOpen(true)}
          >
            {vendor.status === 'suspended' ? <BadgeCheckIcon /> : <ShieldOffIcon />}
            {vendor.status === 'suspended' ? 'Reinstate' : 'Suspend'}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <VendorFormDialog
        vendor={vendor}
        lookups={lookups}
        open={editOpen}
        onOpenChange={setEditOpen}
      />
      <VendorCommissionDialog
        vendor={vendor}
        platformCommissionPct={lookups.platformCommissionPct}
        open={commissionOpen}
        onOpenChange={setCommissionOpen}
      />
      <VendorStatusConfirm
        vendorId={vendor.id}
        vendorName={vendor.name ?? 'this vendor'}
        targetStatus={vendor.status === 'suspended' ? 'open' : 'suspended'}
        open={statusOpen}
        onOpenChange={setStatusOpen}
      />
    </>
  );
}
