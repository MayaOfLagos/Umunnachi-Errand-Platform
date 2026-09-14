/**
 * The customer's own referral code, if they have one.
 *
 * `referral_codes` and `referrals` have had self-read policies since
 * `20260905000009`; nothing customer-facing read them until now. The care build
 * put a trigger on the customer role and backfilled the rest, so every customer
 * on this project holds a code today and the null branch below is a guard
 * rather than a state anybody reaches — it stands because an app that assumes a
 * row exists is one migration away from a blank profile. The reward amounts are
 * public settings, read through the same `getPublicSettings` the shop uses, and
 * shown only when ops have set them.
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

/**
 * The code this customer came in on, if a friend's code was applied.
 *
 * `referrals_self_read` covers the invitee as well as the referrer, so a
 * customer can always see the row that names them — which is the whole point of
 * showing it: a promise of ₦500 that the app forgets about after the drawer
 * closes is not a promise.
 *
 * THE REFERRER'S NAME IS HERE NOW. It was not when the care build wrote this —
 * `profiles_self_read` is `id = auth.uid()`, so an invitee could not read the
 * name of the person who invited them, and the line fell back to the code. The
 * answer to that request is `customer_my_referral` (`20260915000009`), the one
 * place an invitee may read another profile's first name, and it returns it:
 * measured as Chinedu Mbah, `referrer_first_name` is "Ifeoma". The fallback to
 * the code stays for a row whose referrer has since been deleted.
 */
export interface InvitedBy {
  code: string;
  status: 'pending' | 'credited' | 'ineligible' | 'fraud_flagged';
  /** Null until the invitee can read the referrer's display name. */
  referrerName: string | null;
  rewardInviteeKobo: number | null;
  minOrderKobo: number | null;
}

export const getInvitedBy = cache(async function getInvitedBy(): Promise<InvitedBy | null> {
  const user = await getUser();
  if (!user) return null;

  // `customer_my_referral` (20260915000009) is the one place an invitee may
  // read another profile's name — the referrer's first name, which the code
  // was minted from anyway. `profiles_self_read` stays as it is.
  const sb = await createServerClient();
  const [rowRes, settings] = await Promise.all([
    sb.rpc('customer_my_referral'),
    getPublicSettings(),
  ]);

  const row = rowRes.data as {
    code: string;
    status: InvitedBy['status'];
    referrer_first_name: string | null;
  } | null;
  if (!row?.code) return null;

  return {
    code: row.code,
    status: row.status,
    referrerName: row.referrer_first_name || null,
    rewardInviteeKobo: kobo(settings['referral.reward_invitee_kobo']),
    minOrderKobo: kobo(settings['referral.min_order_kobo']),
  };
});
