'use server';

import { z } from 'zod';
import type { Database } from '@errand/db-types';
import { ActionError, adminAction, unwrap } from '@/lib/actions';

const revalidateVendor = (vendorId: string) => ['/vendors', `/vendors/${vendorId}`, '/kyc'];

// ---------------------------------------------------------------------------
// Account tab — feature overrides
// ---------------------------------------------------------------------------

const setFeatureSchema = z.object({
  vendorId: z.string().uuid(),
  feature: z.string().min(1),
  enabled: z.boolean(),
  note: z.string().trim().max(280).optional(),
});

export const setVendorFeature = adminAction(
  'vendor.feature.set',
  async (sb, input: z.infer<typeof setFeatureSchema>) =>
    unwrap(
      await sb.rpc('admin_set_vendor_feature', {
        _vendor_id: input.vendorId,
        _feature: input.feature,
        _enabled: input.enabled,
        _note: input.note || undefined,
      }),
    ),
  { schema: setFeatureSchema, revalidate: (i) => revalidateVendor(i.vendorId) },
);

const clearFeatureSchema = z.object({
  vendorId: z.string().uuid(),
  feature: z.string().min(1),
});

export const clearVendorFeature = adminAction(
  'vendor.feature.clear',
  async (sb, input: z.infer<typeof clearFeatureSchema>) =>
    unwrap(
      await sb.rpc('admin_set_vendor_feature', {
        _vendor_id: input.vendorId,
        _feature: input.feature,
      }),
    ),
  { schema: clearFeatureSchema, revalidate: (i) => revalidateVendor(i.vendorId) },
);

// ---------------------------------------------------------------------------
// Billing tab
// ---------------------------------------------------------------------------

type BillingOverrideArgs =
  Database['public']['Functions']['admin_set_vendor_billing_override']['Args'];

const billingOverrideSchema = z.object({
  vendorId: z.string().uuid(),
  mode: z.enum(['platform_pct', 'subscription', 'custom_pct', 'exempt']),
  customFeePct: z.number().min(0).max(100).optional(),
  planId: z.string().uuid().optional(),
  note: z.string().trim().max(280).optional(),
});

export const setVendorBillingOverride = adminAction(
  'vendor.billing.override_set',
  async (sb, input: z.infer<typeof billingOverrideSchema>) =>
    unwrap(
      await sb.rpc('admin_set_vendor_billing_override', {
        _vendor_id: input.vendorId,
        _mode: input.mode,
        _custom_fee_pct: input.customFeePct,
        _plan_id: input.planId,
        _note: input.note || undefined,
      }),
    ),
  { schema: billingOverrideSchema, revalidate: (i) => revalidateVendor(i.vendorId) },
);

const clearBillingOverrideSchema = z.object({ vendorId: z.string().uuid() });

export const clearVendorBillingOverride = adminAction(
  'vendor.billing.override_clear',
  async (sb, input: z.infer<typeof clearBillingOverrideSchema>) =>
    unwrap(
      await sb.rpc('admin_set_vendor_billing_override', {
        _vendor_id: input.vendorId,
        _mode: null,
      } as unknown as BillingOverrideArgs),
    ),
  { schema: clearBillingOverrideSchema, revalidate: (i) => revalidateVendor(i.vendorId) },
);

const setSubscriptionSchema = z.object({
  vendorId: z.string().uuid(),
  planId: z.string().uuid(),
  status: z
    .enum(['trialing', 'active', 'past_due', 'suspended', 'cancelled', 'expired'])
    .optional(),
  periodEnd: z.string().optional(),
  note: z.string().trim().max(280).optional(),
});

export const setVendorSubscription = adminAction(
  'vendor.subscription.set',
  async (sb, input: z.infer<typeof setSubscriptionSchema>) =>
    unwrap(
      await sb.rpc('admin_set_vendor_subscription', {
        _vendor_id: input.vendorId,
        _plan_id: input.planId,
        _status: input.status,
        _period_end: input.periodEnd || undefined,
        _note: input.note || undefined,
      }),
    ),
  { schema: setSubscriptionSchema, revalidate: (i) => revalidateVendor(i.vendorId) },
);

const extendSubscriptionSchema = z.object({
  vendorId: z.string().uuid(),
  days: z
    .number()
    .int()
    .min(-365)
    .max(3650)
    .refine((n) => n !== 0, 'Cannot be zero'),
  note: z.string().trim().max(280).optional(),
});

export const extendVendorSubscription = adminAction(
  'vendor.subscription.extend',
  async (sb, input: z.infer<typeof extendSubscriptionSchema>) =>
    unwrap(
      await sb.rpc('admin_extend_subscription', {
        _vendor_id: input.vendorId,
        _days: input.days,
        _note: input.note || undefined,
      }),
    ),
  { schema: extendSubscriptionSchema, revalidate: (i) => revalidateVendor(i.vendorId) },
);

// ---------------------------------------------------------------------------
// KYC tab
// ---------------------------------------------------------------------------

const reviewKycSchema = z.object({
  vendorId: z.string().uuid(),
  decision: z.enum(['approved', 'rejected', 'changes_requested']),
  note: z.string().trim().max(500).optional(),
  /**
   * Approving a stall that is still `pending_review` also makes it visible to
   * customers, as `closed` — its owner does the opening. Tick this to approve
   * the documents and leave the stall hidden.
   */
  keepHidden: z.boolean().optional(),
});

export const reviewVendorKyc = adminAction(
  'vendor.kyc.review',
  async (sb, input: z.infer<typeof reviewKycSchema>) =>
    unwrap(
      await sb.rpc('admin_review_kyc', {
        _vendor_id: input.vendorId,
        _decision: input.decision,
        _note: input.note || undefined,
        _keep_hidden: input.keepHidden ?? false,
      }),
    ),
  { schema: reviewKycSchema, revalidate: (i) => revalidateVendor(i.vendorId) },
);

const kycFileUrlSchema = z.object({
  vendorId: z.string().uuid(),
  path: z.string().min(1),
});

/** Signed URL (60s) for a private `vendor-kyc` object — admins may read any vendor's files. */
export const getKycFileUrl = adminAction(
  'vendor.kyc.file_url',
  async (sb, input: z.infer<typeof kycFileUrlSchema>) => {
    if (!input.path.startsWith(`${input.vendorId}/`)) {
      throw new ActionError('That file does not belong to this vendor.');
    }
    const { data, error } = await sb.storage.from('vendor-kyc').createSignedUrl(input.path, 60);
    if (error || !data) throw new ActionError(error?.message ?? "Couldn't sign that file.");
    return data.signedUrl;
  },
  { schema: kycFileUrlSchema },
);
