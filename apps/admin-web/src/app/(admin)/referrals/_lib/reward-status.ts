import type { StatusTone } from '@/lib/status';

/**
 * `admin_referrals.reward_status` is computed in SQL (`pending | due | paid | withheld |
 * voided | over_cap | expired`) — plain text, not a Postgres enum, so it gets its own
 * small map instead of `lib/status.ts`.
 *
 * Every row's `reward_kobo` means the same thing since admin-control K1: what the
 * REFERRER was paid once the referral settled, or what today's setting would pay them
 * before that. The invited friend's own bonus is `invitee_reward_kobo`, which is why
 * both are shown wherever one used to be.
 */
export const REWARD_STATUS_META: Record<
  string,
  { label: string; tone: StatusTone; hint?: string }
> = {
  pending: { label: 'Pending', tone: 'outline', hint: 'Invitee has not placed a first order yet.' },
  due: { label: 'Due', tone: 'warning', hint: 'Invitee ordered — reward has not been paid yet.' },
  paid: { label: 'Paid', tone: 'success', hint: 'Reward already credited to the referrer.' },
  // K1, owner decision 1 (2026-09-18): over the cap the friend is still welcomed
  // and only the referrer's reward is withheld, so this is not a failure and not
  // a void — the referral converted and somebody was paid.
  over_cap: {
    label: 'Friend paid · referrer over cap',
    tone: 'warning',
    hint: 'The invited friend got their welcome bonus. The referrer had already reached the referral earnings cap, so their own reward was withheld.',
  },
  expired: {
    label: 'Lapsed',
    tone: 'secondary',
    hint: 'The invitee did not have a qualifying order delivered inside the referral lapse window, so this referral pays nobody.',
  },
  withheld: {
    label: 'Withheld',
    tone: 'destructive',
    hint: 'Flagged for fraud before the reward paid out.',
  },
  voided: {
    label: 'Voided',
    tone: 'secondary',
    hint: 'An admin cancelled this reward before it paid out.',
  },
};

export function rewardStatusMeta(status: string | null | undefined) {
  if (!status) return { label: '—', tone: 'outline' as StatusTone };
  return REWARD_STATUS_META[status] ?? { label: status, tone: 'outline' as StatusTone };
}

export const REWARD_STATUS_OPTIONS = Object.entries(REWARD_STATUS_META).map(([value, meta]) => ({
  value,
  label: meta.label,
  tone: meta.tone,
}));
