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
  StoreIcon,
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
import {
  VendorStatusConfirm,
  stallIsApproved,
  statusMenuActions,
  type VendorStatusAction,
} from '../../_components/vendor-status-confirm';
import type { VendorRow } from '@/components/commerce/types';

export function VendorHeaderActions({
  vendor,
  lookups,
  kycStatus,
}: {
  vendor: VendorRow;
  lookups: VendorFormLookups;
  /** `vendor_kyc.status` (from `admin_kyc_queue`), null when it could not be read. */
  kycStatus: string | null;
}) {
  const [editOpen, setEditOpen] = React.useState(false);
  const [commissionOpen, setCommissionOpen] = React.useState(false);
  const [statusOpen, setStatusOpen] = React.useState(false);
  const [statusAction, setStatusAction] = React.useState<VendorStatusAction | null>(null);
  const router = useRouter();
  const { pending, toggleFeatured } = useVendorToggles();
  const approved = stallIsApproved(kycStatus, vendor.is_verified);
  const openStatus = (action: VendorStatusAction) => {
    setStatusAction(action);
    setStatusOpen(true);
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
        <DropdownMenuContent align="end" className="min-w-48">
          <DropdownMenuItem onSelect={() => router.push(`/vendors/${vendor.id}?tab=kyc` as Route)}>
            <ShieldCheckIcon />
            Review verification
          </DropdownMenuItem>
          <DropdownMenuItem disabled={pending} onSelect={() => toggleFeatured(vendor)}>
            {vendor.is_featured ? <StarOffIcon /> : <StarIcon />}
            {vendor.is_featured ? 'Withdraw the featured grant' : 'Grant a featured listing'}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setCommissionOpen(true)}>
            <PercentIcon />
            Set commission
          </DropdownMenuItem>
          {statusMenuActions(vendor.status, approved).map((action) =>
            action === 'make_visible' ? (
              <DropdownMenuItem key={action} onSelect={() => openStatus(action)}>
                <StoreIcon />
                Make visible
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem
                key={action}
                variant={action === 'suspend' ? 'destructive' : undefined}
                onSelect={() => openStatus(action)}
              >
                {action === 'reinstate' ? <BadgeCheckIcon /> : <ShieldOffIcon />}
                {action === 'reinstate' ? 'Reinstate' : 'Suspend'}
              </DropdownMenuItem>
            ),
          )}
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
        action={statusAction}
        approved={approved}
        open={statusOpen}
        onOpenChange={setStatusOpen}
      />
    </>
  );
}
