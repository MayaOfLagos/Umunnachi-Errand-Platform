'use server';

/**
 * Order queue + detail actions — the only way the orders pages write anything.
 * Every mutation runs through `vendorAction` onto the contract RPCs
 * (`vendor_respond_to_order`, `vendor_advance_order`, `vendor_report_issue`),
 * which audit themselves.
 *
 * `feature: 'orders'` is on `respondToOrder` ALONE, and that matches the
 * database: fix-first F7 gates the accept branch of `vendor_respond_to_order`
 * with `vendor__require_feature(vendor, 'orders')` and gates nothing else. A
 * stall that has already taken a customer's paid order must always be able to
 * finish it or hand it back — a lock means "cannot take new work", never
 * "trapped holding a customer's money" — so advancing, rejecting and reporting
 * an issue carry no entitlement on either side of the wire. `advanceOrder` additionally fires `dispatch-order` once an
 * order goes `ready_for_pickup`, scheduled with `after()` so the response is not held
 * up by the edge function's runner-polling loop (see docs/vendor-build/08-FINDINGS.md,
 * Obi 03:55 — dispatch-order accepts the vendor owner's JWT and polls for ~45s).
 */
import { after } from 'next/server';
import { z } from 'zod';
import { unwrap, vendorAction } from '@/lib/actions';
import { invokeEdgeFunction } from '@/lib/edge';
import { REJECT_REASONS } from '@/components/orders/reject-reasons';

const respondSchema = z.object({
  order_id: z.string().uuid(),
  action: z.enum(['accept', 'decline']),
  reason: z.string().trim().max(300).optional(),
});

export const respondToOrder = vendorAction(
  'orders.respond',
  async (sb, input: z.infer<typeof respondSchema>) =>
    unwrap(
      await sb.rpc('vendor_respond_to_order', {
        _order_id: input.order_id,
        _action: input.action,
        ...(input.reason ? { _reason: input.reason } : {}),
      }),
    ),
  {
    schema: respondSchema,
    feature: 'orders',
    revalidate: (input) => ['/orders', `/orders/${input.order_id}`, '/'],
  },
);

const advanceSchema = z.object({
  order_id: z.string().uuid(),
  to: z.enum(['preparing', 'ready_for_pickup']),
});

export const advanceOrder = vendorAction(
  'orders.advance',
  async (sb, input: z.infer<typeof advanceSchema>) => {
    const result = unwrap(
      await sb.rpc('vendor_advance_order', { _order_id: input.order_id, _to: input.to }),
    );
    if (input.to === 'ready_for_pickup') {
      // Fire-and-forget: dispatch-order polls for a runner for up to ~45s. Schedule it
      // after the response is flushed so the vendor sees "Ready" immediately.
      after(async () => {
        try {
          await invokeEdgeFunction('dispatch-order', { order_id: input.order_id });
        } catch (e) {
          console.warn('[orders.advance] dispatch-order did not complete:', e);
        }
      });
    }
    return result;
  },
  {
    schema: advanceSchema,
    revalidate: (input) => ['/orders', `/orders/${input.order_id}`, '/'],
  },
);

const rejectSchema = z.object({
  order_id: z.string().uuid(),
  reason: z.enum(REJECT_REASONS),
});

/**
 * "I took this order and I cannot do it" — any time before the runner collects
 * it. Separate from `respondToOrder('decline')`, which answers "will you take
 * this?" in the five minutes an order sits at `vendor_pending`; this one is the
 * admission an hour later, and it refunds the customer in full.
 *
 * The RPC releases the runner, tells everybody and writes the ledger row, so
 * there is nothing for this action to do but call it and revalidate.
 */
export const rejectOrder = vendorAction(
  'orders.reject',
  async (sb, input: z.infer<typeof rejectSchema>) =>
    unwrap(
      await sb.rpc('vendor_reject_order', {
        _order_id: input.order_id,
        _reason: input.reason,
      }),
    ),
  {
    schema: rejectSchema,
    revalidate: (input) => ['/orders', `/orders/${input.order_id}`, '/'],
  },
);

const reportIssueSchema = z.object({
  order_id: z.string().uuid(),
  note: z.string().trim().min(3, 'Say what went wrong.').max(500),
});

export const reportIssue = vendorAction(
  'orders.report_issue',
  async (sb, input: z.infer<typeof reportIssueSchema>) =>
    unwrap(await sb.rpc('vendor_report_issue', { _order_id: input.order_id, _note: input.note })),
  {
    schema: reportIssueSchema,
    revalidate: (input) => [`/orders/${input.order_id}`, '/orders'],
  },
);
