'use server';

import { adminAction, unwrap } from '@/lib/actions';
import {
  adjustWalletSchema,
  customerDetailSchema,
  setBannedSchema,
  type AdjustWalletInput,
  type CustomerDetailInput,
  type SetBannedInput,
} from './schemas';

/** Positive = credit, negative = debit. Writes a `wallet_transactions` row of type `adjustment`. Audits `wallet_adjusted`. */
export const adjustCustomerWallet = adminAction(
  'customer.adjust_wallet',
  async (sb, input: AdjustWalletInput) =>
    unwrap(
      await sb.rpc('admin_adjust_wallet', {
        _user_id: input.user_id,
        _amount_kobo: input.amount_kobo,
        _reason: input.reason,
      }),
    ),
  { schema: adjustWalletSchema, revalidate: () => ['/customers'] },
);

/** `profiles.banned_at/banned_reason`; raises `cannot_ban_self`. Audits `user_banned` / `user_unbanned`. */
export const setCustomerBanned = adminAction(
  'customer.set_banned',
  async (sb, input: SetBannedInput) =>
    unwrap(
      await sb.rpc('admin_set_user_banned', {
        _user_id: input.user_id,
        _banned: input.banned,
        _reason: input.reason,
      }),
    ),
  { schema: setBannedSchema, revalidate: () => ['/customers', '/roles'] },
);

export interface CustomerOrderSummary {
  id: string;
  ref: string | null;
  status: string | null;
  type: string | null;
  total_kobo: number | null;
  placed_at: string | null;
}

export interface CustomerWalletTxSummary {
  id: string;
  type: string | null;
  status: string | null;
  /** Signed — negative for a debit (spend, payout…), positive for a credit. */
  signed_kobo: number | null;
  created_at: string | null;
  note: string | null;
}

export interface CustomerReferralSummary {
  id: string;
  invitee_name: string | null;
  status: string | null;
  reward_kobo: number | null;
  created_at: string | null;
}

export interface CustomerDetail {
  orders: CustomerOrderSummary[];
  walletTx: CustomerWalletTxSummary[];
  referrals: CustomerReferralSummary[];
}

/**
 * The row's Sheet loads this on open rather than the list page fetching it for
 * every row up front — a customer's recent orders, wallet history and referral
 * chain are each their own query, too heavy to run 20–50× per page load.
 * A plain read, but routed through `adminAction` anyway for the same explicit
 * admin check every write gets (RLS backs it up either way).
 */
export const loadCustomerDetail = adminAction(
  'customer.detail',
  async (sb, input: CustomerDetailInput): Promise<CustomerDetail> => {
    const [ordersRes, walletRes, referralsRes] = await Promise.all([
      sb
        .from('admin_orders')
        .select('id, ref, status, type, total_kobo, placed_at')
        .eq('customer_id', input.id)
        .order('placed_at', { ascending: false })
        .limit(5),
      sb
        .from('admin_wallet_ledger')
        .select('id, type, status, signed_kobo, created_at, note')
        .eq('wallet_id', input.id)
        .order('created_at', { ascending: false })
        .limit(10),
      sb
        .from('admin_referrals')
        .select('id, invitee_name, status, reward_kobo, created_at')
        .eq('referrer_id', input.id)
        .order('created_at', { ascending: false })
        .limit(20),
    ]);
    if (ordersRes.error) throw ordersRes.error;
    if (walletRes.error) throw walletRes.error;
    if (referralsRes.error) throw referralsRes.error;
    return {
      orders: (ordersRes.data ?? []) as CustomerOrderSummary[],
      walletTx: (walletRes.data ?? []) as CustomerWalletTxSummary[],
      referrals: (referralsRes.data ?? []) as CustomerReferralSummary[],
    };
  },
  { schema: customerDetailSchema },
);
