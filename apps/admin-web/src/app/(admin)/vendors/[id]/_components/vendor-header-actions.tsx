'use client';

import * as React from 'react';
import {
  BadgeCheckIcon,
  ChevronDownIcon,
  PencilLineIcon,
  PercentIcon,
  ShieldBanIcon,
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
import { toast } from '@/components/ui/toast';
import type { VendorFormLookups } from '../../_lib/queries';
import { featureVendor, verifyVendor } from '../../_lib/actions';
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
  const [pending, startTransition] = React.useTransition();

  const toggleVerified = () => {
    startTransition(async () => {
      const result = await verifyVendor({ id: vendor.id ?? '', verified: !vendor.is_verified });
      if (!result.ok) {
        toast.add({ title: "Couldn't update", description: result.error, type: 'error' });
        return;
      }
      toast.add({
        title: vendor.is_verified ? 'Vendor unverified' : 'Vendor verified',
        type: 'success',
      });
    });
  };

  const toggleFeatured = () => {
    startTransition(async () => {
      const result = await featureVendor({ id: vendor.id ?? '', featured: !vendor.is_featured });
      if (!result.ok) {
        toast.add({ title: "Couldn't update", description: result.error, type: 'error' });
        return;
      }
      toast.add({
        title: vendor.is_featured ? 'Vendor unfeatured' : 'Vendor featured',
        type: 'success',
      });
    });
  };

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
        <DropdownMenuContent align="end">
          <DropdownMenuItem disabled={pending} onSelect={toggleVerified}>
            {vendor.is_verified ? <ShieldBanIcon /> : <ShieldCheckIcon />}
            {vendor.is_verified ? 'Unverify' : 'Verify'}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={pending} onSelect={toggleFeatured}>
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
