'use server';

import { z } from 'zod';
import type { Database } from '@errand/db-types';
import { ActionError, adminAction, unwrap } from '@/lib/actions';
import type { TableSearchParams } from '@/lib/table-search-params';
import { loadRefundsForExport, type RefundRow } from './queries';

type OrderStatus = Database['public']['Enums']['order_status'];

export interface RefundableOrder {
  id: string;
  ref: string;
  customer_name: string | null;
  status: OrderStatus | null;
  total_kobo: number;
  refunded_kobo: number;
  /** `total_kobo − refunded_kobo`, never below zero. The cap the amount field enforces. */
  remaining_kobo: number;
  placed_at: string | null;
  paid_with: string | null;
}

const searchSchema = z.object({ q: z.string().trim().max(60) });

/**
 * Order lookup for the refund dialog. Searched server-side rather than shipping the order
 * book to the browser, and it returns the money facts with the match so the dialog can show
 * the remaining refundable amount the moment an order is picked.
 */
export const searchRefundableOrders = adminAction(
  'refund.search_orders',
  async (sb, input: z.infer<typeof searchSchema>): Promise<RefundableOrder[]> => {
    // `#` is stripped too: once an order is picked the input reads "#A1B2C3", and that
    // string must still find the same order when the list reopens.
    const safe = input.q.replace(/[%,().#]/g, ' ').trim();

    let query = sb
      .from('admin_orders')
      .select('id, ref, customer_name, status, total_kobo, refunded_kobo, placed_at, paid_with');

    if (safe) query = query.or(`ref.ilike.%${safe}%,customer_name.ilike.%${safe}%`);

    const { data, error } = await query.order('placed_at', { ascending: false }).limit(25);
    if (error) throw error;

    return (data ?? [])
      .filter((o): o is typeof o & { id: string; ref: string } => !!o.id && !!o.ref)
      .map((o) => {
        const total = o.total_kobo ?? 0;
        const refunded = o.refunded_kobo ?? 0;
        return {
          id: o.id,
          ref: o.ref,
          customer_name: o.customer_name,
          status: o.status,
          total_kobo: total,
          refunded_kobo: refunded,
          remaining_kobo: Math.max(0, total - refunded),
          placed_at: o.placed_at,
          paid_with: o.paid_with ?? null,
        };
      });
  },
  { schema: searchSchema },
);

const issueSchema = z.object({
  order_id: z.string().uuid(),
  amount_kobo: z.number().int().positive(),
  reason: z.string().trim().min(3).max(500),
});

export interface IssuedRefund {
  amount_kobo: number;
  order_ref: string | null;
  user_name: string | null;
}

/**
 * Credit the customer's wallet. `admin_issue_refund` is the only writer: it re-reads the
 * order's total and everything already refunded inside the transaction and refuses anything
 * over the remainder, so the cap the dialog shows cannot be walked around by a stale page.
 */
export const issueRefund = adminAction(
  'refund.issue',
  async (sb, input: z.infer<typeof issueSchema>): Promise<IssuedRefund> => {
    const result = unwrap(
      await sb.rpc('admin_issue_refund', {
        _order_id: input.order_id,
        _amount_kobo: input.amount_kobo,
        _reason: input.reason,
      }),
    ) as { amount_kobo?: number; order_ref?: string; user_name?: string } | null;

    if (!result) throw new ActionError('The refund was not recorded. Try again.');

    return {
      amount_kobo: result.amount_kobo ?? input.amount_kobo,
      order_ref: result.order_ref ?? null,
      user_name: result.user_name ?? null,
    };
  },
  {
    schema: issueSchema,
    revalidate: (i) => ['/refunds', '/payments', '/wallet-recon', `/orders/${i.order_id}`],
  },
);

const refundToSourceSchema = z.object({
  order_id: z.string().uuid(),
  amount_kobo: z.number().int().positive(),
  reason: z.string().trim().min(3).max(500),
});

export interface RefundToSourceResult {
  destination: 'source';
  amount_kobo: number;
  order_ref: string | null;
  provider: string;
  provider_reference: string;
}

/**
 * Push money back to the card it came from. Calls `admin_refund_to_source`.
 * It refuses `no_card_payment` on a wallet-paid order. Releasing the money at Paystack
 * is an ops step against the returned provider_reference.
 */
export const refundToSource = adminAction(
  'refund.to_source',
  async (sb, input: z.infer<typeof refundToSourceSchema>): Promise<RefundToSourceResult> => {
    const { data, error } = await sb.rpc('admin_refund_to_source', {
      _order_id: input.order_id,
      _amount_kobo: input.amount_kobo,
      _reason: input.reason,
    });
    if (error) {
      if (error.message?.includes('no_card_payment')) {
        throw new ActionError(
          'This order was paid from the wallet or in cash — there is no card payment to refund. Use a wallet refund instead.',
          'rejected',
        );
      }
      throw error;
    }
    const result = data as Record<string, unknown> | null;
    if (!result) throw new ActionError('The card refund was not recorded. Try again.');

    return {
      destination: 'source',
      amount_kobo: Number(result.amount_kobo ?? input.amount_kobo),
      order_ref: typeof result.order_ref === 'string' ? result.order_ref : null,
      provider: String(result.provider ?? 'paystack'),
      provider_reference: String(result.provider_reference ?? ''),
    };
  },
  {
    schema: refundToSourceSchema,
    revalidate: (i) => ['/refunds', '/payments', '/wallet-recon', `/orders/${i.order_id}`],
  },
);

const exportSchema = z.object({
  q: z.string().default(''),
  facets: z.record(z.string(), z.array(z.string())).default({}),
});

export const exportRefunds = adminAction(
  'refund.export',
  async (_sb, input: z.infer<typeof exportSchema>): Promise<RefundRow[]> =>
    loadRefundsForExport({
      page: 1,
      size: 20,
      sort: null,
      dir: 'desc',
      q: input.q,
      facets: input.facets,
    } satisfies TableSearchParams),
  { schema: exportSchema },
);
