'use server';

import { z } from 'zod';
import { adminAction, unwrap } from '@/lib/actions';
import type { VendorRow } from '@/components/commerce/types';
import {
  toCreatePayload,
  toUpdatePayload,
  vendorCommissionSchema,
  vendorFormSchema,
  vendorStatusReasonSchema,
} from './schemas';

export const createVendor = adminAction(
  'vendor.create',
  async (sb, input: z.infer<typeof vendorFormSchema>) => {
    const payload = toCreatePayload(input);
    return unwrap(await sb.rpc('admin_create_vendor', { _payload: payload })) as VendorRow;
  },
  { schema: vendorFormSchema, revalidate: () => ['/vendors'] },
);

const updateVendorSchema = vendorFormSchema.extend({ id: z.string().uuid() });

export const updateVendor = adminAction(
  'vendor.update',
  async (sb, input: z.infer<typeof updateVendorSchema>) => {
    const payload = toUpdatePayload(input);
    return unwrap(
      await sb.rpc('admin_update_vendor', { _vendor_id: input.id, _payload: payload }),
    ) as VendorRow;
  },
  {
    schema: updateVendorSchema,
    revalidate: (i) => ['/vendors', `/vendors/${i.id}`],
  },
);

const setStatusSchema = vendorStatusReasonSchema.extend({
  status: z.enum(['open', 'closed', 'suspended', 'pending_review']),
});

export const setVendorStatus = adminAction(
  'vendor.set_status',
  async (sb, input: z.infer<typeof setStatusSchema>) =>
    unwrap(
      await sb.rpc('admin_set_vendor_status', {
        _vendor_id: input.id,
        _status: input.status,
        _reason: input.reason,
      }),
    ) as VendorRow,
  { schema: setStatusSchema, revalidate: (i) => ['/vendors', `/vendors/${i.id}`] },
);

// There is no `verifyVendor` action. `vendors.is_verified` has one writer,
// `admin_review_kyc`, reached from the vendor's KYC tab (F9, 20260915000011);
// the RPC this called no longer exists.

const featureSchema = z.object({ id: z.string().uuid(), featured: z.boolean() });

export const featureVendor = adminAction(
  'vendor.feature',
  async (sb, input: z.infer<typeof featureSchema>) =>
    unwrap(
      await sb.rpc('admin_feature_vendor', { _vendor_id: input.id, _featured: input.featured }),
    ) as VendorRow,
  { schema: featureSchema, revalidate: (i) => ['/vendors', `/vendors/${i.id}`] },
);

export const setVendorCommission = adminAction(
  'vendor.set_commission',
  async (sb, input: z.infer<typeof vendorCommissionSchema>) => {
    const pct = input.pct ? Number(input.pct) : null;
    return unwrap(
      await sb.rpc('admin_set_vendor_commission', {
        _vendor_id: input.id,
        // The RPC accepts `numeric` (null = platform default); the generated arg type
        // omits `| null` because plpgsql args can't express that distinction.
        _pct: pct as unknown as number,
      }),
    ) as VendorRow;
  },
  { schema: vendorCommissionSchema, revalidate: (i) => ['/vendors', `/vendors/${i.id}`] },
);
