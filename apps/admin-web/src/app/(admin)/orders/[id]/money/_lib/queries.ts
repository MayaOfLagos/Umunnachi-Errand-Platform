import 'server-only';

import { createServerClient } from '@errand/api-client/server';

/** `admin_order_money_trail(_order_id)` — every money row for one order, plus the check. */
export interface MoneyTrail {
  order: {
    id: string;
    ref: string | null;
    status: string;
    type: string;
    placed_at: string | null;
    delivered_at: string | null;
    payment_method: string | null;
    customer_id: string | null;
    runner_id: string | null;
    vendor_id: string | null;
    vendor_owner_id: string | null;
    total_kobo: number;
    subtotal_kobo: number;
    delivery_fee_kobo: number;
    runner_fee_kobo: number;
    service_fee_kobo: number;
    tip_kobo: number;
    distance_meters: number | null;
  };
  check: {
    balanced?: boolean;
    status?: string;
    total_kobo?: number;
    vendor_net_kobo?: number;
    runner_net_kobo?: number;
    tip_kobo?: number;
    platform_take_kobo?: number;
    debt_recorded_kobo?: number;
    goods_budget_kobo?: number;
    errand_reimbursed_kobo?: number;
    errand_change_kobo?: number;
    accounted_kobo?: number;
    drift_kobo?: number;
    /**
     * `total` for a delivered order (balances against what was charged);
     * `paid` for a cancelled or failed order that never settled, which
     * balances against what was paid through Errand (fix-second R2).
     */
    basis?: 'total' | 'paid' | string;
    /** Paid through Errand: wallet spend plus captured card. */
    paid_kobo?: number;
    /** What the order must account for on its basis. */
    expected_kobo?: number;
    /** Every completed refund row on the order. */
    refunded_kobo?: number;
    /** The `cancellation_retained` ledger row. */
    retained_kobo?: number;
    /** The stall's `cancel-vendor:<order_id>` wallet credit (cancel-split build). */
    cancel_vendor_kobo?: number;
    /** The rider's `cancel-runner:<order_id>` wallet credit (cancel-split build). */
    cancel_runner_kobo?: number;
  };
  wallet_rows: Array<{
    id: string;
    created_at: string;
    type: string;
    direction: string;
    status: string;
    amount_kobo: number;
    balance_after: number | null;
    note: string | null;
    idempotency_key: string | null;
    party_id: string | null;
    party_name: string | null;
    party_role: 'customer' | 'runner' | 'vendor' | 'other';
  }>;
  platform_rows: Array<{
    id: string;
    created_at: string;
    source: string;
    signed_kobo: number;
    note: string | null;
    idempotency_key: string | null;
    related_user_id: string | null;
    related_user_name: string | null;
    related_vendor_id: string | null;
    related_vendor_name: string | null;
  }>;
  debt_rows: Array<{
    id: string;
    created_at: string;
    reason: string;
    signed_kobo: number;
    balance_after: number;
    note: string | null;
    idempotency_key: string | null;
    runner_id: string;
    runner_name: string | null;
  }>;
}

export interface LoadMoneyTrailResult {
  trail: MoneyTrail | null;
  error: string | null;
}

export async function loadOrderMoneyTrail(orderId: string): Promise<LoadMoneyTrailResult> {
  const sb = await createServerClient();
  const { data, error } = await sb.rpc('admin_order_money_trail', { _order_id: orderId });
  if (error) return { trail: null, error: error.message };
  return { trail: (data as unknown as MoneyTrail) ?? null, error: null };
}
