import { Check, Clock, Info, Ticket, type LucideIcon } from 'lucide-react';
import { IconTile } from '@/components/ui/icon-tile';
import { formatDate, formatNaira } from '@/lib/format';
import type { InvitedBy as InvitedByRow } from '@/lib/referral';

/**
 * What is left of the code entry once a code has been entered: one quiet line.
 *
 * It stays on the page rather than disappearing because the reward has not
 * happened yet — it lands at the first delivered order — and a promise the app
 * stops mentioning is a promise a customer stops believing. Once
 * `settle__referral` has paid, the same row says so in the past tense and the
 * money is in Wallet with the rest.
 *
 * ALL FOUR STATUSES, not two. `referrals.status` is `pending | credited |
 * ineligible | fraud_flagged`, and the seed holds rows of every one of them —
 * five `ineligible` and six `fraud_flagged` against 25 customers. This row used
 * to test only for `credited`, so an invitee whose referral had been ruled out
 * months ago was still being told "₦500 lands after your first order of ₦1,000
 * or more", for ever, about money that is never coming. Measured as Nkiru
 * Nnaji, whose ADAEZE32 row is `ineligible`. A number on the screen that the
 * database is not going to pay is exactly what the honesty rule is about.
 *
 * THE CREDITED LINE NAMES WHAT WAS PAID, not what the setting says now
 * (`reward_paid_kobo`, admin-control K1/defect 10). An admin who raises
 * `referral.reward_invitee_kobo` from ₦500 to ₦1,000 must not rewrite the
 * history of everyone already paid, and one who lowers it must not make the
 * app claim less than it handed over.
 *
 * `referrerName` comes from `customer_my_referral`, which is allowed to read
 * the referrer's first name and does — "Invited by Adaeze", measured. The
 * fallback to the code is for a row whose referrer is no longer there; the code
 * is minted from their first name, so it is not a stranger's string either.
 */
export function InvitedBy({ invited }: { invited: InvitedByRow }) {
  const reward = invited.rewardInviteeKobo ?? 0;
  const min = invited.minOrderKobo ?? 0;
  const qualifier = min > 0 ? ` of ${formatNaira(min)} or more` : '';
  // What actually landed, not what the setting says today (defect 10). Null on
  // a row credited before `reward_paid_kobo` existed, and the sentence then
  // says the referral is complete rather than naming a figure it cannot prove.
  const paid = invited.rewardPaidKobo;

  const who = invited.referrerName
    ? `Invited by ${invited.referrerName}`
    : `Invited with ${invited.code}`;

  const { what, icon, tint, mark } = (() => {
    switch (invited.status) {
      case 'credited':
        return {
          what:
            paid != null && paid > 0
              ? `${formatNaira(paid)} landed in your wallet.`
              : 'The referral is complete.',
          icon: Check as LucideIcon,
          tint: 'bg-emerald-50',
          mark: 'text-emerald-600',
        };
      case 'ineligible':
        return {
          what:
            invited.outcomeReason === 'expired'
              ? 'This invitation lapsed before your first order, so no reward is coming from it.'
              : 'This one did not qualify, so no reward is coming from it.',
          icon: Info as LucideIcon,
          tint: 'bg-cream-100',
          mark: 'text-ink-faint',
        };
      case 'fraud_flagged':
        return {
          what: 'Errand is checking this invitation before anything is paid.',
          icon: Clock as LucideIcon,
          tint: 'bg-cream-100',
          mark: 'text-ink-faint',
        };
      default: {
        // Still pending, so today's setting is the honest figure: it is what
        // `settle__referral` would pay if the first order landed now. The
        // lapse date only appears when the admin has set an expiry.
        const by = invited.expiresAt ? ` Place it before ${formatDate(invited.expiresAt)}.` : '';
        return {
          what:
            reward > 0
              ? `${formatNaira(reward)} lands after your first order${qualifier}.${by}`
              : `Your first order${qualifier} completes it.${by}`,
          icon: Ticket as LucideIcon,
          tint: 'bg-cream-100',
          mark: 'text-ink-soft',
        };
      }
    }
  })();

  return (
    <section className="mt-6" aria-label="Your invitation">
      <div className="border-ink/5 flex items-center gap-3 rounded-2xl border bg-white px-4 py-3">
        <IconTile icon={icon} size="sm" tint={tint} iconClass={mark} />
        <p className="text-body-sm text-ink-muted min-w-0 flex-1 tabular-nums">
          <span className="text-ink font-semibold">{who}</span> · {what}
        </p>
      </div>
    </section>
  );
}
