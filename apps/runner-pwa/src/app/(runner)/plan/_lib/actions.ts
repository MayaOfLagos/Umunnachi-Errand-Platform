'use server';

/**
 * Plan actions. Three RPCs, all Amaka's, all of which audit themselves:
 * `runner_subscribe_to_plan`, `runner_change_plan` and
 * `runner_cancel_subscription`.
 *
 * A ₦0 plan is applied there and then. A paid one comes back with
 * `requires_payment: true`, and the payment itself goes through
 * `billing-checkout` — exactly as the vendor app does it, and with nothing
 * runner-specific to pass: the function resolves the party from the plan's
 * audience. The Paystack secret lives in the function's env and never touches
 * this app (`03-CONTRACT.md` §4).
 */
import { headers } from 'next/headers';
import { z } from 'zod';
import { runnerAction, unwrap } from '@/lib/actions';
import { EdgeFunctionError, invokeEdgeFunction } from '@/lib/edge';
import { humanize } from '@/lib/format';

/**
 * `EdgeFunctionError.message` is the generic "Edge function X failed with 502:
 * <code>." wrapper. Prefer the parsed body's own sentence, then the humanised
 * code, so Paystack's actual rejection reason reaches the rider.
 */
function edgeErrorMessage(e: EdgeFunctionError): string {
  const body = e.body as { error?: string; message?: string } | null | undefined;
  if (body?.message && typeof body.message === 'string') return body.message;
  if (body?.error && typeof body.error === 'string') return `${humanize(body.error)}.`;
  return e.message;
}

export interface CheckoutResult {
  configured: boolean;
  free?: boolean;
  reference?: string;
  authorization_url?: string;
  amount_kobo?: number;
  plan?: { id: string; code: string; name: string };
  state?: unknown;
}

async function returnOrigin(): Promise<string> {
  const h = await headers();
  const proto = h.get('x-forwarded-proto') ?? 'http';
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3004';
  return `${proto}://${host}`;
}

const planSchema = z.object({ plan_id: z.string().uuid('Pick a plan.') });

/**
 * Move to a plan. `runner_change_plan` decides whether that is immediate, a
 * scheduled downgrade at the end of a paid period, or a checkout — the UI reads
 * the answer rather than guessing, because throwing away days a rider has paid
 * for is the kind of thing they remember.
 */
export const changePlan = runnerAction(
  'plan.change',
  async (sb, input: z.infer<typeof planSchema>) =>
    unwrap(await sb.rpc('runner_change_plan', { _plan_id: input.plan_id })),
  { schema: planSchema, revalidate: ['/plan', '/wallet', '/payouts', '/account'] },
);

/** Start the Paystack checkout for a paid plan. */
export const startPlanCheckout = runnerAction(
  'plan.checkout',
  async (_sb, input: z.infer<typeof planSchema>) => {
    const callback_url = `${await returnOrigin()}/plan/return`;
    try {
      return await invokeEdgeFunction<CheckoutResult>('billing-checkout', {
        plan_id: input.plan_id,
        callback_url,
      });
    } catch (e) {
      if (e instanceof EdgeFunctionError) throw new Error(edgeErrorMessage(e));
      throw e;
    }
  },
  { schema: planSchema, revalidate: ['/plan'] },
);

const cancelSchema = z.object({ at_period_end: z.boolean() });

export const cancelPlan = runnerAction(
  'plan.cancel',
  async (sb, input: z.infer<typeof cancelSchema>) =>
    unwrap(await sb.rpc('runner_cancel_subscription', { _at_period_end: input.at_period_end })),
  { schema: cancelSchema, revalidate: ['/plan', '/wallet', '/payouts', '/account'] },
);
