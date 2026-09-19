/**
 * What the referral programme pays today, and how to say it.
 *
 * CLIENT-SAFE, deliberately in its own file. `lib/referral.ts` reads the
 * database and `@errand/api-client/server`, which imports `next/headers`, so a
 * client component importing anything from it fails the build — a typecheck
 * will not catch it and a rendered page will.
 */

/** The programme's switch and its three amounts, as the settings hold them. */
export interface ReferralTerms {
  /** `referral.enabled`. Off hides the share card and the code entry. */
  enabled: boolean;
  rewardReferrerKobo: number | null;
  rewardInviteeKobo: number | null;
  minOrderKobo: number | null;
}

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
