'use server';

import { z } from 'zod';
import type { Database } from '@errand/db-types';
import { adminAction, unwrap } from '@/lib/actions';
import { planFormSchema, toPlanPayload } from './schemas';
import type { PlanRow } from './queries';

type PlanPayload = Database['public']['Functions']['admin_upsert_plan']['Args']['_payload'];

export const upsertPlan = adminAction(
  'plan.upsert',
  async (sb, input: z.infer<typeof planFormSchema>) => {
    const payload = toPlanPayload(input) as unknown as PlanPayload;
    return unwrap(await sb.rpc('admin_upsert_plan', { _payload: payload })) as unknown as PlanRow;
  },
  { schema: planFormSchema, revalidate: () => ['/plans'] },
);

const setActiveSchema = z.object({ id: z.string().uuid(), active: z.boolean() });

export const setPlanActive = adminAction(
  'plan.set_active',
  async (sb, input: z.infer<typeof setActiveSchema>) =>
    unwrap(
      await sb.rpc('admin_set_plan_active', { _id: input.id, _active: input.active }),
    ) as unknown as PlanRow,
  { schema: setActiveSchema, revalidate: () => ['/plans'] },
);
