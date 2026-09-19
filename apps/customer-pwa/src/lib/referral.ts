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

/** What the programme pays today, for the copy that has to quote it. */
export interface ReferralTerms {
  /** `referral.enabled`. Off hides the share card and the code entry. */
  enabled: boolean;
  rewardReferrerKobo: number | null;
  rewardInviteeKobo: number | null;
  minOrderKobo: number | null;
}

/**
 * Whether Errand is running the invite-a-friend offer at all
 * (`referral.enabled`, admin-control K2).
 *
 * ONLY AN EXPLICIT `true` IS ON, which is exactly the rule
 * `customer_apply_referral_code` applies before it writes anything: a missing
 * or malformed row is off. Treating "missing" as on would put a share card and
 * a code box in front of a customer whose code the server is about to refuse
 * with `programme_off`.
 */
export function referralProgrammeOn(settings: Record<string, unknown>): boolean {
  return settings['referral.enabled'] === true;
}

/** The programme's switch and its three amounts, for the surfaces that quote them. */
export const getReferralTerms = cache(async function getReferralTerms(): Promise<ReferralTerms> {
  const settings = await getPublicSettings();
  return {
    enabled: referralProgrammeOn(settings),
    rewardReferrerKobo: kobo(settings['referral.reward_referrer_kobo']),
    rewardInviteeKobo: kobo(settings['referral.reward_invitee_kobo']),
    minOrderKobo: kobo(settings['referral.min_order_kobo']),
  };
});

/**
 * The share card's and the entry row's promise, from the amounts the admin
 * actually set — never a cheerful sentence about both sides being credited
 * when one or both rewards are zero (defect 10).
 *
 * A reward of 0, or a row an admin cleared, is honoured: the side that is paid
 * nothing is not mentioned, and when neither side is paid the copy promises
 * nothing at all.
 */
export function referralPitch(
  terms: Pick<ReferralTerms, 'rewardReferrerKobo' | 'rewardInviteeKobo' | 'minOrderKobo'>,
  format: (kobo: number) => string,
): string {
  const mine = terms.rewardReferrerKobo ?? 0;
  const theirs = terms.rewardInviteeKobo ?? 0;
  const min = terms.minOrderKobo ?? 0;
  const qualifier = min > 0 ? ` of ${format(min)} or more` : '';

  if (mine > 0 && theirs > 0) {
    return `You get ${format(mine)} when a friend completes their first order${qualifier}, and they get ${format(theirs)}.`;
  }
  if (mine > 0) {
    return `You get ${format(mine)} when a friend completes their first order${qualifier}.`;
  }
  if (theirs > 0) {
    return `Your friend gets ${format(theirs)} on their first order${qualifier}.`;
  }
  return 'Share it with a friend so they can order in Umunnachi too.';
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
  /**
   * WHAT ACTUALLY LANDED, from `customer_my_referral.reward_paid_kobo`
   * (admin-control K1) — the invitee's own `referrals` row, not today's
   * setting. Null until it settles, and null on a row credited before that
   * column existed. Defect 10: an invitee whose referral paid ₦500 in March was
   * being told ₦1,000 because the admin had raised the setting since.
   */
  rewardPaidKobo: number | null;
  /** `over_cap` | `partial_at_cap` | `expired` | null, from the same row. */
  outcomeReason: string | null;
  /** When a still-pending referral lapses under `referral.pending_expiry_days`. */
  expiresAt: string | null;
  /** Today's setting — what a referral still pending would pay. */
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
    reward_paid_kobo: number | string | null;
    outcome_reason: string | null;
    expires_at: string | null;
  } | null;
  if (!row?.code) return null;

  return {
    code: row.code,
    status: row.status,
    referrerName: row.referrer_first_name || null,
    rewardPaidKobo: kobo(row.reward_paid_kobo),
    outcomeReason: typeof row.outcome_reason === 'string' ? row.outcome_reason : null,
    expiresAt: typeof row.expires_at === 'string' ? row.expires_at : null,
    rewardInviteeKobo: kobo(settings['referral.reward_invitee_kobo']),
    minOrderKobo: kobo(settings['referral.min_order_kobo']),
  };
});
