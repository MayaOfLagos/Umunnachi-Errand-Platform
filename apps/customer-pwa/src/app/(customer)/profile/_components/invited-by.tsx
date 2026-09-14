import { Check, Clock, Info, Ticket, type LucideIcon } from 'lucide-react';
import { IconTile } from '@/components/ui/icon-tile';
import { formatNaira } from '@/lib/format';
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
 * `referrerName` comes from `customer_my_referral`, which is allowed to read
 * the referrer's first name and does — "Invited by Adaeze", measured. The
 * fallback to the code is for a row whose referrer is no longer there; the code
 * is minted from their first name, so it is not a stranger's string either.
 */
export function InvitedBy({ invited }: { invited: InvitedByRow }) {
  const reward = invited.rewardInviteeKobo ?? 0;
  const min = invited.minOrderKobo ?? 0;
  const qualifier = min > 0 ? ` of ${formatNaira(min)} or more` : '';

  const who = invited.referrerName
    ? `Invited by ${invited.referrerName}`
    : `Invited with ${invited.code}`;

  const { what, icon, tint, mark } = (() => {
    switch (invited.status) {
      case 'credited':
        return {
          what:
            reward > 0
              ? `${formatNaira(reward)} landed in your wallet.`
              : 'The referral is complete.',
          icon: Check as LucideIcon,
          tint: 'bg-emerald-50',
          mark: 'text-emerald-600',
        };
      case 'ineligible':
        return {
          what: 'This one did not qualify, so no reward is coming from it.',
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
      default:
        return {
          what:
            reward > 0
              ? `${formatNaira(reward)} lands after your first order${qualifier}.`
              : `Your first order${qualifier} completes it.`,
          icon: Ticket as LucideIcon,
          tint: 'bg-cream-100',
          mark: 'text-ink-soft',
        };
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
