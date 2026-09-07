/**
 * The literal flag values `admin_flag_referral` accepts, with the operator-facing
 * explanation shown in badge tooltips and the Flag dialog's picker.
 */
export const REFERRAL_FLAGS = [
  'sequential_phone',
  'same_phone',
  'rapid_chain',
  'invitee_cancelled_first_order',
  'circular_referral',
  'same_device',
  'same_ip',
  'self_referral',
  'other',
] as const;

export type ReferralFlag = (typeof REFERRAL_FLAGS)[number];

export interface FlagMeta {
  label: string;
  hint: string;
}

export const REFERRAL_FLAG_META: Record<string, FlagMeta> = {
  sequential_phone: {
    label: 'Sequential phone',
    hint: 'Referrer and invitee phone numbers are within 3 digits of each other — a sign of bulk-bought SIMs.',
  },
  same_phone: {
    label: 'Same phone',
    hint: 'Referrer and invitee share the exact same phone number.',
  },
  rapid_chain: {
    label: 'Rapid chain',
    hint: 'This referrer made more than 5 referrals within a 24-hour window.',
  },
  invitee_cancelled_first_order: {
    label: 'First order cancelled',
    hint: "The invitee's first order was cancelled or never found a runner.",
  },
  circular_referral: {
    label: 'Circular referral',
    hint: 'The invitee has also referred this same referrer back — a circular pair.',
  },
  invitee_never_ordered: {
    label: 'Never ordered',
    hint: 'Referral is over 30 days old and the invitee has still never placed an order.',
  },
  same_device: {
    label: 'Same device',
    hint: 'Referrer and invitee signed up from the same device (manual flag — no automatic signal yet).',
  },
  same_ip: {
    label: 'Same IP',
    hint: 'Referrer and invitee signed up from the same IP subnet (manual flag — no automatic signal yet).',
  },
  self_referral: {
    label: 'Self-referral',
    hint: 'This looks like the referrer referring their own second account.',
  },
  other: {
    label: 'Other',
    hint: 'Flagged for a reason not covered above — see the admin note.',
  },
};

export function referralFlagMeta(flag: string): FlagMeta {
  return REFERRAL_FLAG_META[flag] ?? { label: flag, hint: 'No description available.' };
}
