'use server';

import { z } from 'zod';
import type { Database } from '@errand/db-types';
import { adminAction, unwrap } from '@/lib/actions';
import { requirementFormSchema, toRequirementPayload } from './schemas';
import type { KycRequirementRow } from './queries';

type RequirementPayload =
  Database['public']['Functions']['admin_upsert_kyc_requirement']['Args']['_payload'];

export const upsertRequirement = adminAction(
  'kyc_requirement.upsert',
  async (sb, input: z.infer<typeof requirementFormSchema>) => {
    const payload = toRequirementPayload(input) as unknown as RequirementPayload;
    return unwrap(
      await sb.rpc('admin_upsert_kyc_requirement', { _payload: payload }),
    ) as unknown as KycRequirementRow;
  },
  { schema: requirementFormSchema, revalidate: () => ['/onboarding-config'] },
);

const deleteSchema = z.object({ key: z.string().min(1) });

export const deleteRequirement = adminAction(
  'kyc_requirement.delete',
  async (sb, input: z.infer<typeof deleteSchema>) => {
    unwrap(await sb.rpc('admin_delete_kyc_requirement', { _key: input.key }));
  },
  { schema: deleteSchema, revalidate: () => ['/onboarding-config'] },
);

const setActiveSchema = z.object({ key: z.string().min(1), isActive: z.boolean() });

export const setRequirementActive = adminAction(
  'kyc_requirement.set_active',
  async (sb, input: z.infer<typeof setActiveSchema>) =>
    unwrap(
      await sb.rpc('admin_upsert_kyc_requirement', {
        _payload: { key: input.key, is_active: input.isActive } as unknown as RequirementPayload,
      }),
    ) as unknown as KycRequirementRow,
  { schema: setActiveSchema, revalidate: () => ['/onboarding-config'] },
);

const reorderSchema = z.object({
  key: z.string().min(1),
  sortOrder: z.number().int(),
});

/** No bulk reorder RPC exists — `admin_upsert_kyc_requirement` sets one row's `sort_order`. */
export const setRequirementSortOrder = adminAction(
  'kyc_requirement.reorder',
  async (sb, input: z.infer<typeof reorderSchema>) =>
    unwrap(
      await sb.rpc('admin_upsert_kyc_requirement', {
        _payload: {
          key: input.key,
          sort_order: input.sortOrder,
        } as unknown as RequirementPayload,
      }),
    ) as unknown as KycRequirementRow,
  { schema: reorderSchema, revalidate: () => ['/onboarding-config'] },
);
