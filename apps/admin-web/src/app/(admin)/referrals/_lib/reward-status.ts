import type { StatusTone } from '@/lib/status';

/**
 * `admin_referrals.reward_status` is computed in SQL (`pending | due | paid | withheld |
 * voided`) — plain text, not a Postgres enum, so it gets its own small map instead of
 * `lib/status.ts`.
 */
export const REWARD_STATUS_META: Record<
  string,
  { label: string; tone: StatusTone; hint?: string }
> = {
  pending: { label: 'Pending', tone: 'outline', hint: 'Invitee has not placed a first order yet.' },
  due: { label: 'Due', tone: 'warning', hint: 'Invitee ordered — reward has not been paid yet.' },
  paid: { label: 'Paid', tone: 'success', hint: 'Reward already credited to the referrer.' },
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
