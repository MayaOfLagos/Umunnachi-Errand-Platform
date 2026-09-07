'use client';

import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import type { VendorStatus } from '@/components/commerce/types';
import { setVendorStatus } from '../_lib/actions';

export interface VendorStatusConfirmProps {
  vendorId: string | null;
  vendorName: string;
  /** The status to move to when confirmed. */
  targetStatus: VendorStatus;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Suspend (`open|closed|pending_review` → `suspended`) or reinstate (`suspended` → `open`). */
export function VendorStatusConfirm({
  vendorId,
  vendorName,
  targetStatus,
  open,
  onOpenChange,
}: VendorStatusConfirmProps) {
  const suspending = targetStatus === 'suspended';
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      variant={suspending ? 'destructive' : 'default'}
      title={suspending ? `Suspend ${vendorName}?` : `Reinstate ${vendorName}?`}
      description={
        suspending
          ? 'The vendor disappears from customers immediately. Orders already placed continue.'
          : 'The vendor becomes visible to customers again.'
      }
      confirmLabel={suspending ? 'Suspend vendor' : 'Reinstate vendor'}
      requireReason={{
        label: 'Reason',
        placeholder: suspending
          ? 'Why is this vendor being suspended? Shown in the audit log.'
          : 'Why is this vendor being reinstated? Shown in the audit log.',
      }}
      onConfirm={(reason) =>
        setVendorStatus({ id: vendorId ?? '', status: targetStatus, reason: reason ?? '' })
      }
      successToast={{
        title: suspending ? 'Vendor suspended' : 'Vendor reinstated',
        description: suspending
          ? `${vendorName} is hidden from customers.`
          : `${vendorName} is live again.`,
      }}
    />
  );
}
