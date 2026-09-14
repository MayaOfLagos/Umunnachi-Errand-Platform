import { Check, Ticket } from 'lucide-react';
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
 * `referrerName` comes from `customer_my_referral`, which is allowed to read
 * the referrer's first name and does — "Invited by Ifeoma", measured. The
 * fallback to the code is for a row whose referrer is no longer there; the code
 * is minted from their first name, so it is not a stranger's string either.
 */
export function InvitedBy({ invited }: { invited: InvitedByRow }) {
  const credited = invited.status === 'credited';
  const reward = invited.rewardInviteeKobo ?? 0;
  const min = invited.minOrderKobo ?? 0;
  const qualifier = min > 0 ? ` of ${formatNaira(min)} or more` : '';

  const who = invited.referrerName
    ? `Invited by ${invited.referrerName}`
    : `Invited with ${invited.code}`;
  const what = credited
    ? reward > 0
      ? `${formatNaira(reward)} landed in your wallet.`
      : 'The referral is complete.'
    : reward > 0
      ? `${formatNaira(reward)} lands after your first order${qualifier}.`
      : `Your first order${qualifier} completes it.`;

  return (
    <section className="mt-6" aria-label="Your invitation">
      <div className="border-ink/5 flex items-center gap-3 rounded-2xl border bg-white px-4 py-3">
        <IconTile
          icon={credited ? Check : Ticket}
          size="sm"
          tint={credited ? 'bg-emerald-50' : 'bg-cream-100'}
          iconClass={credited ? 'text-emerald-600' : 'text-ink-soft'}
        />
        <p className="text-body-sm text-ink-muted min-w-0 flex-1 tabular-nums">
          <span className="text-ink font-semibold">{who}</span> · {what}
        </p>
      </div>
    </section>
  );
}
