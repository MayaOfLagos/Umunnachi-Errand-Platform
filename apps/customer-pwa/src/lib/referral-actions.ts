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
  own_code: 'That is your own code — ask your friend for theirs.',
  already_referred: 'A code is already on your account — one per person, so this one cannot go on.',
  not_a_new_customer:
    'A code has to go in before your first order, because the reward rides on it. Yours has already been placed.',
  // `referral.enabled` went off between the page rendering and this tap. The
  // profile hides the row while the programme is off, so this is the race, not
  // the ordinary path — and the server's own hint says it just as well.
  programme_off:
    'Errand is not running its invite-a-friend offer right now, so a friend’s code cannot be used.',
};

function num(value: unknown): number | null {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

export async function applyReferralCode(code: string): Promise<ApplyCodeResult> {
  const clean = code.trim().toUpperCase();
  if (!clean) return { ok: false, error: 'Type the code your friend gave you.' };

  const sb = await createServerClient();
  const { data, error } = await sb.rpc('customer_apply_referral_code', { _code: clean });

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
