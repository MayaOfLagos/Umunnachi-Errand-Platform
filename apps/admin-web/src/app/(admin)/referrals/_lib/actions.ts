'use server';

import { z } from 'zod';
import { adminAction, unwrap } from '@/lib/actions';
import { REFERRAL_FLAGS } from './flags';
import { loadReferralChain, type ReferralRow } from './queries';

/**
 * Read-only passthrough so the row Sheet (a client component) can fetch the chain view —
 * "who referred the referrer" / "who the invitee referred" — without its own route handler.
 * `admin_referrals` is `security_invoker`, so RLS still gates this to admins; no mutation,
 * so it is not wrapped in `adminAction`.
 */
export async function getReferralChain(referrerId: string | null, inviteeId: string | null) {
  return loadReferralChain(referrerId, inviteeId);
}

const flagSchema = z.object({
  id: z.string().uuid(),
  flag: z.enum(REFERRAL_FLAGS),
  note: z.string().trim().min(3, 'Add a short note — it shows in the audit log'),
});

export const flagReferral = adminAction(
  'referral.flag',
  async (sb, input: z.infer<typeof flagSchema>) =>
    unwrap(
      await sb.rpc('admin_flag_referral', { _id: input.id, _flag: input.flag, _note: input.note }),
    ) as ReferralRow,
  { schema: flagSchema, revalidate: () => ['/referrals'] },
);

const clearFlagsSchema = z.object({
  id: z.string().uuid(),
  note: z.string().trim().min(3, 'Add a short note — it shows in the audit log'),
});

export const clearReferralFlags = adminAction(
  'referral.clear_flags',
  async (sb, input: z.infer<typeof clearFlagsSchema>) =>
    unwrap(
      await sb.rpc('admin_clear_referral_flags', { _id: input.id, _note: input.note }),
    ) as ReferralRow,
  { schema: clearFlagsSchema, revalidate: () => ['/referrals'] },
);

const voidRewardSchema = z.object({
  id: z.string().uuid(),
  reason: z.string().trim().min(3, 'A reason is required — it shows in the audit log'),
});

/**
 * `admin_void_referral_reward` raises a plain-English error when `rewarded_at` is already
 * set ("Reward was already paid on <date>. Adjust the wallet instead.") — `adminAction`
 * passes that through verbatim so the dialog can show it inline.
 */
export const voidReferralReward = adminAction(
  'referral.void_reward',
  async (sb, input: z.infer<typeof voidRewardSchema>) =>
    unwrap(
      await sb.rpc('admin_void_referral_reward', { _id: input.id, _reason: input.reason }),
    ) as ReferralRow,
  { schema: voidRewardSchema, revalidate: () => ['/referrals'] },
);
