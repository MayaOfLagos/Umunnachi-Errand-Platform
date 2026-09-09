import type { ComponentProps, ReactNode } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface HeroCardProps {
  /** The quiet label above the figure — "Balance", "Status". */
  label: ReactNode;
  /** The figure itself, already formatted. Rendered at display scale. */
  value: ReactNode;
  /** One line under the figure. */
  sub?: ReactNode;
  /** `<HeroAction>`s, laid out in a row under the figure. */
  actions?: ReactNode;
  /** A small icon in the top-right, on the amber arc. */
  icon?: LucideIcon;
  className?: string;
  children?: ReactNode;
}

/**
 * The one premium object on a page: a deep ink surface, even in light mode,
 * with the figure in white at display scale and the actions as frosted glass.
 *
 * This is what a wallet balance or the day's status deserves and what a flat
 * white card could not give it. It deliberately stays a single dark surface
 * rather than a colour gradient — the amber arc in the corner is the only hue,
 * so the card reads as Ọsọ and not as a bank's blue. Use one per screen.
 */
export function HeroCard({
  label,
  value,
  sub,
  actions,
  icon: Icon,
  className,
  children,
}: HeroCardProps) {
  return (
    <section
      data-slot="hero-card"
      className={cn(
        'rounded-card shadow-hero text-hero-ink relative isolate overflow-hidden p-5',
        'bg-[linear-gradient(160deg,var(--hero)_0%,var(--hero-2)_100%)]',
        className,
      )}
    >
      {/* The arc: one amber form bleeding off the corner, with a softer echo
          behind it. Pure decoration, and the only decoration in the kit. */}
      <span
        aria-hidden
        className="bg-signal/[0.16] pointer-events-none absolute -right-14 -top-16 size-48 rounded-full"
      />
      <span
        aria-hidden
        className="bg-signal/[0.09] pointer-events-none absolute -right-2 -top-24 size-56 rounded-full"
      />

      <div className="relative flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-hero-ink-2 text-[12px] font-semibold uppercase tracking-[0.09em]">
            {label}
          </p>
          <div className="text-figure mt-2 text-[2.5rem] leading-none">{value}</div>
          {sub && <p className="text-hero-ink-2 mt-2 text-[14px] font-medium">{sub}</p>}
        </div>
        {Icon && (
          <span
            aria-hidden
            className="bg-hero-glass border-hero-glass-edge grid size-11 shrink-0 place-items-center rounded-[13px] border"
          >
            <Icon className="size-5" strokeWidth={2} />
          </span>
        )}
      </div>

      {children && <div className="relative mt-4">{children}</div>}

      {actions && <div className="relative mt-5 flex gap-2.5">{actions}</div>}
    </section>
  );
}

type HeroActionProps = {
  icon?: LucideIcon;
  children: ReactNode;
  className?: string;
} & (
  | ({ href: Route } & Omit<ComponentProps<typeof Link>, 'href' | 'children' | 'className'>)
  | ({ href?: undefined } & Omit<ComponentProps<'button'>, 'children' | 'className'>)
);

/**
 * A frosted-glass button that lives only inside a `<HeroCard>`. Two of these
 * side by side is the usual shape — "Withdraw", "See trips".
 */
export function HeroAction({ icon: Icon, children, className, ...props }: HeroActionProps) {
  const shell = cn(
    'bg-hero-glass border-hero-glass-edge text-hero-ink hover:bg-hero-glass-edge',
    'inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-control border',
    'px-4 text-[15px] font-semibold transition-colors active:scale-[0.99]',
    className,
  );
  if ('href' in props && props.href) {
    const { href, ...rest } = props;
    return (
      <Link href={href} className={shell} {...rest}>
        {Icon && <Icon className="size-[18px]" strokeWidth={2.25} aria-hidden />}
        {children}
      </Link>
    );
  }
  const { href: _href, ...rest } = props as Extract<HeroActionProps, { href?: undefined }>;
  return (
    <button type="button" className={shell} {...rest}>
      {Icon && <Icon className="size-[18px]" strokeWidth={2.25} aria-hidden />}
      {children}
    </button>
  );
}
