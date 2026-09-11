import type { ReactNode } from 'react';
import { Money } from '@/components/oso/display';
import { formatNaira, formatPercent } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface CommissionBreakdownProps {
  /** The rider's gross pay for this trip — `runner_fee_kobo`. */
  feeKobo: number | null | undefined;
  /** What Errand keeps. Only ever rendered when `show` is true. */
  commissionKobo: number | null | undefined;
  /** Net fee plus the whole tip: what lands in the wallet. */
  payoutKobo: number | null | undefined;
  ratePct?: number | null;
  /**
   * `runner_pending_offers.show_commission` / `runner_active_delivery.show_commission`,
   * passed straight through. **Never a `commissionKobo === 0` of your own.**
   */
  show: boolean | null | undefined;
  capKobo?: number | null;
  capped?: boolean | null;
  /** From `runner_trip_earnings.uncapped_kobo` — what the percentage alone would have taken. */
  uncappedKobo?: number | null;
  tipKobo?: number | null;
  /** Include the "You earn" row. Off where a display-scale figure already says it. */
  showTotal?: boolean;
  className?: string;
}

/**
 * The single most important thing on this app: what Errand takes, said before
 * the rider agrees to anything.
 *
 *     Delivery fee      ₦900
 *     Errand 10%       −₦90
 *     ─────────────────────
 *     You earn          ₦810
 *
 * The rule underneath it (pre-mortem 5.6): *a rider who sees the deduction
 * trusts it; a rider who discovers it with a calculator never trusts you
 * again.* So this renders on the offer, before acceptance — not on the receipt
 * afterwards.
 *
 * **Where `show` is false this renders no commission at all** — no line, no
 * badge, no greyed-out "0%", nothing that hints the machinery exists. The
 * platform owner has not decided whether to charge at launch, and a rider on a
 * zero-rate platform should see no evidence of it. `show_commission` is the one
 * boolean that decides; deriving your own from `commissionKobo === 0` drifts,
 * because an exempted rider and a rider whose plan caps at ₦0 both compute to
 * zero and mean different things.
 *
 * A tip is never touched, and this says so every time one appears.
 *
 * Server-safe.
 */
export function CommissionBreakdown({
  feeKobo,
  commissionKobo,
  payoutKobo,
  ratePct,
  show,
  capKobo,
  capped,
  uncappedKobo,
  tipKobo,
  showTotal = true,
  className,
}: CommissionBreakdownProps) {
  const tip = tipKobo ?? 0;
  const disclose = show === true && (commissionKobo ?? 0) > 0;
  const saved = capped && uncappedKobo != null ? uncappedKobo - (commissionKobo ?? 0) : null;

  // Nothing to disclose and no tip to promise: render nothing rather than an
  // empty well. A card with a hollow box under the fee reads as missing data.
  if (!disclose && tip <= 0) return null;

  return (
    <div
      data-slot="commission-breakdown"
      className={cn('bg-panel-2 rounded-control p-3.5', className)}
    >
      {disclose && (
        <>
          <BreakdownRow label="Delivery fee" value={<Money kobo={feeKobo} />} />
          <BreakdownRow
            label={
              <>
                Errand{ratePct != null ? ` ${formatPercent(ratePct)}` : ''}
              </>
            }
            value={<Money kobo={commissionKobo} tone="debit" sign />}
            muted
          />
          {showTotal && (
            <div className="border-edge mt-2.5 flex items-baseline justify-between gap-4 border-t pt-2.5">
              <span className="text-ink text-[15px] font-semibold">You earn</span>
              <Money kobo={payoutKobo} tone="credit" sign={false} className="text-[16px]" />
            </div>
          )}
        </>
      )}

      {tip > 0 && (
        <p
          className={cn(
            'text-ink-2 text-[13.5px] leading-snug',
            disclose ? 'border-edge mt-2.5 border-t pt-2.5' : '',
          )}
        >
          Includes a {formatNaira(tip)} tip. Tips are yours in full — Errand never takes a share.
        </p>
      )}

      {disclose && saved != null && saved > 0 && (
        <p className="text-ink-2 mt-2.5 text-[13.5px] leading-snug">
          Errand&rsquo;s share was capped at {formatNaira(capKobo)} — the cap saved you{' '}
          {formatNaira(saved)} on this one.
        </p>
      )}
    </div>
  );
}

function BreakdownRow({
  label,
  value,
  muted = false,
}: {
  label: ReactNode;
  value: ReactNode;
  muted?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-0.5">
      <span className={cn('text-[14.5px]', muted ? 'text-ink-2' : 'text-ink')}>{label}</span>
      <span className={cn('text-[14.5px] font-semibold tabular-nums', muted && 'text-ink-2')}>
        {value}
      </span>
    </div>
  );
}
