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
 * The one figure that matters on a page, on the signal amber itself.
 *
 * v2 made this a deep navy surface with amber arcs floated over it. Those two
 * mixed to a muddy brown and it became the heaviest thing in the app — the
 * opposite of the intent. It is now amber with dark ink on top: *brighter*
 * than the page rather than darker, which is what "one premium object" should
 * have meant, and legible in direct sun. No decorative arcs. One per screen.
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
        'rounded-card shadow-hero text-hero-ink relative isolate overflow-hidden p-4',
        'bg-[linear-gradient(145deg,var(--hero)_0%,var(--hero-2)_100%)]',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-hero-ink-2 text-[12px] font-semibold uppercase tracking-[0.09em]">
            {label}
          </p>
          <div className="text-figure mt-1.5 text-[2.25rem] leading-none">{value}</div>
          {sub && <p className="text-hero-ink-2 mt-1.5 text-[13.5px] font-medium">{sub}</p>}
        </div>
        {Icon && (
          <span
            aria-hidden
            className="bg-hero-glass border-hero-glass-edge grid size-10 shrink-0 place-items-center rounded-[11px] border"
          >
            <Icon className="size-[19px]" strokeWidth={2.25} />
          </span>
        )}
      </div>

      {children && <div className="mt-3">{children}</div>}

      {actions && <div className="mt-4 flex gap-2">{actions}</div>}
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
    'inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-control border',
    'px-3 text-[14.5px] font-semibold transition-colors active:scale-[0.99]',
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
