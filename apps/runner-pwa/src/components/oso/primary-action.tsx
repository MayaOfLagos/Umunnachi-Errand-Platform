import type { ComponentProps, ReactNode } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface PrimaryActionProps extends Omit<ComponentProps<'button'>, 'children'> {
  /**
   * The instruction, not a noun. "Ride to the stall", "I've arrived",
   * "Confirm delivery" — the label *is* what happens next (§9), so a rider
   * never has to work out what a button called "Continue" will do.
   */
  children: ReactNode;
  /** A second, smaller line under the label: the stall name, the fee, the address. */
  sub?: ReactNode;
  icon?: LucideIcon;
  /**
   * `signal` is the loud thing — solid amber. `outline` is the same geometry
   * without spending the accent, for the resting half of a toggle (the offline
   * state of the online control, §9). `danger` is for a destructive action that
   * genuinely is the primary one, which in practice means inside a confirmation
   * drawer and nowhere else.
   */
  tone?: 'signal' | 'outline' | 'danger';
  /** Swaps in `pendingLabel` and blocks further taps. */
  pending?: boolean;
  pendingLabel?: ReactNode;
  /** Renders a link with the same geometry. */
  href?: Route;
  /**
   * Pins it to the bottom of the viewport, clear of the footer nav and the home
   * indicator. For the delivery step machine, where the action must stay under
   * the thumb however far the rider has scrolled.
   */
  sticky?: boolean;
}

/**
 * The 64px full-width action, and **there is never more than one on screen**
 * (§8). If a screen seems to need two, one of them is not primary — make it an
 * outline `<Button>` on its own row, with clear separation.
 *
 * Destructive actions are never adjacent to this. Decline goes on its own row
 * *above* Accept, or reads as a ghost button with real space between them: a
 * mis-tap here costs a rider a job or a delivery.
 *
 * Server-safe. `pending` is a prop rather than internal state so a caller can
 * drive it from `useTransition` or a form action.
 */
export function PrimaryAction({
  children,
  sub,
  icon: Icon,
  tone = 'signal',
  pending = false,
  pendingLabel,
  href,
  sticky = false,
  className,
  disabled,
  ...props
}: PrimaryActionProps) {
  const shell = cn(
    'rounded-control relative flex w-full select-none items-center justify-center gap-2.5',
    'min-h-[var(--tap-primary)] px-5 py-3 text-center transition-colors',
    'outline-none disabled:pointer-events-none disabled:opacity-50',
    TONE[tone],
    sticky && [
      'sticky z-30',
      // Clear of the 64px nav plus the home indicator, with a little air.
      'bottom-[calc(var(--nav-height)+12px+env(safe-area-inset-bottom,0px))]',
    ],
    className,
  );

  const label = pending && pendingLabel ? pendingLabel : children;

  const inner = (
    <>
      {Icon && <Icon className="size-[22px] shrink-0" strokeWidth={2} aria-hidden />}
      <span className="min-w-0">
        <span className="text-button block">{label}</span>
        {sub && <span className="mt-0.5 block text-[14px] font-medium opacity-80">{sub}</span>}
      </span>
      {pending && <PendingDots />}
    </>
  );

  if (href && !pending && !disabled) {
    return (
      <Link href={href} data-slot="primary-action" data-tone={tone} className={shell}>
        {inner}
      </Link>
    );
  }

  return (
    <button
      type="button"
      data-slot="primary-action"
      data-tone={tone}
      aria-busy={pending || undefined}
      disabled={disabled || pending}
      className={shell}
      {...props}
    >
      {inner}
    </button>
  );
}

const TONE: Record<NonNullable<PrimaryActionProps['tone']>, string> = {
  signal: 'bg-signal text-signal-ink hover:bg-signal/90 active:bg-signal/85',
  outline: 'border-edge bg-panel text-ink border-2 hover:bg-panel-2 active:bg-panel-2',
  danger: 'bg-stop text-white hover:bg-stop/90 active:bg-stop/85',
};

/**
 * Three dots, not a spinner. A spinner on this app would be the only rotating
 * thing on screen and it says nothing a dimmed, relabelled button does not
 * already say. Reduced motion flattens it to three static dots.
 */
function PendingDots() {
  return (
    <span className="absolute inset-y-0 right-5 flex items-center gap-1" aria-hidden>
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="animate-online-pulse size-1.5 rounded-full bg-current"
          style={{ animationDelay: `${i * 160}ms` }}
        />
      ))}
    </span>
  );
}
