import type { ReactNode } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import {
  ArrowDownLeftIcon,
  ArrowUpRightIcon,
  BanknoteIcon,
  ChevronRightIcon,
  GiftIcon,
  HandCoinsIcon,
  PlusIcon,
  RotateCcwIcon,
  SlidersHorizontalIcon,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export type MedallionTone = 'neutral' | 'go' | 'stop' | 'signal';

const TONE: Record<MedallionTone, string> = {
  neutral: 'bg-ink-wash text-ink-2',
  go: 'bg-go-wash text-go-ink',
  stop: 'bg-stop-wash text-stop-ink',
  signal: 'bg-signal-wash text-signal-ink',
};

/**
 * A 44px tinted tile with an icon in it — the thing that turns a list row from
 * two lines of text into something a thumb can find. Always an SVG from
 * lucide, never an emoji: an emoji is a different glyph on every phone and
 * cannot be tinted to the row's meaning.
 */
export function Medallion({
  icon: Icon,
  tone = 'neutral',
  className,
}: {
  icon: LucideIcon;
  tone?: MedallionTone;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'grid size-10 shrink-0 place-items-center rounded-[11px]',
        TONE[tone],
        className,
      )}
    >
      <Icon className="size-[19px]" strokeWidth={2} />
    </span>
  );
}

export interface ListCardProps {
  /** Omit where every row would carry the SAME icon — a repeated medallion
   *  down a list is weight with no information. Use it where the icon
   *  actually varies (a wallet ledger) and drop it where it does not
   *  (a list of delivered trips). */
  icon?: LucideIcon;
  tone?: MedallionTone;
  /** The main line. Truncates. */
  title: ReactNode;
  /** The second line — where, with whom, what. */
  subtitle?: ReactNode;
  /** The third, quietest line — when. */
  meta?: ReactNode;
  /** Right-hand figure, already coloured by `<Money tone="auto">`. */
  amount?: ReactNode;
  /** Sits under the amount — a `<StatusPill>` usually. */
  status?: ReactNode;
  href?: Route;
  className?: string;
}

/**
 * One transaction, one trip, one payout: a card of its own with a medallion,
 * three lines, and the figure on the right.
 *
 * The first cut of these lists was hairline-separated rows inside one card,
 * on the theory that "not everything is a card". That was right in the
 * abstract and wrong for this product: a rider scanning for the ₦2,800 they
 * were paid on Tuesday reads a stack of cards with coloured tiles far faster
 * than a table of text, and it is what every money app they already use does.
 * Gap between cards is 10px; use `<ListStack>`.
 */
export function ListCard({
  icon,
  tone = 'neutral',
  title,
  subtitle,
  meta,
  amount,
  status,
  href,
  className,
}: ListCardProps) {
  const body = (
    <>
      {icon && <Medallion icon={icon} tone={tone} />}
      <div className="min-w-0 flex-1">
        <p className="text-ink truncate text-[15px] font-semibold leading-snug">{title}</p>
        {subtitle && <p className="text-ink-2 mt-0.5 truncate text-[13px]">{subtitle}</p>}
        {meta && <p className="text-ink-3 mt-0.5 truncate text-[12.5px]">{meta}</p>}
      </div>
      {(amount || status || href) && (
        <div className="flex shrink-0 flex-col items-end gap-1.5 self-start">
          {amount && <div className="text-[15.5px] font-bold tabular-nums">{amount}</div>}
          {status}
          {href && !amount && !status && (
            <ChevronRightIcon className="text-ink-3 size-5" strokeWidth={2} aria-hidden />
          )}
        </div>
      )}
    </>
  );

  const shell = cn(
    'bg-panel rounded-card flex items-center gap-3 p-3.5',
    'shadow-[var(--ring-card),var(--shadow-card)]',
    href && 'transition-transform active:scale-[0.99]',
    className,
  );

  if (href) {
    return (
      <Link href={href} data-slot="list-card" className={shell}>
        {body}
      </Link>
    );
  }
  return (
    <div data-slot="list-card" className={shell}>
      {body}
    </div>
  );
}

/** The container: stacked list cards with the right gap. */
export function ListStack({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div data-slot="list-stack" className={cn('flex flex-col gap-2', className)}>
      {children}
    </div>
  );
}

/**
 * Which tile a wallet movement gets. Money in is `go`, money out is `stop`,
 * a tip is the one place the signal tint is allowed on a row — a tip is a
 * customer going out of their way, and it deserves to be spotted.
 */
export function txMedallion(type: string | null | undefined): {
  icon: LucideIcon;
  tone: MedallionTone;
} {
  switch (type) {
    case 'earning':
      return { icon: BanknoteIcon, tone: 'go' };
    case 'tip':
      return { icon: HandCoinsIcon, tone: 'signal' };
    case 'payout':
      return { icon: ArrowUpRightIcon, tone: 'neutral' };
    case 'refund':
      return { icon: RotateCcwIcon, tone: 'go' };
    case 'fund':
      return { icon: PlusIcon, tone: 'go' };
    case 'referral_credit':
      return { icon: GiftIcon, tone: 'signal' };
    // `tx_type.commission` is deliberately absent. Settlement credits the
    // rider the net and records Errand's share in `platform_ledger` — "never a
    // debit against a wallet that never held the gross" (contract §3.1 step 6)
    // — so no `commission` wallet row can ever exist, and a branch for one is a
    // small lie in a rider's ledger. Chidi counted 0 of them on the live
    // database against 426 earnings; 08-FINDINGS.md has the working.
    case 'spend':
      return { icon: ArrowDownLeftIcon, tone: 'stop' };
    case 'adjustment':
    default:
      return { icon: SlidersHorizontalIcon, tone: 'neutral' };
  }
}
