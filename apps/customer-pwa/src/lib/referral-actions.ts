'use server';

/**
 * Entering a friend's code.
 *
 * One RPC, `customer_apply_referral_code`, which resolves the customer from the
 * JWT and writes the `referrals` row. Nothing is credited here: the money moves
 * at the invitee's first delivered order, through `settle__referral` inside
 * `runner_confirm_delivery` (`docs/care-build/01-CONTRACT.md` §5c). So the
 * drawer's job is to say what happens next with the real amounts — which is
 * exactly what the RPC returns, rather than what this file believes.
 *
 * Every refusal is a sentence. `not_a_new_customer` is the one that needs
 * saying properly: a code has to go in before the first order because the
 * reward is attached to that order, and a customer who has already ordered has
 * not done anything wrong.
 */
import { revalidatePath } from 'next/cache';
import { createServerClient } from '@errand/api-client/server';

export interface ApplyCodeResult {
  ok: boolean;
  error?: string;
  referrerName?: string | null;
  rewardInviteeKobo?: number | null;
  rewardReferrerKobo?: number | null;
  minOrderKobo?: number | null;
}

const MESSAGES: Record<string, string> = {
  not_authenticated: 'Sign in again and try that once more.',
  code_not_found: 'We do not know that code. Check the spelling with your friend.',
  own_code: "That's your own code.",
  already_referred: 'A code is already on your account — only one per person.',
  not_a_new_customer:
    'A code has to go in before your first order, because the reward rides on it. Yours has already been placed.',
};

interface RpcError {
  message?: string;
  hint?: string | null;
}

/**
 * The same widening as `order-actions.ts`, for the same reason and with the
 * same expiry date: `customer_apply_referral_code` is in the contract and not
 * yet in `packages/db-types`. Delete it once the merged types know the name,
 * so the argument is checked against the real signature again.
 */
type LooseRpc = (
  fn: string,
  args: Record<string, unknown>,
) => Promise<{ data: unknown; error: RpcError | null }>;

function num(value: unknown): number | null {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

export async function applyReferralCode(code: string): Promise<ApplyCodeResult> {
  const clean = code.trim().toUpperCase();
  if (!clean) return { ok: false, error: 'Type the code your friend gave you.' };

  const sb = await createServerClient();
  const { data, error } = await (sb as unknown as { rpc: LooseRpc }).rpc.call(
    sb,
    'customer_apply_referral_code',
    { _code: clean },
  );

  if (error) {
    const raw = (error.message ?? '').trim();
    const hint = (error.hint ?? '').trim();
    return { ok: false, error: MESSAGES[raw] || hint || raw || 'That did not go through.' };
  }

  const row = (data ?? {}) as Record<string, unknown>;
  revalidatePath('/profile');
  return {
    ok: true,
    referrerName: typeof row.referrer_name === 'string' ? row.referrer_name : null,
    rewardInviteeKobo: num(row.reward_invitee_kobo),
    rewardReferrerKobo: num(row.reward_referrer_kobo),
    minOrderKobo: num(row.min_order_kobo),
  };
}
