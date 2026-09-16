'use client';

import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import type { VendorStatus } from '@/components/commerce/types';
import { setVendorStatus } from '../_lib/actions';

/**
 * The three status moves an operator makes from a vendor's menu. Every one goes
 * through `admin_set_vendor_status`; none writes `vendors` directly.
 *
 * - `suspend`: any stall that is not suspended goes to `suspended`.
 * - `reinstate`: a suspended stall comes back `closed`, never `open`, because the
 *   owner performs the act of opening (fix-second build A1, brief decision 5).
 *   A stall whose KYC was never approved comes back to `pending_review` instead:
 *   `closed` would put an unapproved stall in front of customers, which the
 *   fix-first build's F1 forbids, and its owner could not open it anyway
 *   (`vendor_set_open` refuses `kyc_not_approved`). Approving its KYC later moves
 *   it to `closed` on its own (F2).
 * - `make_visible`: an approved stall left at `pending_review` (approved with
 *   "Approve without making the stall visible") goes to `closed`.
 */
export type VendorStatusAction = 'suspend' | 'reinstate' | 'make_visible';

/**
 * Whether the stall may be in front of customers. The same rule
 * `admin_set_vendor_status(…, 'open')` applies (20260915000010): approved KYC,
 * or the `is_verified` flag the pre-KYC stalls were grandfathered with.
 */
export function stallIsApproved(
  kycStatus: string | null | undefined,
  isVerified: boolean | null | undefined,
): boolean {
  return kycStatus === 'approved' || isVerified === true;
}

/** The status menu's one move for a stall, besides Suspend. */
export function statusMenuActions(
  status: VendorStatus | null | undefined,
  approved: boolean,
): VendorStatusAction[] {
  if (status === 'suspended') return ['reinstate'];
  if (status === 'pending_review' && approved) return ['make_visible', 'suspend'];
  return ['suspend'];
}

export function targetStatusFor(action: VendorStatusAction, approved: boolean): VendorStatus {
  switch (action) {
    case 'suspend':
      return 'suspended';
    case 'make_visible':
      return 'closed';
    case 'reinstate':
      return approved ? 'closed' : 'pending_review';
  }
}

export interface VendorStatusConfirmProps {
  vendorId: string | null;
  vendorName: string;
  action: VendorStatusAction | null;
  /** `stallIsApproved(kyc, is_verified)` for this stall. */
  approved: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function copyFor(action: VendorStatusAction, approved: boolean, vendorName: string) {
  switch (action) {
    case 'suspend':
      return {
        title: `Suspend ${vendorName}?`,
        description:
          'The vendor disappears from customers immediately. Orders already placed continue.',
        confirmLabel: 'Suspend vendor',
        placeholder: 'Why is this vendor being suspended? Shown in the audit log.',
        toast: {
          title: 'Vendor suspended',
          description: `${vendorName} is hidden from customers.`,
        },
      };
    case 'reinstate':
      return approved
        ? {
            title: `Reinstate ${vendorName}?`,
            description: 'Visible again. The owner opens it.',
            confirmLabel: 'Reinstate vendor',
            placeholder: 'Why is this vendor being reinstated? Shown in the audit log.',
            toast: {
              title: 'Vendor reinstated',
              description: `${vendorName} is visible again, closed. The owner opens it.`,
            },
          }
        : {
            title: `Reinstate ${vendorName}?`,
            description:
              'Back in review. Its KYC is not approved, so customers cannot see it until it is.',
            confirmLabel: 'Reinstate vendor',
            placeholder: 'Why is this vendor being reinstated? Shown in the audit log.',
            toast: {
              title: 'Vendor reinstated',
              description: `${vendorName} is back in review, hidden until its KYC is approved.`,
            },
          };
    case 'make_visible':
      return {
        title: `Make ${vendorName} visible?`,
        description: 'Customers can see the stall, closed. The owner opens it.',
        confirmLabel: 'Make visible',
        placeholder: 'Why is this stall being made visible now? Shown in the audit log.',
        toast: {
          title: 'Stall visible',
          description: `${vendorName} is visible, closed. The owner opens it.`,
        },
      };
  }
}

export function VendorStatusConfirm({
  vendorId,
  vendorName,
  action,
  approved,
  open,
  onOpenChange,
}: VendorStatusConfirmProps) {
  // Keep the last action's copy while the dialog animates closed.
  const current = action ?? 'suspend';
  const copy = copyFor(current, approved, vendorName);
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      variant={current === 'suspend' ? 'destructive' : 'default'}
      title={copy.title}
      description={copy.description}
      confirmLabel={copy.confirmLabel}
      requireReason={{ label: 'Reason', placeholder: copy.placeholder }}
      onConfirm={(reason) =>
        setVendorStatus({
          id: vendorId ?? '',
          status: targetStatusFor(current, approved),
          reason: reason ?? '',
        })
      }
      successToast={copy.toast}
    />
  );
}
