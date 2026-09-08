'use server';

/**
 * Billing actions. `billing-checkout` is the only way to start or apply a plan —
 * for a ₦0 plan it applies immediately (`billing_apply_payment`, no Paystack
 * involved at all); for a paid plan it returns a Paystack `authorization_url`, or
 * `{ configured: false }` when `PAYSTACK_SECRET_KEY` is not set on this project
 * (see 08-FINDINGS, Obi 03:55 and supabase/functions/billing-checkout). Cancelling
 * is the one RPC (`vendor_cancel_subscription`), which audits itself.
 */
import { headers } from 'next/headers';
import { z } from 'zod';
import { unwrap, vendorAction } from '@/lib/actions';
import { EdgeFunctionError, invokeEdgeFunction } from '@/lib/edge';
import { humanize } from '@/lib/status';

/**
 * `EdgeFunctionError.message` is a generic "Edge function X failed with 502: <code>."
 * (from `lib/edge.ts`'s `messageFrom`, which prefers the response's `error` code over
 * its `message`) — losing detail like Paystack's own rejection reason. Prefer the
 * parsed body's `message`, then humanise the `error` code, before falling back.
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
  access_code?: string;
  amount_kobo?: number;
  plan?: { id: string; code: string; name: string };
  state?: unknown;
}

async function returnOrigin(): Promise<string> {
  const h = await headers();
  const proto = h.get('x-forwarded-proto') ?? 'http';
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3204';
  return `${proto}://${host}`;
}

const checkoutSchema = z.object({ plan_id: z.string().uuid() });

export const startCheckout = vendorAction(
  'billing.checkout',
  async (_sb, input: z.infer<typeof checkoutSchema>) => {
    const callback_url = `${await returnOrigin()}/billing/return`;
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
  { schema: checkoutSchema, revalidate: ['/billing', '/wallet', '/payouts'] },
);

const cancelSchema = z.object({ at_period_end: z.boolean() });

export const cancelSubscription = vendorAction(
  'billing.cancel_subscription',
  async (sb, input: z.infer<typeof cancelSchema>) =>
    unwrap(await sb.rpc('vendor_cancel_subscription', { _at_period_end: input.at_period_end })),
  { schema: cancelSchema, revalidate: ['/billing'] },
);
