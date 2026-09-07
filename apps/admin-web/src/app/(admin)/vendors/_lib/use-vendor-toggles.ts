'use client';

import * as React from 'react';
import { toast } from '@/components/ui/toast';
import type { VendorRow } from '@/components/commerce/types';
import { featureVendor, verifyVendor } from './actions';

/**
 * Verify/feature toggle handlers shared by the row-actions menu (`vendors-table.tsx`)
 * and the detail page's header menu (`vendor-header-actions.tsx`) — same two mutations,
 * same toast copy, called from two different pieces of chrome.
 */
export function useVendorToggles() {
  const [pending, startTransition] = React.useTransition();

  const toggleVerified = (vendor: VendorRow) => {
    startTransition(async () => {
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
    startTransition(async () => {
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

  return { pending, toggleVerified, toggleFeatured };
}
