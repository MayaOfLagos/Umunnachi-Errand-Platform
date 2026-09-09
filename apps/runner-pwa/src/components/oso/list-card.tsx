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
  PercentIcon,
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
        'grid size-11 shrink-0 place-items-center rounded-[13px]',
        TONE[tone],
        className,
      )}
    >
      <Icon className="size-[21px]" strokeWidth={2} />
    </span>
  );
}

export interface ListCardProps {
  icon: LucideIcon;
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
      <Medallion icon={icon} tone={tone} />
      <div className="min-w-0 flex-1">
        <p className="text-ink truncate text-[15.5px] font-semibold leading-snug">{title}</p>
        {subtitle && <p className="text-ink-2 mt-0.5 truncate text-[13.5px]">{subtitle}</p>}
        {meta && <p className="text-ink-3 mt-1 truncate text-[13px]">{meta}</p>}
      </div>
      {(amount || status || href) && (
        <div className="flex shrink-0 flex-col items-end gap-1.5 self-start">
          {amount && <div className="text-[16px] font-bold tabular-nums">{amount}</div>}
          {status}
          {href && !amount && !status && (
            <ChevronRightIcon className="text-ink-3 size-5" strokeWidth={2} aria-hidden />
          )}
        </div>
      )}
    </>
  );

  const shell = cn(
    'bg-panel shadow-card rounded-card flex items-center gap-3.5 p-4',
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
    <div data-slot="list-stack" className={cn('flex flex-col gap-2.5', className)}>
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
    case 'commission':
      return { icon: PercentIcon, tone: 'neutral' };
    case 'spend':
      return { icon: ArrowDownLeftIcon, tone: 'stop' };
    case 'adjustment':
    default:
      return { icon: SlidersHorizontalIcon, tone: 'neutral' };
  }
}
