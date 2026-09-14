/**
 * The customer's own referral code, if they have one.
 *
 * `referral_codes` and `referrals` have had self-read policies since
 * `20260905000009`; nothing customer-facing read them until now. Codes are not
 * issued automatically — 15 of 40 seeded customers hold one — so this returns
 * null for the rest and the profile shows nothing rather than a code that does
 * not exist. The reward amounts are public settings, read through the same
 * `getPublicSettings` the shop uses, and shown only when ops have set them.
 *
 * Server only. `cache()` collapses repeat calls within one request.
 */
import { cache } from 'react';
import { createServerClient, getUser } from '@errand/api-client/server';
import { getPublicSettings } from '@/lib/catalogue/queries';

export interface Referral {
  code: string;
  /** What the referrer is credited when a friend's first order completes. */
  rewardReferrerKobo: number | null;
  /** What the friend is credited. */
  rewardInviteeKobo: number | null;
  /** The smallest first order that counts. */
  minOrderKobo: number | null;
  /** Friends who signed up with this code. */
  invited: number;
  /** Of those, how many have been credited. */
  credited: number;
}

function kobo(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return null;
}

export const getReferral = cache(async function getReferral(): Promise<Referral | null> {
  const user = await getUser();
  if (!user) return null;

  const sb = await createServerClient();
  const [codeRes, refsRes, settings] = await Promise.all([
    sb.from('referral_codes').select('code').eq('user_id', user.id).maybeSingle(),
    sb.from('referrals').select('status').eq('referrer_id', user.id),
    getPublicSettings(),
  ]);

  const code = codeRes.data?.code;
  if (!code) return null;

  const refs = refsRes.data ?? [];
  return {
    code,
    rewardReferrerKobo: kobo(settings['referral.reward_referrer_kobo']),
    rewardInviteeKobo: kobo(settings['referral.reward_invitee_kobo']),
    minOrderKobo: kobo(settings['referral.min_order_kobo']),
    invited: refs.length,
    credited: refs.filter((r) => r.status === 'credited').length,
  };
});
