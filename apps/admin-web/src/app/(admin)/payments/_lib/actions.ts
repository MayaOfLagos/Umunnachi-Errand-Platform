'use server';

import { z } from 'zod';
import type { Database } from '@errand/db-types';
import { adminAction } from '@/lib/actions';
import type { TableSearchParams } from '@/lib/table-search-params';
import { loadPaymentsForExport, type PaymentRow } from './queries';

type Json = Database['public']['Tables']['payment_events']['Row']['raw_payload'];

export interface PaymentEvent {
  id: string;
  type: string;
  from_status: string | null;
  to_status: string | null;
  raw_payload: Json;
  created_at: string;
}

export interface PaymentRefund {
  id: string;
  amount_kobo: number | null;
  reason: string | null;
  status: string | null;
  created_at: string | null;
  issued_by_name: string | null;
}

export interface PaymentDetail {
  events: PaymentEvent[];
  refunds: PaymentRefund[];
}

const detailSchema = z.object({ id: z.string().uuid() });

/**
 * The Sheet's lazy half: the provider's own event trail and any refunds booked against the
 * intent. `payment_events` is read directly by `intent_id` (admin RLS allows it) because a
 * view would flatten the raw payloads the timeline exists to show.
 */
export const loadPaymentDetail = adminAction(
  'payment.detail',
  async (sb, input: z.infer<typeof detailSchema>): Promise<PaymentDetail> => {
    const [events, refunds] = await Promise.all([
      sb
        .from('payment_events')
        .select('id, type, from_status, to_status, raw_payload, created_at')
        .eq('intent_id', input.id)
        .order('created_at', { ascending: true })
        .limit(50),
      sb
        .from('admin_refunds')
        .select('id, amount_kobo, reason, status, created_at, issued_by_name')
        .eq('intent_id', input.id)
        .order('created_at', { ascending: false })
        .limit(20),
    ]);

    if (events.error) throw events.error;
    if (refunds.error) throw refunds.error;

    return {
      events: (events.data ?? []) as PaymentEvent[],
      refunds: (refunds.data ?? []).map((r) => ({
        id: r.id ?? '',
        amount_kobo: r.amount_kobo,
        reason: r.reason,
        status: r.status,
        created_at: r.created_at,
        issued_by_name: r.issued_by_name,
      })),
    };
  },
  { schema: detailSchema },
);

const exportSchema = z.object({
  q: z.string().default(''),
  facets: z.record(z.string(), z.array(z.string())).default({}),
});

/**
 * CSV export of the whole filtered set, not just the page on screen — an export that silently
 * dropped the other 200 matching rows would be worse than no export at all.
 */
export const exportPayments = adminAction(
  'payment.export',
  async (_sb, input: z.infer<typeof exportSchema>): Promise<PaymentRow[]> => {
    const params: TableSearchParams = {
      page: 1,
      size: 20,
      sort: null,
      dir: 'desc',
      q: input.q,
      facets: input.facets,
    };
    return loadPaymentsForExport(params);
  },
  { schema: exportSchema },
);
