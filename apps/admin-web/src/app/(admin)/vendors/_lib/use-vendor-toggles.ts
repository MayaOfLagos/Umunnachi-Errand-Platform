'use client';

import * as React from 'react';
import { toast } from '@/components/ui/toast';
import type { VendorRow } from '@/components/commerce/types';
import { featureVendor } from './actions';

/**
 * The feature toggle, shared by the row-actions menu (`vendors-table.tsx`) and
 * the detail page's header menu (`vendor-header-actions.tsx`) — one mutation,
 * one piece of toast copy, called from two different pieces of chrome.
 *
 * There was a Verify/Unverify toggle here too. It wrote the customer-facing
 * trust badge in one click, with no KYC row, no reviewer and no note; F9 dropped
 * it and the RPC under it. Trust is granted and withdrawn on the vendor's KYC
 * tab, which records all three.
 */
export function useVendorToggles() {
  const [pending, startTransition] = React.useTransition();

  const toggleFeatured = (vendor: VendorRow) => {
    startTransition(async () => {
      const result = await featureVendor({ id: vendor.id ?? '', featured: !vendor.is_featured });
      if (!result.ok) {
        toast.add({ title: "Couldn't update", description: result.error, type: 'error' });
        return;
      }
      toast.add({
        title: vendor.is_featured ? 'Featured grant withdrawn' : 'Featured listing granted',
        // Since DB-2's `20260918000031` the catalogue reads this grant OR the
        // `featured_listing` feature, so withdrawing the grant does not
        // un-feature a stall whose plan buys it. The vendor's Account tab shows
        // both halves.
        description: vendor.is_featured
          ? `${vendor.name ?? 'The stall'} keeps the featured listing only if their plan gives it.`
          : `${vendor.name ?? 'The stall'} wins a tie against stalls the same distance away, whatever plan they are on.`,
        type: 'success',
      });
    });
  };

  return { pending, toggleFeatured };
}
